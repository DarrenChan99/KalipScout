"""kscout worker: runs Record-page jobs (vision_job) on this Mac.

queued -> fetching (download match windows, cut, post frames) -> needs-input (member calibrates + taps on the web)
-> processing (process.run with taps, sync, 480p copy to Blob) -> done / failed. Then prune old videos.
Every step is idempotent, so a crashed worker just picks the job up again once its heartbeat goes stale.
"""
import json
import os
import re
import subprocess
import threading
import time
import urllib.request
from datetime import datetime
from pathlib import Path

import cv2

from . import db, game
from . import video as vid

STALE = "2 minutes"  # matches the web's "Mac worker offline" threshold
BEAT_S = 10
KEEP_VIDEOS = 25     # ~20 MB each: stays well under Vercel Hobby Blob's 1 GB
IDLE_AFTER_S = 20 * 60  # no job for this long -> poll every `idle_poll` s so Neon can scale to zero between polls
UPLOAD_TTL_H = 24       # an upload blob nobody will download (abandoned / failed) is deleted after this
ROOT = Path(__file__).resolve().parent.parent
BLOB = ROOT / "web" / "scripts" / "blob.mjs"


def latest_model() -> Path:
    """models/kscout.pt if trained under that name, else the newest models/*.pt (round3.pt, ...)."""
    std = ROOT / "models" / "kscout.pt"
    pts = sorted((ROOT / "models").glob("*.pt"), key=lambda p: p.stat().st_mtime)
    return std if std.exists() or not pts else pts[-1]


def attempt(fn, *a, **kw):
    """(True, result) or (False, message). Catches SystemExit too: the reused pipeline code exits on bad input."""
    try:
        return True, fn(*a, **kw)
    except (Exception, SystemExit) as e:
        return False, str(e) or e.__class__.__name__


def pick_prune(rows: list[dict], keep: int = KEEP_VIDEOS) -> list[dict]:
    """Rows whose video should go: everything unpinned after the newest `keep`."""
    unpinned = sorted((r for r in rows if not r["pinned"]), key=lambda r: r["updated_at"], reverse=True)
    return unpinned[keep:]


def _env(key: str) -> str | None:
    if key not in os.environ and (ROOT / ".env").exists():
        for line in (ROOT / ".env").read_text().splitlines():
            k, _, v = line.partition("=")
            if k.strip() == key:
                os.environ[key] = v.strip().strip('"').strip("'")
    return os.environ.get(key)


def q(sql: str, args=()) -> list[tuple]:
    with db._conn() or db._need() as c:
        cur = c.execute(sql, args)
        return cur.fetchall() if cur.description else []


def blob(*args: str) -> str:
    r = subprocess.run(["node", str(BLOB), *args], capture_output=True, text=True,
                       env={**os.environ, "BLOB_READ_WRITE_TOKEN": _env("BLOB_READ_WRITE_TOKEN") or ""})
    if r.returncode:
        raise RuntimeError(f"blob {args[0]}: {(r.stderr or r.stdout).strip()[-300:]}")
    return r.stdout.strip()


_pending: dict = {}  # job id -> (stage, progress); Beat writes it, so a slow Neon connect never stalls the frame loop


def step(jid, text: str | None, frac: float | None = None) -> None:
    """What the job page shows under the orb. Only recorded here; Beat flushes it within ~2 s."""
    _pending[jid] = (text, None if frac is None else round(min(max(frac, 0.0), 1.0), 3))


def flush(jid) -> None:
    """Best effort (a failed progress write never fails the job); the status guard keeps a late flush from
    resurrecting a stage after the job moved on to needs-input / done / failed."""
    v = _pending.pop(jid, None)
    if v:
        attempt(q, "update vision_job set stage = %s, progress = %s where id = %s and status in ('fetching', 'processing')",
                (*v, jid))


def every(fn, s: float = 2.0):
    """fn throttled to once per `s` seconds (callbacks that fire per frame or per 8 KB block)."""
    last = [0.0]
    def call(*a):
        if time.monotonic() - last[0] >= s:
            last[0] = time.monotonic()
            fn(*a)
    return call


def seen(job_id=None, poll_s: float = 5) -> None:
    """vision_worker heartbeat: the web says offline / busy / on it / idle from this one row. poll_s = time to the
    next write, so a long idle poll isn't mistaken for offline."""
    attempt(q, """insert into vision_worker (id, seen_at, job_id, poll_s) values (1, now(), %s, %s)
                  on conflict (id) do update set seen_at = now(), job_id = excluded.job_id, poll_s = excluded.poll_s""",
            (job_id, round(poll_s)))


def keep_upload(status: str | None, old: bool) -> bool:
    """Upload blob still needed? Only while the worker may still download it; abandoned/failed ones get a grace period."""
    if status in ("queued", "fetching"):
        return True
    return status in ("uploading", "failed") and not old


def sweep_uploads() -> None:
    """Blobs that would otherwise sit in Blob forever: uploads (tab closed mid-upload, job deleted, download failed)
    and unreferenced 480p videos."""
    if not _env("BLOB_READ_WRITE_TOKEN"):
        return
    q(f"""update vision_job set status = 'failed', error = 'The upload never finished. Submit the video again.',
            status_at = now() where status = 'uploading' and status_at < now() - interval '{UPLOAD_TTL_H} hours'""")
    rows = [line.split("\t") for line in blob("list", "uploads/").splitlines() if line.count("\t") == 2]
    job_of = lambda path: (m := re.match(r"uploads/([0-9a-f-]{36})/", path)) and m.group(1)
    ids = {j for _, path, _ in rows if (j := job_of(path))}
    status = dict(q("select id::text, status from vision_job where id = any(%s::uuid[])", (list(ids),))) if ids else {}
    cutoff = time.time() - UPLOAD_TTL_H * 3600
    for url, path, at in rows:
        old = datetime.fromisoformat(at.replace("Z", "+00:00")).timestamp() < cutoff
        if not keep_upload(status.get(job_of(path)), old):
            ok, err = attempt(blob, "del", url)
            print(f"  swept upload {path}" if ok else f"  could not sweep {path}: {err}")
    # 480p videos no vision_match row points at (a publish whose DB write failed, a wiped/other database):
    # prune() only walks DB rows, so these would sit in Blob forever. 1 h grace covers a publish in flight.
    refs = {u for (u,) in q("select video_url from vision_match where video_url is not null")}
    for line in blob("list", "videos/").splitlines():
        if line.count("\t") != 2:
            continue
        url, path, at = line.split("\t")
        if url not in refs and datetime.fromisoformat(at.replace("Z", "+00:00")).timestamp() < time.time() - 3600:
            ok, err = attempt(blob, "del", url)
            print(f"  swept orphan video {path}" if ok else f"  could not sweep {path}: {err}")


def _forget_frames(job) -> None:
    """Start/calibration frames are only for the member's taps; a retry re-fetches and re-posts them."""
    q("update vision_job_match set assign_jpeg = null where job_id = %s", (job["id"],))
    q("update camera set frame_jpeg = null where id = %s", (job["camera"],))


class Beat(threading.Thread):
    """worker_at heartbeat on its own connection while a job is claimed."""

    def __init__(self, job_id):
        super().__init__(daemon=True)
        self.job_id, self.stop = job_id, threading.Event()

    def run(self):
        n = 0
        while not self.stop.wait(2):
            flush(self.job_id)
            n += 1
            if n % (BEAT_S // 2) == 0:
                attempt(q, "update vision_job set worker_at = now() where id = %s", (self.job_id,))
                seen(self.job_id)


def claim():
    """Next job to work on: a queued one (-> fetching), or a fetching/processing one nobody is beating for."""
    rows = q(f"""update vision_job j set status = case when j.status = 'queued' then 'fetching' else j.status end,
                   worker_at = now(), error = null, stage = null, progress = null,
                   status_at = case when j.status = 'queued' then now() else j.status_at end
                 where j.id = (select id from vision_job
                               where status = 'queued' or (status in ('fetching', 'processing')
                                     and (worker_at is null or worker_at < now() - interval '{STALE}'))
                               order by created_at for update skip locked limit 1)
                 returning j.id, j.status, j.source, j.url, j.event, j.camera, j.rerun""")
    return dict(zip(("id", "status", "source", "url", "event", "camera", "rerun"), rows[0])) if rows else None


def _matches(job_id, status=None):
    rows = q("""select match, start_s, teams, taps from vision_job_match where job_id = %s
                and (%s::text is null or status = %s) order by start_s""", (job_id, status, status))
    return [dict(zip(("match", "start_s", "teams", "taps"), r)) for r in rows]


def _fail_match(job_id, match, err):
    print(f"  {match}: failed: {err}")
    q("update vision_job_match set status = 'failed', error = %s where job_id = %s and match = %s",
      (err[:2000], job_id, match))


def fetch(job):
    """Download each match window (or the upload), cut it, post the calibration frame and per-match t=0 frames."""
    jid, short = job["id"], str(job["id"])[:8]
    src = None
    if job["source"] == "upload":
        src = vid.DATA / "videos" / f"job-{short}.mp4"
        if not src.exists():
            print(f"  downloading upload -> {src}")
            src.parent.mkdir(parents=True, exist_ok=True)
            step(jid, "Downloading your upload to the Mac", 0)
            hook = every(lambda n, bs, total: step(jid, "Downloading your upload to the Mac", n * bs / total if total > 0 else None))
            urllib.request.urlretrieve(job["url"], src.with_suffix(".part"), reporthook=hook)
            src.with_suffix(".part").rename(src)
        if ".blob.vercel-storage.com/" in (job["url"] or ""):
            ok, err = attempt(blob, "del", job["url"])  # the Mac keeps the original; Blob space is for 480p copies
            print("  deleted upload blob" if ok else f"  could not delete upload blob: {err}")
    posted = False
    ms = _matches(jid, "pending")
    for i, m in enumerate(ms, 1):
        of = f" ({i} of {len(ms)})" if len(ms) > 1 else ""
        def one():
            nonlocal posted
            if src:
                piece, start = src, m["start_s"]
            else:
                piece = vid.DATA / "videos" / f"job-{short}-{m['match']}.mp4"
                start = vid.SECTION_PAD if piece.exists() else None
                if start is None:
                    print(f"  {m['match']}: downloading {m['start_s']:.1f}s window")
                    step(jid, f"{m['match']}: downloading the match from YouTube{of}")
                    start = vid.fetch_section(job["url"], m["start_s"], piece)
                start = min(start, m["start_s"])
            step(jid, f"{m['match']}: cutting the match and grabbing its start frame{of}")
            cut = vid.cut(piece, f"{start:.3f}", job["event"], m["match"], vid.fps_of(piece))
            off = json.loads(cut.with_suffix(".json").read_text())["video_offset_s"]
            img = vid.grab_frame(cut, off)
            jpeg = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 85])[1].tobytes()
            q("update vision_job_match set assign_jpeg = %s where job_id = %s and match = %s", (jpeg, jid, m["match"]))
            if not posted:
                h, w = img.shape[:2]
                db.put_frame(job["camera"], jpeg, w, h)
                posted = True
        ok, err = attempt(one)
        if not ok:
            _fail_match(jid, m["match"], err)
    if not posted:
        raise RuntimeError("no match could be downloaded and cut")
    _pending.pop(jid, None)
    q("update vision_job set status = 'needs-input', worker_at = null, status_at = now(), stage = null, progress = null where id = %s", (jid,))
    print("  ready for calibration and taps")


def _publish_video(event, match, cut: Path, say=lambda text: None):
    """480p copy of the cut match -> Blob -> vision_match.video_url (replacing an older copy)."""
    if not _env("BLOB_READ_WRITE_TOKEN"):
        print("  BLOB_READ_WRITE_TOKEN unset: stats synced, no video upload")
        return
    small = cut.with_name(f"{match}.480.mp4")
    say(f"{match}: making the 480p video for Match Review")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(cut), "-vf", "scale=-2:480", "-c:v", "libx264",
                    "-preset", "veryfast", "-crf", "28", "-an", "-movflags", "+faststart", str(small)], check=True)
    say(f"{match}: uploading the video")
    try:
        url = blob("put", str(small), f"videos/{event}/{match}.mp4")
    finally:
        size = small.stat().st_size if small.exists() else 0
        small.unlink(missing_ok=True)  # Blob has it; the Mac keeps the full-res cut
    old = q("select video_url from vision_match where event = %s and match = %s", (event, match))
    q("update vision_match set video_url = %s where event = %s and match = %s", (url, event, match))
    if old and old[0][0] and old[0][0] != url:
        attempt(blob, "del", old[0][0])
    print(f"  video {size / 1e6:.0f} MB -> {url}")


def process_job(job, model: Path):
    from . import process

    jid = job["id"]
    ms = _matches(jid, "pending")
    for i, m in enumerate(ms, 1):
        cut = vid.DATA / "matches" / job["event"] / f"{m['match']}.mp4"
        teams = [str(t) if t > 0 else None for t in m["teams"]]  # 0 = no robot, -1 = robot without a team number
        of = f" ({i} of {len(ms)})" if len(ms) > 1 else ""
        print(f"  {m['match']}: processing")
        if not cut.exists():  # a re-run (Match Review) needs the full-res cut this Mac made the first time
            _fail_match(jid, m["match"], f"this Mac no longer has the match video ({cut}), so it can't be re-run")
            continue
        step(jid, f"{m['match']}: loading the model{of}")
        track = lambda f, name=m["match"]: step(jid, f"{name}: tracking robots and balls{of}", f)
        ok, res = attempt(process.run, cut, job["camera"], teams, job["event"], m["match"], model, taps=m["taps"] or [],
                          on_progress=track)
        if ok:
            step(jid, f"{m['match']}: counting shots and syncing stats{of}")
            ok, res = attempt(db.sync, only=res)
        if not ok:
            _fail_match(jid, m["match"], res)
            continue
        q("update vision_job_match set status = 'done', error = null, assign_jpeg = null where job_id = %s and match = %s",
          (jid, m["match"]))
        if job.get("rerun"):  # same video as the first run; re-uploading would undo "Delete video, keep data"
            continue
        ok, err = attempt(_publish_video, job["event"], m["match"], cut, lambda text: step(jid, text + of))
        if not ok:
            print(f"  {m['match']}: video upload failed (stats are synced): {err}")
    done = q("select count(*) filter (where status = 'done'), min(error) from vision_job_match where job_id = %s", (jid,))
    n, err = done[0]
    _pending.pop(jid, None)
    q("""update vision_job set status = %s, error = %s, worker_at = null, status_at = now(), stage = null, progress = null
         where id = %s""",
      ("done" if n else "failed", None if n else (err or "no match processed"), jid))
    attempt(_forget_frames, job)
    print(f"  job {'done' if n else 'failed'}: {n} match(es)")


def prune():
    if not _env("BLOB_READ_WRITE_TOKEN"):
        return
    rows = [dict(zip(("event", "match", "url", "pinned", "updated_at"), r)) for r in
            q("select event, match, video_url, pinned, updated_at from vision_match where video_url is not null")]
    for r in pick_prune(rows):
        seen()
        ok, err = attempt(blob, "del", r["url"])
        if ok:
            q("update vision_match set video_url = null where event = %s and match = %s", (r["event"], r["match"]))
            print(f"  pruned video {r['event']} {r['match']}")


def run(once: bool = False, poll: float = 5.0, model: Path | None = None, idle_poll: float = 600) -> None:
    os.chdir(ROOT)  # data/, out/, calib/ and models/ are repo-relative
    model = model or latest_model()
    ok, err = attempt(db.migrate)  # this worker writes columns a not-yet-deployed web may not have created
    if not ok:
        print(f"db: {err}")
    print(f"kscout worker: model {model}, polling every {poll:.0f}s, every {idle_poll:.0f}s after "
          f"{IDLE_AFTER_S // 60} min idle (Ctrl-C to stop)")
    last_job = time.monotonic()
    last_sweep = -1e9
    while True:
        ok, job = attempt(claim)
        if not ok:
            print(f"db: {job}")
            job = None
        idle = not job and time.monotonic() - last_job > IDLE_AFTER_S
        wait = idle_poll if idle else poll
        seen(job["id"] if job else None, wait)
        if time.monotonic() - last_sweep > 3600:
            last_sweep = time.monotonic()
            ok, err = attempt(sweep_uploads)
            if not ok:
                print(f"  upload sweep failed: {err}")
        if job:
            print(f"job {str(job['id'])[:8]} ({job['source']}, {job['event']}): {job['status']}")
            beat = Beat(job["id"])
            beat.start()
            ok, err = attempt(fetch, job) if job["status"] == "fetching" else attempt(process_job, job, model)
            beat.stop.set()
            _pending.pop(job["id"], None)
            if not ok:
                print(f"  job failed: {err}")
                attempt(q, "update vision_job set status = 'failed', error = %s, worker_at = null, status_at = now(), stage = null, progress = null where id = %s",
                        (err[:2000], job["id"]))
                attempt(_forget_frames, job)
            seen()
            attempt(prune)
            last_job = time.monotonic()
        if once:
            return
        if not job:
            time.sleep(wait)

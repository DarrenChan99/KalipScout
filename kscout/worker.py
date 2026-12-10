"""kscout worker: runs Record-page jobs (vision_job) on this Mac.

queued -> fetching (download match windows, cut, post frames) -> needs-input (member calibrates + taps on the web)
-> processing (process.run with taps, sync, 480p copy to Blob) -> done / failed. Then prune old videos.
Every step is idempotent, so a crashed worker just picks the job up again once its heartbeat goes stale.
"""
import json
import os
import subprocess
import threading
import time
import urllib.request
from pathlib import Path

import cv2

from . import db, game
from . import video as vid

STALE = "2 minutes"  # matches the web's "Mac worker offline" threshold
BEAT_S = 10
KEEP_VIDEOS = 25     # ~20 MB each: stays well under Vercel Hobby Blob's 1 GB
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


class Beat(threading.Thread):
    """worker_at heartbeat on its own connection while a job is claimed."""

    def __init__(self, job_id):
        super().__init__(daemon=True)
        self.job_id, self.stop = job_id, threading.Event()

    def run(self):
        while not self.stop.wait(BEAT_S):
            attempt(q, "update vision_job set worker_at = now() where id = %s", (self.job_id,))


def claim():
    """Next job to work on: a queued one (-> fetching), or a fetching/processing one nobody is beating for."""
    rows = q(f"""update vision_job j set status = case when j.status = 'queued' then 'fetching' else j.status end,
                   worker_at = now(), error = null,
                   status_at = case when j.status = 'queued' then now() else j.status_at end
                 where j.id = (select id from vision_job
                               where status = 'queued' or (status in ('fetching', 'processing')
                                     and (worker_at is null or worker_at < now() - interval '{STALE}'))
                               order by created_at for update skip locked limit 1)
                 returning j.id, j.status, j.source, j.url, j.event, j.camera""")
    return dict(zip(("id", "status", "source", "url", "event", "camera"), rows[0])) if rows else None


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
            urllib.request.urlretrieve(job["url"], src.with_suffix(".part"))
            src.with_suffix(".part").rename(src)
        if ".blob.vercel-storage.com/" in (job["url"] or ""):
            ok, err = attempt(blob, "del", job["url"])  # the Mac keeps the original; Blob space is for 480p copies
            print("  deleted upload blob" if ok else f"  could not delete upload blob: {err}")
    posted = False
    for m in _matches(jid, "pending"):
        def one():
            nonlocal posted
            if src:
                piece, start = src, m["start_s"]
            else:
                piece = vid.DATA / "videos" / f"job-{short}-{m['match']}.mp4"
                start = vid.SECTION_PAD if piece.exists() else None
                if start is None:
                    print(f"  {m['match']}: downloading {m['start_s']:.1f}s window")
                    start = vid.fetch_section(job["url"], m["start_s"], piece)
                start = min(start, m["start_s"])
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
    q("update vision_job set status = 'needs-input', worker_at = null, status_at = now() where id = %s", (jid,))
    print("  ready for calibration and taps")


def _publish_video(event, match, cut: Path):
    """480p copy of the cut match -> Blob -> vision_match.video_url (replacing an older copy)."""
    if not _env("BLOB_READ_WRITE_TOKEN"):
        print("  BLOB_READ_WRITE_TOKEN unset: stats synced, no video upload")
        return
    small = cut.with_name(f"{match}.480.mp4")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(cut), "-vf", "scale=-2:480", "-c:v", "libx264",
                    "-preset", "veryfast", "-crf", "28", "-an", "-movflags", "+faststart", str(small)], check=True)
    url = blob("put", str(small), f"videos/{event}/{match}.mp4")
    old = q("select video_url from vision_match where event = %s and match = %s", (event, match))
    q("update vision_match set video_url = %s where event = %s and match = %s", (url, event, match))
    if old and old[0][0] and old[0][0] != url:
        attempt(blob, "del", old[0][0])
    print(f"  video {small.stat().st_size / 1e6:.0f} MB -> {url}")


def process_job(job, model: Path):
    from . import process

    jid = job["id"]
    for m in _matches(jid, "pending"):
        cut = vid.DATA / "matches" / job["event"] / f"{m['match']}.mp4"
        teams = [str(t) if t else None for t in m["teams"]]
        print(f"  {m['match']}: processing")
        ok, res = attempt(process.run, cut, job["camera"], teams, job["event"], m["match"], model, taps=m["taps"] or [])
        if ok:
            ok, res = attempt(db.sync, only=res)
        if not ok:
            _fail_match(jid, m["match"], res)
            continue
        q("update vision_job_match set status = 'done', error = null, assign_jpeg = null where job_id = %s and match = %s",
          (jid, m["match"]))
        ok, err = attempt(_publish_video, job["event"], m["match"], cut)
        if not ok:
            print(f"  {m['match']}: video upload failed (stats are synced): {err}")
    done = q("select count(*) filter (where status = 'done'), min(error) from vision_job_match where job_id = %s", (jid,))
    n, err = done[0]
    q("update vision_job set status = %s, error = %s, worker_at = null, status_at = now() where id = %s",
      ("done" if n else "failed", None if n else (err or "no match processed"), jid))
    print(f"  job {'done' if n else 'failed'}: {n} match(es)")


def prune():
    if not _env("BLOB_READ_WRITE_TOKEN"):
        return
    rows = [dict(zip(("event", "match", "url", "pinned", "updated_at"), r)) for r in
            q("select event, match, video_url, pinned, updated_at from vision_match where video_url is not null")]
    for r in pick_prune(rows):
        ok, err = attempt(blob, "del", r["url"])
        if ok:
            q("update vision_match set video_url = null where event = %s and match = %s", (r["event"], r["match"]))
            print(f"  pruned video {r['event']} {r['match']}")


def run(once: bool = False, poll: float = 5.0, model: Path | None = None) -> None:
    os.chdir(ROOT)  # data/, out/, calib/ and models/ are repo-relative
    model = model or latest_model()
    print(f"kscout worker: model {model}, polling every {poll:.0f}s (Ctrl-C to stop)")
    while True:
        ok, job = attempt(claim)
        if not ok:
            print(f"db: {job}")
            job = None
        if job:
            print(f"job {str(job['id'])[:8]} ({job['source']}, {job['event']}): {job['status']}")
            beat = Beat(job["id"])
            beat.start()
            ok, err = attempt(fetch, job) if job["status"] == "fetching" else attempt(process_job, job, model)
            beat.stop.set()
            if not ok:
                print(f"  job failed: {err}")
                attempt(q, "update vision_job set status = 'failed', error = %s, worker_at = null, status_at = now() where id = %s",
                        (err[:2000], job["id"]))
            attempt(prune)
        if once:
            return
        if not job:
            time.sleep(poll)

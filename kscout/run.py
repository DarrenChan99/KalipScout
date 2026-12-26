"""A match video in, scouting data out.
    python -m kscout.run VIDEO_OR_YOUTUBE_LINK OUT_DIR [--start 5.0] [--teams 6165,23279,28118,32130]
    python -m kscout.run --queue web/.vision --kaggle     # works off what the Vision page asks for, on free GPUs

Every stage saves its own file, so a rerun continues where the last one stopped."""
import argparse
import fcntl
import json
import re
import shutil
import subprocess
import sys
import time
import traceback
from pathlib import Path

import cv2
import numpy as np

from . import analyze, camera, cloud, detect, field_track, game, kaggle, stream
from . import start as match_start
from .video import SECTION_PAD

MODEL = Path(__file__).resolve().parent.parent / "models" / "round3.pt"  # with models/balls/streak1.pt for the balls: see PROGRESS.md
SLOTS = ("R1", "R2", "B1", "B2")
WAIT_S = 3.0
BUSY_S = 300.0      # between tries for a free cloud GPU
PIECE_TRIES, RETRY_S = 4, 10.0
IDLE_S = 180.0      # with nothing to do, the cloud computer is given back after this long


class NeedsFix(Exception):
    """Something only a person can tell. kind: 'start', 'field' or, for a livestream, 'event'."""

    def __init__(self, kind, message, t=0.0, start=None):
        super().__init__(message)
        self.start = start  # the match start, if it was found: the picture and the taps go by it
        self.fix = {"kind": kind, "t": t, "message": message}


def youtube_id(link):
    m = re.search(r"(?:v=|youtu\.be/|/shorts/|/embed/|/live/)([\w-]{11})(?![\w-])", link)
    return m and m.group(1)


def write(path, data):
    """In one step, so the web page never reads half a file."""
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, default=float))  # numpy numbers too
    tmp.replace(path)


def yt_dlp(vid, out, *options):
    # YouTube refuses an old yt-dlp, or one without its [default] extras, partway through with "403 Forbidden"
    tool = ["uvx", "--refresh-package", "yt-dlp", "--from", "yt-dlp[default]", "yt-dlp"] if shutil.which("uvx") else [sys.executable, "-m", "yt_dlp"]
    subprocess.run([*tool, "-q", "--no-warnings", "--no-playlist", *options, "-o", str(out), "--", f"https://www.youtube.com/watch?v={vid}"], check=True)


def length(video) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=duration", "-of", "csv=p=0", str(video)],
                       capture_output=True, text=True)
    try:
        return float(r.stdout.strip().strip(","))
    except ValueError:
        return 0.0


def download(vid, out, section=None, stream_s=None):
    """section: only the match that starts at this second of a stream (stream_s long), with a few seconds around it."""
    options = ["-f", "bv*[height<=1080][vcodec^=avc1]+ba[ext=m4a]/b[ext=mp4]/bv*[height<=1080]+ba", "--merge-output-format", "mp4"]
    if section is None:
        return yt_dlp(vid, out, *options)
    a, b = max(section - SECTION_PAD, 0), min(section + game.MATCH_END + SECTION_PAD, stream_s or float("inf"))
    options += ["--download-sections", f"*{a}-{b}", "--force-keyframes-at-cuts"]  # else the start would be off by up to a keyframe
    if sys.platform == "darwin":  # the exact cut re-encodes the piece: on the video chip, or it takes five cores
        options += ["--downloader-args", "ffmpeg_i:-hwaccel videotoolbox", "--downloader-args", "ffmpeg_o:-c:v h264_videotoolbox -b:v 6M"]
    piece = out.with_name("piece.mp4")
    for k in range(PIECE_TRIES):  # YouTube refuses about one piece in three, and most of those work the next time
        time.sleep(k * RETRY_S)
        piece.unlink(missing_ok=True)
        try:
            yt_dlp(vid, piece, *options)
        except subprocess.CalledProcessError as e:
            print(f"piece at {a:.0f} s, try {k + 1}: {e}", file=sys.stderr, flush=True)
            continue
        if length(piece) >= b - a - 1:
            piece.replace(out)
            return
        print(f"piece at {a:.0f} s, try {k + 1}: only {length(piece):.0f} of {b - a:.0f} s", file=sys.stderr, flush=True)
    raise RuntimeError("YouTube didn’t give the whole match")


def plates(video, det, out):
    """Team numbers. easyocr lives in an environment of its own; without it robots are still told apart, just not named."""
    try:
        import easyocr  # noqa: F401
        cmd = [sys.executable]
    except ImportError:
        if not shutil.which("uv"):
            return None
        cmd = ["uv", "run", "--no-project", "--python", "3.12", "--with", "easyocr", "--with", "numpy", "python"]
    r = subprocess.run([*cmd, "-m", "kscout.plates", str(video), str(det), str(out)], cwd=Path(__file__).parent.parent,
                       capture_output=True, text=True)
    if r.returncode:
        print("team numbers not read:", r.stderr.strip().splitlines()[-1:], file=sys.stderr)
    return out if out.exists() else None


def from_corners(video, start, t, corners):
    """(picture, camera) from the four floor corners a person tapped: near left, near right, far right, far left."""
    w, h, fps = detect.probe(video)
    cap = cv2.VideoCapture(video)
    cap.set(cv2.CAP_PROP_POS_FRAMES, round((start + t) * fps))
    ok, im = cap.read()
    if not ok:
        return None
    X = np.array([(0, 0, 0), (144, 0, 0), (144, 144, 0), (0, 144, 0)], float)
    dist, best = camera.color_dist(im), None
    for turn in range(4):  # the camera may stand on any side of the field
        for f in np.geomspace(0.5, 3.0, 12) * w:  # the zoom is unknown: take the one that puts the hives in place
            K = np.array([[f, 0, w / 2], [0, f, h / 2], [0, 0, 1.0]])
            ok, r, tr = cv2.solvePnP(np.roll(X, turn, 0), np.array(corners, float), K, None)
            got = ok and camera.refine(K @ np.c_[cv2.Rodrigues(r)[0], tr], im, dist)
            if got and (best is None or camera.agreement(*got[:3], dist) > best[0]):
                best = camera.agreement(*got[:3], dist), got[0]
    return best and (im, best[1])


def find_field(video, start, out, corners=None, hw=None):
    """Tracks the field and saves the answer in one step, also when there is none: read its "ok"."""
    ref = from_corners(video, start, *corners) if corners else None
    ft = field_track.track(video, start, *(ref or ()), hw=hw)
    part = out.with_suffix(".part.npz")
    np.savez_compressed(part, **{k: np.array(v) for k, v in ft.items()}, start=start)
    part.replace(out)


def match(video, out: Path, start=None, teams=None, corners=None, say=lambda stage, share: None, model=MODEL, on_cloud=None) -> dict:
    """The whole way from a video file to the match data. teams: {'R1': '6165', ...}. corners: (time, four points).
    model: one weights file, or one for robots and one for balls. on_cloud: the module that has the heavy stages done elsewhere, cloud or kaggle."""
    video, out = str(video), Path(out)
    out.mkdir(parents=True, exist_ok=True)
    hw = "videotoolbox" if sys.platform == "darwin" else None
    say("Finding the match start", 0.02)
    how = "given"
    if start is None:
        got = match_start.find(video)
        if got is None:
            raise NeedsFix("start", "Couldn’t hear or see when the match starts.")
        start, how = got
    det, fld, num = out / "boxes.npz", out / "field.npz", out / "numbers.npz"
    if on_cloud and not (fld.exists() and det.exists()):
        on_cloud.run(video, start, det, num, model, say, fld=fld, corners=corners)
    if not fld.exists():
        say("Finding the field", 0.05)
        find_field(video, start, fld, corners, hw)
    if not np.load(fld)["ok"]:
        fld.unlink()  # so that the corners a person taps get their turn
        raise NeedsFix("field", "Couldn’t line up the field in this video.", 10.0, start)
    if not det.exists():
        part = out / "boxes.part.npz"
        detect.run(video, part, start, model, progress=lambda s: say("Finding robots and balls", 0.25 + 0.55 * s))
        part.replace(det)
    if not num.exists() and not on_cloud:
        say("Reading team numbers", 0.82)
        plates(video, det, num)
    say("Counting", 0.95)
    r = analyze.run(np.load(det), np.load(fld, allow_pickle=True), video, teams=teams, plates=np.load(num) if num.exists() else None)
    r["start_from"] = how
    return r


def empty(size=(1920, 1080), offset=0.0, **more):
    """Match data with nothing in it, for the page to show a question or an error."""
    return {"schema": 1, "event": "", "match": "", "camera": "auto", "video": "", "video_offset_s": offset, "fps": 30, "width": size[0],
            "height": size[1], "processed_at": "", "model": "vision-v2", "teams": dict.fromkeys(SLOTS, ""), "tips": {"red": [], "blue": []},
            "shots": [], "robots": [], "flags": [], "events": [], "frames": [], **more}


def answers(folder: Path) -> dict:
    """What a person already told us, with a new answer added."""
    memo, new = folder / "answers.json", folder / "fix.json"
    known = json.loads(memo.read_text()) if memo.exists() else {}
    if new.exists():
        fix = json.loads(new.read_text())
        if fix["kind"] == "start":
            known = {"start": float(fix["video_s"])}
        elif fix["kind"] == "field":
            points = np.array(fix["points"], float)
            if points.shape != (4, 2) or not np.isfinite(points).all():
                raise ValueError("four corners are needed")
            known["corners"] = [float(fix["t"]), points.tolist()]
        elif fix["kind"] == "event":
            if fix["event"] is not None and not re.fullmatch(r"[A-Z0-9-]{1,16}", fix["event"]):
                raise ValueError("not an event code")
            known["event"] = fix["event"]
        write(memo, known)
        write(folder / "status.json", {"status": "queued"})  # first, so a stop right here doesn't lose the job
        new.unlink()
    return known


def which_event(vid, known) -> dict | None:
    """The event a stream shows: what a person said, else what FTCScout says. None: it has no official schedule."""
    if "event" in known:
        if known["event"] is None:
            return None
        if e := stream.event(known["event"]):
            return e
        raise NeedsFix("event", f"FTCScout has no event {known['event']}. Check the code.")
    got = stream.events_showing(vid)
    if len(got) == 1:
        return got[0]
    raise NeedsFix("event", "FTCScout lists this stream for " + ", ".join(e["code"] for e in got) + ". Which one is it?" if got else
                   "FTCScout doesn’t list this stream for any event. Which event is it?")


def list_matches(folder: Path, vid, known, say):
    """A livestream -> result.json with every match in it. Only small preview pictures are fetched, or the sound without those."""
    work, meta, out = folder / "work", {}, {"youtube_id": vid, "matches": []}
    try:
        say("Looking up the event", 0.02)
        meta = stream.info(f"https://www.youtube.com/watch?v={vid}")
        out |= {"title": meta["title"], "duration_s": meta.get("duration")}
        if not meta.get("duration") or meta.get("is_live"):
            raise ValueError("it has to be over first")
        e = which_event(vid, known)
        official = stream.official(e["code"]) if e else []
        work.mkdir(exist_ok=True)
        say("Getting the preview pictures", 0.1)
        sheets = stream.fetch_sheets(meta, work / "sheets") if any(f["format_id"].startswith("sb") for f in meta["formats"]) else None
        say("Reading the scoreboard", 0.4)
        found = stream.find(None, sheets, official, meta["duration"])
        if not found:  # no scoreboard in the picture: listen for the field's sounds
            audio = work / "audio.m4a"
            say("Getting the sound", 0.6)
            if not audio.exists():
                yt_dlp(vid, audio, "-f", "139/249/wa")
            say("Listening for matches", 0.8)
            found = stream.find(audio, None, official, meta["duration"])
        shown, have = stream.during(found, official, meta["duration"]), {m["id"] for m in found}
        out |= {"matches": found if official else [m | {"extra": None} for m in found], "official": len(shown),
                "event": e and {"code": e["code"], "name": e["name"]},
                "missing": [stream.label(m) for m in shown if m["id"] not in have]}
        write(folder / "result.json", out)
        write(folder / "status.json", {"status": "done", "progress": 1, "title": e["name"] if e else meta["title"], "found": sum(m["extra"] != "started again" for m in found)})
    except NeedsFix as x:
        write(folder / "result.json", out | {"fix": x.fix})
        write(folder / "status.json", {"status": "needs-input", "stage": str(x), "title": meta["title"]})
        return
    except Exception as x:  # noqa: BLE001 - one bad stream must not stop the queue
        traceback.print_exc()
        write(folder / "status.json", {"status": "failed", "error": f"Couldn’t list the matches in this stream: {x}" if meta else "Couldn’t get this stream from YouTube."})
    shutil.rmtree(work, ignore_errors=True)


def against_official(r, ask):
    """stream.check for a match from a livestream; None when the official result can't be had now."""
    try:
        theirs = next(m for m in stream.official(ask["event"]) if m["id"] == ask["official"])
        return stream.check(r, theirs)
    except Exception:  # noqa: BLE001 - our own result must not be lost over this
        traceback.print_exc()
        return None


def job(folder: Path, on_cloud=None, model=MODEL):
    """One request from the Vision page. Writes status.json as it goes, then result.json."""
    try:
        ask = json.loads((folder / "request.json").read_text())
        known = answers(folder)
        section = ask.get("section")  # this match's start in a long stream, in seconds
        if section is not None:
            section = float(section)
            known["start"] = min(section, SECTION_PAD)  # in the piece that download() cuts out
    except (ValueError, KeyError, TypeError) as e:
        traceback.print_exc()
        (folder / "fix.json").unlink(missing_ok=True)
        write(folder / "status.json", {"status": "failed", "error": f"This request can’t be read: {e!r}"})
        return
    vid, last = youtube_id(ask.get("url") or ""), [0.0, ""]

    def say(stage, share):
        if stage != last[1] or time.time() - last[0] > 2:
            last[:] = time.time(), stage
            write(folder / "status.json", {"status": "processing", "stage": stage, "progress": round(share, 2)})

    if ask.get("kind") == "stream":
        return list_matches(folder, vid, known, say)
    here = {} if section is None else {"video_offset_s": section, "video_from_s": section - known["start"]}  # the page plays the whole stream
    video = folder / ("youtube.mp4" if vid else "original")
    try:
        if vid and not video.exists():
            write(folder / "status.json", {"status": "fetching", "stage": "Getting the video", "progress": 0.01})
            download(vid, video, section, ask.get("stream_s"))
        r = match(video, folder / "work", known.get("start"), ask.get("teams"), corners=known.get("corners"), say=say, model=model, on_cloud=on_cloud)
        r |= ({"youtube_id": vid} if vid else {}) | here
        if ask.get("official") is not None:  # after the counting, so the official score can't influence it
            say("Comparing with the official result", 0.98)
            r["check"] = against_official(r, ask)
        if not vid:  # an upload needs something to play: a small copy
            say("Making the replay", 0.97)
            part = folder / "replay.part.mp4"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(video), "-vf", "scale=-2:'min(720,ih)'", "-c:v", "libx264", "-crf", "26",
                            "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", str(part)], check=True)
            part.replace(folder / "replay.mp4")
        write(folder / "result.json", r)
        write(folder / "status.json", {"status": "done", "progress": 1} | ({"differ": len(r["check"]["differ"])} if r.get("check") else {})
              | {"doubt": f["msg"] for f in r.get("flags", ()) if f["kind"] == "check_field"}
              | ({"cuts": r["views"]["cuts"], "usable": r["views"]["usable"], "robots": r["views"]["robots"]} if r.get("views") else {}))
    except NeedsFix as e:
        w, h, _ = detect.probe(str(video))
        if e.start is not None:
            known["start"] = e.start
            write(folder / "answers.json", known)
        at = known.get("start") or 0.0
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(max(at + e.fix["t"], 0)), "-i", str(video), "-frames:v", "1",
                        str(folder / "frame.jpg")], check=False)
        if not vid and not (folder / "replay.mp4").exists():
            (folder / "replay.mp4").symlink_to(video.name)
        write(folder / "result.json", empty((w, h), at, fix=e.fix, **({"youtube_id": vid} if vid else {})) | here)
        write(folder / "status.json", {"status": "needs-input", "stage": str(e)})
    except cloud.Busy as e:  # not the video's fault: it keeps its place
        write(folder / "status.json", {"status": "queued", "stage": str(e)})
        raise
    except Exception as e:  # noqa: BLE001 - one bad video must not stop the queue
        traceback.print_exc()
        why = "Couldn’t get this video from YouTube." if not video.exists() else f"Couldn’t analyze this video: {e}"
        write(folder / "result.json", empty(error=why))
        write(folder / "status.json", {"status": "failed", "error": why})
    else:
        try:
            video.unlink()  # YouTube plays from YouTube, an upload from its small copy
        except OSError as e:
            print(f"{video} is done but could not be removed: {e}", flush=True)


def waiting(root: Path):
    """Requests to work on, oldest first: new ones, answered ones, and ones a stopped worker left half done."""
    out = []
    for f in root.glob("*/request.json"):
        s = f.parent / "status.json"
        state = json.loads(s.read_text())["status"] if s.exists() else "queued"
        if state in ("queued", "fetching", "processing") or (state == "needs-input" and (f.parent / "fix.json").exists()):
            out.append((json.loads(f.read_text()).get("created", 0), f.parent))
    return [p for _, p in sorted(out)]


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("video", nargs="?"), a.add_argument("out", nargs="?")
    a.add_argument("--start", type=float), a.add_argument("--teams", help="red 1, red 2, blue 1, blue 2")
    a.add_argument("--queue", type=Path), a.add_argument("--once", action="store_true", help="stop when the queue is empty")
    a.add_argument("--cloud", action="store_true", help="use a free Google Colab GPU instead of this computer")
    a.add_argument("--kaggle", action="store_true", help="with --queue: many matches at once on Kaggle's free GPUs, Colab if those are used up")
    a.add_argument("--model", type=Path, nargs="+", default=[MODEL], help="after the other arguments: one weights file, or one for robots and one for balls")
    a = a.parse_args()
    if len(a.model) > 2 or (gone := [str(m) for m in a.model if not m.exists()]):
        sys.exit("--model takes one or two files" if len(a.model) > 2 else "no such file: " + ", ".join(gone))
    far = kaggle if a.kaggle else cloud if a.cloud else None
    if far and not far.available():
        sys.exit("--cloud needs the colab command, --kaggle the kaggle command: see kscout/cloud.py and kscout/kaggle.py")
    if a.kaggle and not a.queue:
        sys.exit("--kaggle needs --queue")
    if a.queue:
        lock = open(a.queue / ".worker.lock", "w")  # held until this process ends, however it ends
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            sys.exit("Another worker already runs this queue.")
        used = None  # when the cloud computer last had work
        try:
            while True:
                todo, wait = waiting(a.queue), WAIT_S
                for folder in todo:
                    try:
                        if a.kaggle and kaggle.holds(folder):
                            continue
                        used = time.time()
                        job(folder, far, a.model)
                        used = time.time()
                    except kaggle.Sent:
                        continue
                    except cloud.Busy as e:
                        print(e, flush=True)
                        wait = BUSY_S
                        if not a.kaggle:  # there, others may still go on
                            break
                if a.kaggle and todo and (stand := kaggle.step()):
                    wait = max(wait, kaggle.WAIT_S)
                    for folder in filter(kaggle.holds, todo):
                        write(folder / "status.json", {"status": "queued", "stage": stand})
                if far and used and not todo and (a.once or time.time() - used > IDLE_S):
                    far.stop()
                    used = None
                if a.once and not todo:
                    break
                time.sleep(wait)
        finally:
            if far and used:
                far.stop()
    elif a.video and a.out:
        out, src = Path(a.out), Path(a.video)
        if vid := youtube_id(a.video):
            src = out / "youtube.mp4"
            out.mkdir(parents=True, exist_ok=True)
            if not src.exists():
                download(vid, src)
        t0 = time.time()
        try:
            r = match(src, out, a.start, dict(zip(SLOTS, a.teams.split(","))) if a.teams else None,
                      model=a.model, on_cloud=far, say=lambda s, p: print(f"{time.time() - t0:5.0f} s  {s}", flush=True) if s != "Finding robots and balls" else None)
        finally:
            if far:
                far.stop()
        write(out / "result.json", r | ({"youtube_id": vid} if vid else {}))
        print(f"{time.time() - t0:.0f} s. Tips red {len(r['tips']['red'])}, blue {len(r['tips']['blue'])}. "
              + ", ".join(f"{k} balls {sum(e['kind'] == 'score' and e['alliance'] == k for e in r['events'])}" for k in ("red", "blue")))
    else:
        sys.exit("give a video and an output folder, or --queue")

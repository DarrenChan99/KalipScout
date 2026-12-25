"""A match video in, scouting data out.
    python -m kscout.run VIDEO_OR_YOUTUBE_LINK OUT_DIR [--start 5.0] [--teams 6165,23279,28118,32130]
    python -m kscout.run --queue web/.vision --cloud      # works off what the Vision page asks for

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

from . import analyze, camera, cloud, detect, field_track, game
from . import start as match_start

MODEL = Path(__file__).resolve().parent.parent / "models" / "round3.pt"
SLOTS = ("R1", "R2", "B1", "B2")
WAIT_S = 3.0
BUSY_S = 300.0      # between tries for a free cloud GPU
IDLE_S = 180.0      # with nothing to do, the cloud computer is given back after this long


class NeedsFix(Exception):
    """Something only a person can point at. kind: 'start' or 'field'."""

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
    tmp.write_text(json.dumps(data))
    tmp.replace(path)


def download(vid, out):
    # YouTube refuses an old yt-dlp, or one without its [default] extras, partway through with "403 Forbidden"
    tool = ["uvx", "--refresh-package", "yt-dlp", "--from", "yt-dlp[default]", "yt-dlp"] if shutil.which("uvx") else [sys.executable, "-m", "yt_dlp"]
    subprocess.run([*tool, "-q", "--no-warnings", "--no-playlist", "-f",
                    "bv*[height<=1080][vcodec^=avc1]+ba[ext=m4a]/b[ext=mp4]/bv*[height<=1080]+ba", "--merge-output-format", "mp4",
                    "-o", str(out), "--", f"https://www.youtube.com/watch?v={vid}"], check=True)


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


def match(video, out: Path, start=None, teams=None, corners=None, say=lambda stage, share: None, model=MODEL, on_cloud=False) -> dict:
    """The whole way from a video file to the match data. teams: {'R1': '6165', ...}. corners: (time, four points)."""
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
    if not fld.exists():
        say("Finding the field", 0.05)
        ref = from_corners(video, start, *corners) if corners else None
        ft = field_track.track(video, start, *(ref or ()), hw=hw)
        if not ft["ok"]:
            raise NeedsFix("field", "Couldn’t line up the field in this video.", 10.0, start)
        np.savez_compressed(fld, **{k: np.array(v) for k, v in ft.items()}, start=start)
    if on_cloud and not det.exists():
        cloud.run(video, start, det, num, model, say)
    if not det.exists():
        part = out / "boxes.part.npz"
        detect.run(video, part, start, str(model), progress=lambda s: say("Finding robots and balls", 0.25 + 0.55 * s))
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
        write(memo, known)
        write(folder / "status.json", {"status": "queued"})  # first, so a stop right here doesn't lose the job
        new.unlink()
    return known


def job(folder: Path, on_cloud=False):
    """One request from the Vision page. Writes status.json as it goes, then result.json."""
    try:
        ask = json.loads((folder / "request.json").read_text())
        known = answers(folder)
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

    video = folder / ("youtube.mp4" if vid else "original")
    try:
        if vid and not video.exists():
            write(folder / "status.json", {"status": "fetching", "stage": "Getting the video", "progress": 0.01})
            download(vid, video)
        r = match(video, folder / "work", known.get("start"), corners=known.get("corners"), say=say, on_cloud=on_cloud)
        r |= {"youtube_id": vid} if vid else {}
        if not vid:  # an upload needs something to play: a small copy
            say("Making the replay", 0.97)
            part = folder / "replay.part.mp4"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(video), "-vf", "scale=-2:'min(720,ih)'", "-c:v", "libx264", "-crf", "26",
                            "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", str(part)], check=True)
            part.replace(folder / "replay.mp4")
        write(folder / "result.json", r)
        write(folder / "status.json", {"status": "done", "progress": 1})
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
        write(folder / "result.json", empty((w, h), at, fix=e.fix, **({"youtube_id": vid} if vid else {})))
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
    a = a.parse_args()
    if a.cloud and not cloud.available():
        sys.exit("--cloud needs the colab command: see kscout/cloud.py")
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
                        used = time.time()
                        job(folder, a.cloud)
                        used = time.time()
                    except cloud.Busy as e:
                        print(e, flush=True)
                        wait = BUSY_S
                        break
                if a.cloud and used and not todo and (a.once or time.time() - used > IDLE_S):
                    cloud.stop()
                    used = None
                if a.once and not todo:
                    break
                time.sleep(wait)
        finally:
            if a.cloud and used:
                cloud.stop()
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
                      on_cloud=a.cloud, say=lambda s, p: print(f"{time.time() - t0:5.0f} s  {s}", flush=True) if s != "Finding robots and balls" else None)
        finally:
            if a.cloud:
                cloud.stop()
        write(out / "result.json", r | ({"youtube_id": vid} if vid else {}))
        print(f"{time.time() - t0:.0f} s. Tips red {len(r['tips']['red'])}, blue {len(r['tips']['blue'])}. "
              + ", ".join(f"{k} balls {sum(e['kind'] == 'score' and e['alliance'] == k for e in r['events'])}" for k in ("red", "blue")))
    else:
        sys.exit("give a video and an output folder, or --queue")

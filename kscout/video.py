"""fetch / cut / sample / frame: getting video into the shape the pipeline expects."""
import json
import shutil
import subprocess
from pathlib import Path

import cv2
import numpy as np

from . import game

DATA = Path("data")


def _hms(s: str) -> float:
    parts = [float(p) for p in s.split(":")]
    return sum(p * 60**i for i, p in enumerate(reversed(parts)))


def fetch(url: str, out_dir: Path = DATA / "videos") -> None:
    import yt_dlp

    out_dir.mkdir(parents=True, exist_ok=True)
    if not shutil.which("deno"):
        print("note: install deno (brew install deno) if YouTube caps you at 360p")
    opts = {
        "outtmpl": str(out_dir / "%(title).80s [%(id)s].%(ext)s"),
        # OpenCV can't decode AV1: prefer h264, cap at 1080p.
        "format": "bv*[height<=1080]+ba/b[height<=1080]",
        "format_sort": ["vcodec:h264", "res:1080"],
        "merge_output_format": "mp4",
    }
    with yt_dlp.YoutubeDL(opts) as ydl:
        ydl.download([url])


def _interlaced(video: Path) -> bool:
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=field_order",
         "-of", "csv=p=0", str(video)], capture_output=True, text=True)
    return r.stdout.strip() not in ("", "progressive", "unknown")


def cut_cmd(video: Path, start_s: float, out: Path, fps: int, interlaced: bool) -> list[str]:
    """Re-encode (not stream copy): copy cuts on keyframes and phone video is often VFR/HEVC,
    both of which break t=30 / t=38 timing and Chrome playback."""
    ss = max(0.0, start_s - game.CUT_PAD)
    dur = game.MATCH_END + 2 * game.CUT_PAD
    vf = (["yadif"] if interlaced else []) + [f"fps={fps}"]
    return ["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{ss:.3f}", "-i", str(video), "-t", f"{dur:.3f}",
            "-vf", ",".join(vf), "-fps_mode", "cfr", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
            "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-c:a", "aac", str(out)]


def cut(video: Path, start: str, event: str, match: str, fps: int = 60) -> Path:
    """start = HH:MM:SS(.s) of the AUTO start (cavalry charge) in the source video."""
    start_s = _hms(start)
    out = DATA / "matches" / event / f"{match}.mp4"
    out.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(cut_cmd(video, start_s, out, fps, _interlaced(video)), check=True)
    offset = min(game.CUT_PAD, start_s)  # match t=0 sits this far into the cut file
    out.with_suffix(".json").write_text(json.dumps(
        {"event": event, "match": match, "source": str(video), "source_start_s": start_s,
         "video_offset_s": offset, "fps": fps}, indent=2))
    print(out)
    return out


def sample(videos: list[Path], n: int, out_dir: Path = DATA / "frames") -> None:
    """Evenly spaced frames across all videos -> JPEGs for labeling."""
    out_dir.mkdir(parents=True, exist_ok=True)
    per = max(1, n // len(videos))
    for v in videos:
        cap = cv2.VideoCapture(str(v))
        total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        for i in np.linspace(0, total - 1, per, dtype=int):
            cap.set(cv2.CAP_PROP_POS_FRAMES, int(i))
            ok, img = cap.read()
            if ok:
                cv2.imwrite(str(out_dir / f"{v.stem}_{i:06d}.jpg"), img)
        cap.release()
    print(f"{len(list(out_dir.glob('*.jpg')))} frames in {out_dir}")


def grab_frame(video: Path, t: float) -> np.ndarray:
    cap = cv2.VideoCapture(str(video))
    cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
    ok, img = cap.read()
    cap.release()
    if not ok:
        raise SystemExit(f"could not read {video} at {t}s")
    return img

"""The one GPU pass over a match: boxes for every frame plus an appearance fingerprint for each robot.

Everything after this (paths, balls, corrections) works from the saved file, so the video is read once.
    python -m kscout.detect VIDEO OUT.npz --start 5.0 [--model models/round3.pt [models/balls/streak1.pt]]
With a second model, the balls are its own and everything else is the first one's."""
import argparse
import json
import subprocess
import time
from pathlib import Path

import numpy as np

PRE_S, MATCH_S = 1.0, 163.0
BATCH = 16
LOOK_EVERY = 5      # fingerprint robots on every 5th frame (6 a second)
MAX_FPS = 32.0      # 60 fps video costs twice as much and finds no more balls: use every other frame
CROP = 126          # px, a multiple of DINOv2's 14 px patch
BALLS = ("pollen", "red_nectar", "blue_nectar")


def weights(model) -> list[str]:
    """The files of one model, or of two: the one for robots, then the one for balls."""
    files = [str(m) for m in ([model] if isinstance(model, (str, Path)) else model)]
    if len(files) not in (1, 2):
        raise ValueError(f"one or two models, not {len(files)}")
    return files


def probe(video):
    s = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                                   "stream=width,height,avg_frame_rate:stream_side_data=rotation", "-of", "json", video],
                                  capture_output=True, text=True, check=True).stdout)["streams"][0]
    a, b = map(int, s["avg_frame_rate"].split("/"))
    w, h = s["width"], s["height"]
    if any(round(abs(d.get("rotation", 0))) % 180 == 90 for d in s.get("side_data_list", [])):
        w, h = h, w  # a phone held upright stores a lying picture; ffmpeg and OpenCV both turn it
    return w, h, a / b


def frames(video, start, seconds, hw=None, every=1):
    """(first frame number, fps, iterator over every nth BGR frame). ffmpeg decodes on the GPU when it can.
    accurate_rnd+bitexact: without them each processor, and the GPU path, turns the same video into other colors."""
    w, h, fps = probe(video)
    f0 = max(0, round((start - PRE_S) * fps))
    cmd = lambda hw: ["ffmpeg", "-v", "error", *(["-hwaccel", hw] if hw else []), "-ss", f"{f0 / fps:.4f}", "-t", f"{seconds + PRE_S:.3f}",
           "-i", video, "-an", "-vf", f"select=not(mod(n\\,{every}))", "-fps_mode", "passthrough",
           "-sws_flags", "accurate_rnd+bitexact", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"]
    size = w * h * 3

    def it():
        sent = 0
        for way in (hw, None) if hw else (None,):  # a decoder on the GPU may give up halfway: go on without it
            p, n = subprocess.Popen(cmd(way), stdout=subprocess.PIPE, bufsize=size * 4), 0
            while len(q := p.stdout.read(size)) == size:
                n += 1
                if n > sent:
                    sent = n
                    yield np.frombuffer(q, np.uint8).reshape(h, w, 3)
            if p.wait() == 0:
                return
        raise RuntimeError(f"the video could not be read past frame {sent}")
    return f0, fps, it()


def fingerprints(net, img, boxes, dev):
    """(appearance vector, share of red and of blue pixels) for each box."""
    import cv2
    import torch
    H, W = img.shape[:2]
    X, tint = [], []
    for x1, y1, x2, y2 in boxes:
        c = img[max(0, int(y1)):min(H, int(y2) + 1), max(0, int(x1)):min(W, int(x2) + 1)]
        c = cv2.resize(c, (CROP, CROP), interpolation=cv2.INTER_AREA)
        X.append(c[..., ::-1])
        h, s, v = cv2.split(cv2.cvtColor(c, cv2.COLOR_BGR2HSV))
        vivid = (s > 130) & (v > 60)
        tint.append((((h < 8) | (h > 172)) & vivid).mean()), tint.append(((h > 100) & (h < 125) & vivid).mean())
    x = torch.from_numpy(np.stack(X)).to(dev).permute(0, 3, 1, 2).float() / 255
    x = (x - torch.tensor([.485, .456, .406], device=dev).view(3, 1, 1)) / torch.tensor([.229, .224, .225], device=dev).view(3, 1, 1)
    with torch.inference_mode(), torch.autocast(dev, enabled=dev == "cuda"):
        return torch.nn.functional.normalize(net(x).float(), dim=1).cpu().numpy().astype(np.float16), np.float32(tint).reshape(-1, 2)


def run(video, out, start, model, seconds=MATCH_S, imgsz=1280, progress=lambda share: None):
    """model: one weights file or two, see weights()."""
    import torch
    from ultralytics import YOLO
    dev = "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"
    nets = [YOLO(m) for m in weights(model)]
    names = nets[0].names
    if nets[-1].names != names:
        raise ValueError("the two models number their classes differently")
    ball = [k for k, v in names.items() if v in BALLS]
    look = torch.hub.load("facebookresearch/dinov2", "dinov2_vits14", verbose=False).to(dev).eval()
    robot = next(k for k, v in names.items() if v == "robot")
    every = max(1, round(probe(video)[2] / MAX_FPS))
    f0, fps, it = frames(video, start, seconds, {"cuda": "cuda", "mps": "videotoolbox"}.get(dev), every)
    f0, fps = f0 / every, fps / every  # from here on, frames are counted at the rate in use
    t0, det, emb, tint, emb_row, n, batch = time.time(), [], [], [], [], 0, []

    def flush():
        nonlocal n
        found = [net.predict(batch, imgsz=imgsz, conf=0.1, half=dev == "cuda", device=dev, verbose=False, max_det=150) for net in nets]
        for im, *results in zip(batch, *found):
            rows, *more = [np.c_[np.full(len(b), f0 + n), b.cls.cpu(), b.conf.cpu(), b.xyxy.cpu()].astype(np.float32)
                           for b in (r.boxes for r in results)]
            for other in more:  # before anything points at a row
                rows = np.concatenate([rows[~np.isin(rows[:, 1], ball)], other[np.isin(other[:, 1], ball)]])
            if n % LOOK_EVERY == 0:
                k = np.flatnonzero((rows[:, 1] == robot) & (rows[:, 2] > 0.3)) if len(rows) else []
                if len(k):
                    base = sum(map(len, det))
                    e, c = fingerprints(look, im, rows[k, 3:], dev)
                    emb.append(e), tint.append(c)
                    emb_row.extend(base + k)
            det.append(rows)
            n += 1
        batch.clear()
        progress(min(n / ((seconds + PRE_S) * fps), 1.0))

    for im in it:
        batch.append(im)
        if len(batch) == BATCH:
            flush()
    if batch:
        flush()
    if not n:
        raise RuntimeError(f"no frames read from {video}")
    np.savez_compressed(out, det=np.concatenate(det), look=np.concatenate(emb) if emb else np.zeros((0, 384), np.float16),
                        tint=np.concatenate(tint) if tint else np.zeros((0, 2), np.float32), look_row=np.array(emb_row, int), size=probe(video)[:2], fps=fps, start=start, f0=f0, n=n, names=json.dumps(names))
    return {"frames": n, "seconds": round(time.time() - t0, 1), "device": dev}


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("video"), a.add_argument("out"), a.add_argument("--start", type=float, required=True)
    a.add_argument("--model", nargs="+", default=["models/round3.pt"])
    a = a.parse_args()
    print(json.dumps(run(a.video, a.out, a.start, a.model)))

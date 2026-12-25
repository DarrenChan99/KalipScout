"""Read team numbers off robots, using the robot boxes already saved by detect.py.
    python -m kscout.plates VIDEO DET.npz OUT.npz

Runs where the GPU is (needs easyocr). One read is often wrong; tracks.py only trusts numbers that repeat."""
import json
import re
import sys
from collections import Counter
from itertools import permutations

import cv2
import numpy as np

from . import detect

EVERY = 10          # frames
MIN_CONF = 0.4      # robot box
TALL = 260          # px: crops are scaled up to this height
READ_CONF = 0.3
BOARD_AT = (5, 25, 50, 75, 100, 125)  # s into the match
BOARD_CONF, BOARD_SEEN = 0.4, 3       # of those six looks
BOARD_TINT = 0.25


def colour(img, quad):
    """(red share, blue share) of the plate behind a number. Rule: the plate wears the alliance colour."""
    q = np.asarray(quad, float)
    pad = 0.3 * np.ptp(q[:, 1])
    x1, y1 = np.maximum(q.min(0) - pad, 0).astype(int)
    x2, y2 = (q.max(0) + pad).astype(int)
    h, s, v = cv2.split(cv2.cvtColor(img[y1:y2, x1:x2], cv2.COLOR_BGR2HSV))
    vivid = (s > 90) & (v > 40)
    return float((((h < 10) | (h > 168)) & vivid).mean()), float(((h > 98) & (h < 130) & vivid).mean())


def scoreboard(rd, video, start):
    """{'R1': '6165', ...} from a scoreboard drawn over the video, or {}. Its team numbers stay in one place with the
    same text all match; scores and the clock change, and robots move."""
    cap, spots = cv2.VideoCapture(str(video)), []
    for t in BOARD_AT:
        cap.set(cv2.CAP_PROP_POS_MSEC, (start + t) * 1000)
        ok, im = cap.read()
        if not ok:
            continue
        for quad, text, p in rd.readtext(im, allowlist="0123456789", mag_ratio=1920 / im.shape[1]):
            q = np.asarray(quad, float)
            (x, y), (w, h) = q.mean(0), np.ptp(q, 0)
            if p < BOARD_CONF or not re.fullmatch(r"\d{3,5}", text):
                continue
            # The number sits on a white tag; the alliance colour is around it.
            red, blue = colour(im, q + [[-2 * w, 0], [2 * w, 0], [2 * w, 0], [-2 * w, 0]])
            if max(red, blue) < BOARD_TINT:
                continue
            spot = next((s for s in spots if abs(s["x"] - x) < h / 2 and abs(s["y"] - y) < h / 2), None)
            if spot is None:
                spots.append(spot := {"x": x, "y": y, "h": h, "side": "R" if red > blue else "B", "text": Counter()})
            spot["text"][text] += 1
    return grid([{**s, "text": s["text"].most_common(1)[0][0]} for s in spots if s["text"].most_common(1)[0][1] >= BOARD_SEEN])


def grid(spots):
    """The four team tags among numbers that never move: two red and two blue, one size, in a 2 x 2 block or one row."""
    near = lambda a, b, k: abs(a[k] - b[k]) < a["h"] / 2
    found = []
    for r1, r2, b1, b2 in ((r1, r2, b1, b2) for r1, r2 in permutations([s for s in spots if s["side"] == "R"], 2)
                           for b1, b2 in permutations([s for s in spots if s["side"] == "B"], 2)):
        hs = [s["h"] for s in (r1, r2, b1, b2)]
        block = r1["y"] < r2["y"] and near(r1, r2, "x") and near(b1, b2, "x") and near(r1, b1, "y") and near(r2, b2, "y")
        row = r1["x"] < r2["x"] and b1["x"] < b2["x"] and near(r1, r2, "y") and near(r1, b1, "y") and near(b1, b2, "y")
        if max(hs) < 1.4 * min(hs) and (block or row):
            found.append({"R1": r1["text"], "R2": r2["text"], "B1": b1["text"], "B2": b2["text"]})
    return found[0] if len(found) == 1 else {}


def run(video, det_file, out):
    import easyocr
    import torch
    hw = "videotoolbox" if sys.platform == "darwin" else "cuda" if torch.cuda.is_available() else None
    d = dict(np.load(det_file))
    det, fps, start, f0 = d["det"], float(d["fps"]), float(d["start"]), int(d["f0"])
    rd = easyocr.Reader(["en"], gpu=True, verbose=False)
    robots = np.flatnonzero((det[:, 1] == 0) & (det[:, 2] >= MIN_CONF))
    by = {}
    for k in robots:
        by.setdefault(int(det[k, 0]), []).append(k)
    rows, text, conf, tint = [], [], [], []
    _, _, it = detect.frames(video, start, int(d["n"]) / fps, hw, EVERY * round(detect.probe(video)[2] / fps))
    for i, im in enumerate(it):
        for k in by.get(f0 + i * EVERY, []):
            x1, y1, x2, y2 = np.maximum(det[k, 3:7], 0).astype(int)
            c = im[y1:y2, x1:x2]
            if min(c.shape[:2]) < 20:
                continue
            s = TALL / c.shape[0]
            c = cv2.resize(c, None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC)
            for quad, t, p in rd.readtext(c, allowlist="0123456789", text_threshold=0.6, min_size=20):
                if p >= READ_CONF and re.fullmatch(r"\d{3,5}", t):
                    rows.append(k), text.append(t), conf.append(p), tint.append(colour(c, quad))
    np.savez_compressed(out, board=json.dumps(scoreboard(rd, video, start)), row=np.array(rows, int), text=np.array(text, "U5"), conf=np.array(conf, np.float32),
                        tint=np.array(tint, np.float32).reshape(-1, 2))
    return len(rows)


if __name__ == "__main__":
    print(run(*sys.argv[1:4]))

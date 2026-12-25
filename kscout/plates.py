"""Read team numbers off robots, using the robot boxes already saved by detect.py.
    python -m kscout.plates VIDEO DET.npz OUT.npz

Runs where the GPU is (needs easyocr). One read is often wrong; tracks.py only trusts numbers that repeat."""
import re
import sys

import cv2
import numpy as np

from . import detect

EVERY = 10          # frames
MIN_CONF = 0.4      # robot box
TALL = 260          # px: crops are scaled up to this height
READ_CONF = 0.3


def colour(img, quad):
    """(red share, blue share) of the plate behind a number. Rule: the plate wears the alliance colour."""
    q = np.asarray(quad, float)
    pad = 0.3 * np.ptp(q[:, 1])
    x1, y1 = np.maximum(q.min(0) - pad, 0).astype(int)
    x2, y2 = (q.max(0) + pad).astype(int)
    h, s, v = cv2.split(cv2.cvtColor(img[y1:y2, x1:x2], cv2.COLOR_BGR2HSV))
    vivid = (s > 90) & (v > 40)
    return float((((h < 10) | (h > 168)) & vivid).mean()), float(((h > 98) & (h < 130) & vivid).mean())


def run(video, det_file, out, hw="videotoolbox" if sys.platform == "darwin" else "cuda"):
    import easyocr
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
    np.savez_compressed(out, row=np.array(rows, int), text=np.array(text, "U5"), conf=np.array(conf, np.float32),
                        tint=np.array(tint, np.float32).reshape(-1, 2))
    return len(rows)


if __name__ == "__main__":
    print(run(*sys.argv[1:4]))

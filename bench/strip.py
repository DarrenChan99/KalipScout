"""Pictures for counting balls by eye: the area around both hives, 10 frames a second, 25 to a sheet.
    python bench/strip.py VIDEO FIELD.npz FROM TO OUT_DIR"""
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).parent.parent))
from kscout import detect  # noqa: E402
from kscout.scoring import Field  # noqa: E402

video, ft, a, b, out = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]), Path(sys.argv[5])
out.mkdir(parents=True, exist_ok=True)
d = np.load(ft, allow_pickle=True)
w0, h0, fps = detect.probe(video)
F, start = Field(d, (w0, h0)), float(d["start"])
every = max(1, round(fps / 10))
f0, fps, it = detect.frames(video, start + a + detect.PRE_S, b - a - detect.PRE_S, "videotoolbox", every)
cells = []
for i, im in enumerate(it):
    t = (f0 + i * every) / fps - start
    q = np.concatenate([F.hull(s, t, r) for s in ("red", "blue") for r in (True, False)]).reshape(-1, 2)
    w = np.ptp(q[:, 0])
    x0, y0 = np.maximum(q.min(0) - (0.35 * w, 0.3 * w), 0).astype(int)
    x1, y1 = (q.max(0) + (0.35 * w, 0.05 * w)).astype(int)
    c = im[y0:y1, x0:x1]
    c = cv2.resize(c, (400, round(400 * c.shape[0] / c.shape[1])), interpolation=cv2.INTER_CUBIC)
    c = cv2.copyMakeBorder(c, 0, max(0, 330 - len(c)), 0, 0, cv2.BORDER_CONSTANT)[:330]
    cells.append(cv2.putText(c.copy(), f"{t:.1f}", (5, 22), 0, 0.7, (0, 255, 255), 2))
for k in range(0, len(cells), 25):
    p = cells[k:k + 25]
    p += [p[0] * 0] * (25 - len(p))
    cv2.imwrite(str(out / f"{k // 25:02d}.jpg"), np.vstack([np.hstack(p[j:j + 5]) for j in range(0, 25, 5)]))

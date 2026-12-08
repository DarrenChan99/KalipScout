"""Ball detectors. Each one is `(t, frame) -> list[Ball]`; process.py runs every enabled one and
`merge`s them, then the arc tracker in shots.py turns them into shots.

- ColorMotion: always on, no training. Saturated yellow/red/blue pixels that changed since the
  last frame (static balls in gardens/flowers/cells and the field itself drop out).
- YOLO ball classes: comes free with the 4-class model (see label.py); `from_yolo` converts boxes.
"""
import cv2
import numpy as np

from .shots import Ball

# OpenCV HSV (H 0-179). Tune on event lighting: check a few frames with `kscout process --debug`.
HSV = {
    "pollen": [((18, 100, 120), (38, 255, 255))],
    "red_nectar": [((0, 130, 90), (8, 255, 255)), ((170, 130, 90), (179, 255, 255))],
    "blue_nectar": [((100, 130, 80), (125, 255, 255))],
}
DIFF_T = 25        # gray-level change that counts as motion
R_MIN, R_MAX = 2, 30  # blob radius range in px (1080p phone from the stands: balls ~4-12 px)
MAX_ASPECT = 4.0   # motion blur stretches balls; longer than this is a stripe, not a ball


class ColorMotion:
    def __init__(self):
        self.prev = None

    def __call__(self, t: float, frame: np.ndarray) -> list[Ball]:
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        prev, self.prev = self.prev, gray
        if prev is None:
            return []
        moving = cv2.dilate((cv2.absdiff(gray, prev) > DIFF_T).astype(np.uint8), None)
        hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
        out = []
        for kind, ranges in HSV.items():
            mask = np.zeros(gray.shape, np.uint8)
            for lo, hi in ranges:
                mask |= cv2.inRange(hsv, lo, hi)
            mask &= moving * 255
            n, _, stats, cents = cv2.connectedComponentsWithStats(mask)
            for i in range(1, n):
                w, h, area = stats[i, cv2.CC_STAT_WIDTH], stats[i, cv2.CC_STAT_HEIGHT], stats[i, cv2.CC_STAT_AREA]
                r = np.sqrt(area / np.pi)
                if R_MIN <= r <= R_MAX and max(w, h) / max(1, min(w, h)) <= MAX_ASPECT:
                    out.append(Ball(t, float(cents[i][0]), float(cents[i][1]), float(r), kind, 0.5, "color"))
        return out


def from_yolo(t: float, boxes, names: dict) -> list[Ball]:
    """boxes: ultralytics Boxes. Keeps only ball classes."""
    out = []
    for (x1, y1, x2, y2), c, s in zip(boxes.xyxy.tolist(), boxes.cls.tolist(), boxes.conf.tolist()):
        kind = names[int(c)]
        if kind in HSV:
            out.append(Ball(t, (x1 + x2) / 2, (y1 + y2) / 2, (x2 - x1 + y2 - y1) / 4, kind, float(s), "yolo"))
    return out


def merge(color: list[Ball], yolo: list[Ball]) -> list[Ball]:
    """One ball per object: a YOLO detection replaces any color blob within 2 radii of it."""
    keep = [c for c in color if not any(np.hypot(c.x - y.x, c.y - y.y) <= 2 * max(c.r, y.r) for y in yolo)]
    return yolo + keep

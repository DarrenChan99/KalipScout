"""Ball detectors. Each one is `(t, frame) -> list[Ball]`; process.py runs every enabled one and
`merge`s them, then the arc tracker in shots.py turns them into shots.

- ColorMotion: always on, no training. It's what sees balls in flight: the YOLO model was trained on stills and
  misses motion-blurred ones. Pollen = anything yellower than the running background (a blurred ball is a pale
  smear, so plain color thresholds miss it too). Nectar = saturated red/blue that changed since the last frame.
  Either way static balls and the field itself drop out.
- YOLO ball classes: comes free with the 4-class model (see label.py); `from_yolo` converts boxes.
"""
import cv2
import numpy as np

from .shots import Ball

# OpenCV HSV (H 0-179). Tune on event lighting: check a few frames with `kscout process --debug`.
HSV = {
    "pollen": [((17, 45, 70), (40, 255, 255))],  # loose: the background check does the real work
    "red_nectar": [((0, 130, 90), (8, 255, 255)), ((170, 130, 90), (179, 255, 255))],
    "blue_nectar": [((100, 130, 80), (125, 255, 255))],
}
DIFF_T = 25        # gray-level change that counts as motion
R_MIN, R_MAX = 2, 30  # blob radius range in px (1080p phone from the stands: balls ~4-12 px)
YELLOWER = 9.0     # Lab b* above the running background that counts as a yellow ball passing
BG_RATE = 0.08     # how fast the background catches up, per frame (30 Hz): resting balls fade in under a second
R_MAX_POLLEN = 60  # a ball blurred close to the camera is a big streak
R_MIN_POLLEN = 3   # the loose yellow check makes more specks
MAX_ASPECT = 4.0   # motion blur stretches balls; longer than this is a stripe, not a ball


class ColorMotion:
    def __init__(self):
        self.prev = self.bg = None

    def _yellower(self, frame: np.ndarray) -> np.ndarray:
        b = cv2.cvtColor(cv2.GaussianBlur(frame, (3, 3), 0), cv2.COLOR_BGR2LAB)[..., 2].astype(np.float32)
        if self.bg is None:
            self.bg = b.copy()
        out = (b - self.bg > YELLOWER).astype(np.uint8) * 255
        cv2.accumulateWeighted(b, self.bg, BG_RATE)
        return out

    def __call__(self, t: float, frame: np.ndarray) -> list[Ball]:
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        prev, self.prev = self.prev, gray
        yellower = self._yellower(frame)
        if prev is None:
            return []
        moving = cv2.dilate((cv2.absdiff(gray, prev) > DIFF_T).astype(np.uint8), None)
        hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
        out = []
        for kind, ranges in HSV.items():
            mask = np.zeros(gray.shape, np.uint8)
            for lo, hi in ranges:
                mask |= cv2.inRange(hsv, lo, hi)
            mask &= yellower if kind == "pollen" else moving * 255
            if kind == "pollen":
                mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
            r_min, r_max = (R_MIN_POLLEN, R_MAX_POLLEN) if kind == "pollen" else (R_MIN, R_MAX)
            n, _, stats, cents = cv2.connectedComponentsWithStats(mask)
            for i in range(1, n):
                w, h, area = stats[i, cv2.CC_STAT_WIDTH], stats[i, cv2.CC_STAT_HEIGHT], stats[i, cv2.CC_STAT_AREA]
                r = np.sqrt(area / np.pi)
                if r_min <= r <= r_max and max(w, h) / max(1, min(w, h)) <= MAX_ASPECT:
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

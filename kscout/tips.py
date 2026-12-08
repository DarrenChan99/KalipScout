"""Hive tips from a fixed crop, no training.

The hive is bi-stable: it only ever looks like reference A (t=0) or B (the other state).
A change counts as a tip when it stays changed >= MIN_CHANGED_S, then is stable >= MIN_STABLE_S,
and, once B is known, it actually looks like the other reference. A robot parked in front of the
crop stabilizes too, but doesn't look like the other reference, so it's rejected.
"""
from dataclasses import dataclass

import cv2
import numpy as np

CHANGE_T = 0.35     # z-scored mean abs diff that counts as "different from the current state"
STABLE_T = 0.25     # successive crops this close = stable
MATCH_T = 0.35      # candidate this close to the other reference = a real flip
MIN_CHANGED_S = 0.5
MIN_STABLE_S = 1.0
SIZE = 32
STD_FLOOR = 12.0   # gray levels; stops z-scoring from blowing up codec noise on flat crops


@dataclass
class Tip:
    t: float
    conf: float


def feature(frame: np.ndarray, box) -> np.ndarray:
    x1, y1, x2, y2 = (int(v) for v in box)
    g = cv2.cvtColor(frame[y1:y2, x1:x2], cv2.COLOR_BGR2GRAY)
    return cv2.resize(g, (SIZE, SIZE), interpolation=cv2.INTER_AREA).astype(np.float32)


def _z(a):
    return (a - a.mean()) / max(float(a.std()), STD_FLOOR)


def dist(a, b) -> float:
    return float(np.abs(_z(a) - _z(b)).mean())


def detect(times, crops) -> list[Tip]:
    out: list[Tip] = []
    cur, alt = crops[0], None
    pending = cand = stable_since = None
    for t, c in zip(times, crops):
        if dist(c, cur) < CHANGE_T:
            pending = None
            continue
        if pending is None:
            pending, cand, stable_since = t, c, t
            continue
        if dist(c, cand) >= STABLE_T:
            cand, stable_since = c, t
        if t - pending + 1e-9 < MIN_CHANGED_S or t - stable_since + 1e-9 < MIN_STABLE_S:
            continue
        if alt is None:
            conf = 0.8  # nothing to cross-check the first flip against yet
        else:
            d = dist(cand, alt)
            if d >= MATCH_T:
                continue  # stable but not the other state: occluder
            conf = round(1 - 0.5 * d / MATCH_T, 2)
        out.append(Tip(t=pending, conf=conf))
        cur, alt = cand, cur
        pending = None
    return out


def up_cell(tip_list: list[Tip], t: float) -> int:
    """Index into calib cells: 0 = the cell that was up at t=0."""
    return sum(1 for x in tip_list if x.t <= t) % 2

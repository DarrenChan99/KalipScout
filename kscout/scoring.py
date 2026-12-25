"""Balls into hives, from saved detections and the tracked field. CPU only, so it can be rerun after a correction.

Each hive is a series of fills: balls collect in the raised cell until it tips and pours them out. Every fill is
counted three ways: balls seen flying in, balls seen resting in the cell, and balls seen pouring out."""
import cv2
import numpy as np

from . import camera as C
from .field_track import tips
from .shots import ArcTracker, Ball

KINDS = {1: "pollen", 2: "red_nectar", 3: "blue_nectar"}  # class ids of the 4-class model
OTHER = {"aud": "far", "far": "aud"}
MIN_CONF = 0.15    # a ball in flight is blurred and scores low; REST_CONF is for clear, resting balls
REST_CONF = 0.25
MIN_POINTS = 4
OUTSIDE_R = 1.0    # a ball must first be seen this many radii outside the cell...
MIN_SPEED_R = 35.0 # ...and cross into it this fast, in radii per second (rolling and wobbling balls are slower)
SAME_S = 0.07      # two entries this close in time and place are one ball seen as two tracks
SPILL_S = 1.2      # balls pour out within this long after the tip
SPILL_R = 7.0      # and are counted this many radii around the emptying cell


class Field:
    """Where each hive cell is in the picture at any match time."""

    def __init__(self, ft: dict, size=None):
        """size: (width, height) of the copy of the video in use, if the field was tracked on another one."""
        ok = np.isfinite(np.asarray(ft["P"])).all(axis=(1, 2))
        self.t = np.asarray(ft["t"])[ok]
        P = np.asarray(ft["P"])[ok]
        P = P / P[:, 2:, 3:]
        if size is not None:
            tw, th = ft["size"] if "size" in ft else (1920, 1080)
            P = P * np.array([size[0] / tw, size[1] / th, 1.0])[None, :, None]
        self.P = P
        self.tips = {s: tips(ft["t"], ft[s], C.START_UP[s]) for s in ("red", "blue")}
        self._hulls = {}

    def pose(self, t):
        i = int(np.clip(np.searchsorted(self.t, t), 1, len(self.t) - 1))
        a = np.clip((t - self.t[i - 1]) / (self.t[i] - self.t[i - 1]), 0, 1)
        return self.P[i - 1] * (1 - a) + self.P[i] * a

    def up(self, side, t):
        n = sum(x <= t for x in self.tips[side])
        return C.START_UP[side] if n % 2 == 0 else OTHER[C.START_UP[side]]

    def hull(self, side, t, raised=True):
        k = side, round(t * 10), raised
        if k not in self._hulls:
            up = self.up(side, t)
            end = up if raised else OTHER[up]
            X = np.concatenate([C._outline(C.cell(side, end, up, f)) for f in ("out", "in")])
            self._hulls[k] = cv2.convexHull(C.project(self.pose(t), X).astype(np.float32))
        return self._hulls[k]

    def depth(self, side, b: Ball, raised=True):
        """How far inside the cell's outline a ball is, in ball radii. Negative = outside."""
        return cv2.pointPolygonTest(self.hull(side, b.t, raised), (b.x, b.y), True) / b.r


def balls_by_frame(det, fps, start) -> dict:
    """det rows: frame, class, confidence, x1, y1, x2, y2."""
    out = {}
    for f, c, p, x1, y1, x2, y2 in np.asarray(det).tolist():
        if int(c) in KINDS and p >= MIN_CONF:
            out.setdefault(int(f), []).append(
                Ball(f / fps - start, (x1 + x2) / 2, (y1 + y2) / 2, max((x2 - x1 + y2 - y1) / 4, 1), KINDS[int(c)], p, "yolo"))
    return out


def arrivals(balls: dict, field: Field) -> list[dict]:
    """Balls that fly into a raised cell and are still in it when last seen."""
    tr = ArcTracker()
    for f in sorted(balls):
        tr.step(balls[f][0].t, balls[f], {})
    out = []
    for t in tr.finish():
        if len(t) < MIN_POINTS:
            continue
        best = None
        for side in ("red", "blue"):
            d = [field.depth(side, b) for b in t]
            k = next((i for i, v in enumerate(d) if v > 0), 0)
            if k == 0 or min(d[:k]) > -OUTSIDE_R:
                continue
            a, b = t[max(0, k - 4)], t[k]
            speed = np.hypot(b.x - a.x, b.y - a.y) / max(b.t - a.t, 1e-3) / b.r
            # The track may outlive the fill: judge where the ball is a second after it came in.
            j = max(i for i, q in enumerate(t) if q.t <= b.t + 1.0)
            if speed >= MIN_SPEED_R and d[j] > 0 and (best is None or d[j] > best[0]):
                best = d[j], side, k
        if best:
            _, side, k = best
            seen = [q.kind for q in t[:k + 10]]
            out.append({"t": t[k].t, "hive": side, "kind": max(set(seen), key=seen.count), "track": t[:k + 1],
                        "conf": float(np.mean([q.conf for q in t[:k + 10]]))})
    out.sort(key=lambda e: e["t"])
    keep = []
    for e in out:
        b = e["track"][-1]
        if not any(e["hive"] == q["hive"] and e["t"] - q["t"] < SAME_S and
                   np.hypot(b.x - q["track"][-1].x, b.y - q["track"][-1].y) < 2 * b.r for q in keep):
            keep.append(e)
    return keep


def fills(balls: dict, field: Field, end=158.0) -> list[dict]:
    """One row per fill: when, how it ended, and the three counts."""
    got, out = arrivals(balls, field), []
    frames = sorted(balls)
    at = np.array([balls[f][0].t for f in frames])
    for side in ("red", "blue"):
        edges = [0.0, *field.tips[side], end]
        for i, (a, b) in enumerate(zip(edges, edges[1:])):
            tipped = i < len(edges) - 2
            settled = a + (SPILL_S if i else 0)
            rest = [sum(q.conf >= REST_CONF and field.depth(side, q) > 0 for q in balls[f])
                    for f in np.array(frames)[(at >= max(settled, b - 6)) & (at < b - 0.3)]]
            spill = [sum(field.depth(side, q, raised=False) > -SPILL_R for q in balls[f])
                     for f in np.array(frames)[(at >= b) & (at < b + SPILL_S)]] if tipped else []
            out.append({"hive": side, "from": a, "to": b, "tipped": tipped,
                        "in": sum(e["hive"] == side and a <= e["t"] < b for e in got),
                        "rest": int(np.median(rest)) if rest else 0, "spill": int(max(spill, default=0))})
    return out

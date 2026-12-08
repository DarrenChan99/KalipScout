"""Ball arcs -> shots. Everything here is in IMAGE pixels: balls are in the air, so the floor
homography doesn't apply to them.

A shot = a fast arc whose first point is next to a robot box (the shooter). It's scored when the
arc ends inside the hive cell that is facing up at that moment.
"""
from dataclasses import dataclass, field

import numpy as np

from .game import BALL_COLOR

MAX_GAP_S = 0.15       # a track survives this long without a detection
GATE_MIN_PX = 30.0     # association radius around the prediction, plus GATE_K * speed
GATE_K = 0.8
GATE_FIRST_PX = 60.0  # 1-point tracks have no velocity yet: allow a full launch step (~1300 px/s @30fps)
KIND_PENALTY_PX = 25.0  # prefer linking same-color detections
MIN_POINTS = 5
MIN_SPEED_R = 60.0     # peak speed in ball radii per second. Robots drive ~25 diameters/s; launches 100+
ATTR_K = 0.6           # first point within ATTR_K * box height of a robot box -> that robot shot it
CELL_GROW_R = 2.0      # cell box grown by this many ball radii for the "ended in cell" test
YOLO_WEIGHT = 2.0      # YOLO's class label outvotes color when both saw the ball


@dataclass
class Ball:
    t: float
    x: float
    y: float
    r: float
    kind: str   # pollen | red_nectar | blue_nectar
    conf: float
    src: str    # color | yolo


@dataclass
class Shot:
    t: float
    slot: str | None
    kind: str
    scored: bool
    hive: str | None
    conf: float
    pts: list = field(default_factory=list)

    @property
    def color(self) -> str:
        return BALL_COLOR[self.kind]

    @property
    def ball(self) -> str:
        return "pollen" if self.kind == "pollen" else "nectar"


def inside(x, y, box, grow=0.0) -> bool:
    x1, y1, x2, y2 = box
    return x1 - grow <= x <= x2 + grow and y1 - grow <= y <= y2 + grow


def box_dist(x, y, box) -> float:
    x1, y1, x2, y2 = box
    return float(np.hypot(max(x1 - x, 0, x - x2), max(y1 - y, 0, y - y2)))


class ArcTracker:
    # ponytail: greedy nearest-neighbour linking; Hungarian/Kalman if crossing arcs get mixed up
    def __init__(self):
        self.active: list[list[Ball]] = []
        self.done: list[list[Ball]] = []

    def step(self, t: float, balls: list[Ball], robot_boxes: dict[str, tuple]) -> None:
        # Balls inside a robot box are held balls, bumpers or signs: never part of a flight.
        balls = [b for b in balls if not any(inside(b.x, b.y, bx) for bx in robot_boxes.values())]
        still = []
        for tr in self.active:
            (still if t - tr[-1].t <= MAX_GAP_S else self.done).append(tr)
        self.active = still

        pairs = []
        for i, tr in enumerate(self.active):
            px, py, speed = self._predict(tr, t)
            gate = GATE_FIRST_PX if len(tr) < 2 else GATE_MIN_PX + GATE_K * speed
            for j, b in enumerate(balls):
                d = float(np.hypot(b.x - px, b.y - py)) + (KIND_PENALTY_PX if b.kind != tr[-1].kind else 0)
                if d <= gate:
                    pairs.append((d, i, j))
        used_t, used_b = set(), set()
        for _, i, j in sorted(pairs):
            if i not in used_t and j not in used_b:
                self.active[i].append(balls[j])
                used_t.add(i)
                used_b.add(j)
        self.active += [[b] for j, b in enumerate(balls) if j not in used_b]

    @staticmethod
    def _predict(tr: list[Ball], t: float):
        last = tr[-1]
        if len(tr) < 2:
            return last.x, last.y, 0.0
        prev = tr[-2]
        dt = max(last.t - prev.t, 1e-6)
        vx, vy = (last.x - prev.x) / dt, (last.y - prev.y) / dt
        k = t - last.t
        return last.x + vx * k, last.y + vy * k, float(np.hypot(vx, vy) * k)

    def finish(self) -> list[list[Ball]]:
        out, self.done, self.active = self.done + self.active, [], []
        return out


def classify(tr: list[Ball], robots_at, up_cells_at) -> Shot | None:
    """robots_at(t) -> {slot: box}; up_cells_at(t) -> {hive_alliance: box of the up-facing cell}."""
    if len(tr) < MIN_POINTS:
        return None
    a = np.array([(b.t, b.x, b.y) for b in tr])
    dt = np.diff(a[:, 0])
    speed = np.hypot(np.diff(a[:, 1]), np.diff(a[:, 2])) / np.maximum(dt, 1e-6)
    r = float(np.median([b.r for b in tr]))
    if speed.max() < MIN_SPEED_R * r:
        return None  # rolling / pushed ball, not a launch

    first = tr[0]
    slot, best = None, float("inf")
    for s, bx in robots_at(first.t).items():
        d = box_dist(first.x, first.y, bx)
        if d <= ATTR_K * (bx[3] - bx[1]) and d < best:
            slot, best = s, d

    scored, hive = False, None
    for b in tr[-3:]:
        for side, cell in up_cells_at(b.t).items():
            if inside(b.x, b.y, cell, CELL_GROW_R * r):
                scored, hive = True, side

    votes: dict[str, float] = {}
    for b in tr:
        votes[b.kind] = votes.get(b.kind, 0) + b.conf * (YOLO_WEIGHT if b.src == "yolo" else 1)
    kind = max(votes, key=votes.get)
    conf = float(np.mean([b.conf for b in tr])) * min(1.0, len(tr) / 10) * (1.0 if slot else 0.5)
    return Shot(t=round(first.t, 2), slot=slot, kind=kind, scored=scored, hive=hive, conf=round(conf, 2),
                pts=[[round(b.t, 3), round(b.x), round(b.y)] for b in tr])

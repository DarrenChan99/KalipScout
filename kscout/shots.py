"""Ball arcs -> shots. Everything here is in IMAGE pixels: balls are in the air, so the floor
homography doesn't apply to them.

Counted the way a person counts, by watching the hive. A shot = a ball that flies into a hive's zone from
outside it, on a path that falls the way gravity makes things fall. Rolling, held and resting balls, shirts
and the hive's own moving frame don't. It's scored if it stays in the hive, and the robot that shot it is
found by running the arc backwards.
"""
from dataclasses import dataclass, field

import numpy as np

from .game import BALL_COLOR

MAX_GAP_S = 0.15       # a track survives this long without a detection
GATE_MIN_PX = 30.0     # association radius around the prediction, plus GATE_K * speed
GATE_K = 0.8
GATE_FIRST_PX = 90.0  # 1-point tracks have no velocity yet: allow a full launch step (~1300 px/s @30fps)
KIND_PENALTY_PX = 25.0  # prefer linking same-color detections
MIN_POINTS = 5
MIN_SPEED_R = 25.0     # peak speed on the arc, in ball radii per second
ZONE_GROW_R = 3.0      # hive zone = hive box grown by this many ball radii (web/lib/calib.ts draws the same)
ARC_WINDOW_S = 0.8     # the arc is fitted from this long before the ball enters the zone...
ARC_AFTER_S = 0.1      # ...to this long after (then it hits things)
G_R = (80.0, 600.0)    # fall acceleration in ball radii/s^2. Real shots on home401 measure 115-430, rollers ~0
ARC_RMS_R = 0.8        # max wobble around the fitted arc, in ball radii
MIN_TRAVEL = 0.4       # a shot covers at least this fraction of the hive's height; a twitch of the hive doesn't
SETTLE_S = 1.0         # a ball out of the zone again within this long bounced out or flew past
REBOUND_S = 0.25       # the tracker loses a ball when it bounces. A ball that appears this soon after...
REBOUND_R = 6.0        # ...and this many radii from where a shot ended, and leaves the hive, is that shot
BACKTRACE_S = 0.8      # run the arc back at most this long to find the robot
ATTR_K = 0.6           # arc passes within ATTR_K * box height of a robot box -> that robot shot it
CELL_GROW_R = 1.0      # hive box grown by this many ball radii for the "stayed in" test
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
    r: float = 0.0  # ball radius, px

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


def hive_box(h: dict) -> tuple:
    """Everything a hive covers: its crop and both cells. Cells swap places when it tips, so `scored` doesn't
    care which one is up."""
    b = np.array([h["crop"], *h["cells"]], float)
    return (*b[:, :2].min(axis=0).tolist(), *b[:, 2:].max(axis=0).tolist())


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


class _Arc:
    """x(t) straight, y(t) a parabola, fitted to the points around the moment the ball enters the zone."""

    def __init__(self, pts: list[Ball], r: float):
        a = np.array([(b.t, b.x, b.y) for b in pts])
        self.t0 = a[0, 0]
        t = a[:, 0] - self.t0
        self.px, self.py = np.polyfit(t, a[:, 1], 1), np.polyfit(t, a[:, 2], 2)
        self.g = 2 * self.py[0] / r
        self.rms = float(np.sqrt(np.mean((np.polyval(self.py, t) - a[:, 2]) ** 2))) / r
        self.speed = float((np.hypot(np.diff(a[:, 1]), np.diff(a[:, 2])) / np.maximum(np.diff(t), 1e-6)).max()) / r

    def ok(self) -> bool:
        return G_R[0] <= self.g <= G_R[1] and self.rms <= ARC_RMS_R and self.speed >= MIN_SPEED_R

    def at(self, t: float) -> tuple[float, float]:
        return float(np.polyval(self.px, t - self.t0)), float(np.polyval(self.py, t - self.t0))


def _shooter(arc: _Arc, t0: float, robots_at) -> tuple[str | None, float]:
    """Walk the arc back from t0. The first robot it runs into shot it, else the one it passes closest to."""
    slot, t_hit, best = None, t0, float("inf")
    for t in np.arange(t0, t0 - BACKTRACE_S, -1 / 60):
        x, y = arc.at(t)
        for s, bx in robots_at(t).items():
            d = box_dist(x, y, bx)
            if d <= ATTR_K * (bx[3] - bx[1]) and d < best:
                slot, t_hit, best = s, float(t), d
        if best == 0:
            break
    return slot, t_hit


def classify(tr: list[Ball], robots_at, hives: dict) -> Shot | None:
    """robots_at(t) -> {slot: box}; hives = the calibration's {alliance: {crop, cells}}."""
    if len(tr) < MIN_POINTS:
        return None
    r = float(np.median([b.r for b in tr]))
    hits = []  # (didn't end in it, distance from the end to the hive's middle, side, entry index, end, hive box)
    for side, h in hives.items():
        box = hive_box(h)
        ins = [inside(b.x, b.y, box, ZONE_GROW_R * r) for b in tr]
        if True in ins and not ins[0]:
            k = ins.index(True)
            end = [b for b in tr if b.t <= tr[k].t + SETTLE_S][-1]
            mid = float(np.hypot(end.x - (box[0] + box[2]) / 2, end.y - (box[1] + box[3]) / 2))
            hits.append((not inside(end.x, end.y, box, CELL_GROW_R * r), mid, side, k, end, box))
    if not hits:
        return None
    # Seen from the side, one hive stands in front of the other: count the one it ended in, or nearest.
    missed, _, side, k, end, box = min(hits, key=lambda h: h[:2])

    if np.hypot(end.x - tr[0].x, end.y - tr[0].y) < MIN_TRAVEL * (box[3] - box[1]):
        return None

    flight = [b for b in tr if -ARC_WINDOW_S <= b.t - tr[k].t <= ARC_AFTER_S]
    if len(flight) < MIN_POINTS:
        return None
    arc = _Arc(flight, float(np.median([b.r for b in flight])))
    if not arc.ok():
        return None

    slot, t = _shooter(arc, flight[0].t, robots_at)
    votes: dict[str, float] = {}
    for b in flight:
        votes[b.kind] = votes.get(b.kind, 0) + b.conf * (YOLO_WEIGHT if b.src == "yolo" else 1)
    conf = float(np.mean([b.conf for b in flight])) * min(1.0, len(flight) / 10) * (1.0 if slot else 0.5)
    return Shot(t=round(t, 2), slot=slot, kind=max(votes, key=votes.get), scored=not missed,
                hive=side, conf=round(conf, 2),
                pts=[[round(b.t, 3), round(b.x), round(b.y)] for b in tr if b.t <= tr[k].t + SETTLE_S], r=r)


def find(tracks: list[list[Ball]], robots_at, hives: dict) -> list[Shot]:
    """Every shot in the match, in order."""
    out, rest = [], []
    for tr in tracks:
        s = classify(tr, robots_at, hives)
        if s:
            out.append(s)
        else:
            rest.append(tr)
    out.sort(key=lambda s: s.t)
    for s in out:
        if not s.scored:
            continue
        (te, xe, ye), box = s.pts[-1], hive_box(hives[s.hive])
        for tr in rest:
            if (len(tr) >= 3 and 0 <= tr[0].t - te <= REBOUND_S and np.hypot(tr[0].x - xe, tr[0].y - ye) <= REBOUND_R * s.r
                    and not inside(*[(b.x, b.y) for b in tr if b.t <= te + SETTLE_S][-1], box, ZONE_GROW_R * s.r)):
                s.scored = False
                rest.remove(tr)
                break
    return out


FLIGHT_TRAVEL_R = 10.0  # a flight covers at least this many ball radii (calibration-free stand-in for MIN_TRAVEL)


def flights(tracks: list[list[Ball]]) -> list[list[Ball]]:
    """Tracks that fly like a shot somewhere along them, without hives: used to pick label frames.
    Returns the arc window of each, in order of start time."""
    out = []
    for tr in tracks:
        if len(tr) < MIN_POINTS:
            continue
        # A swinging hive's red/blue edges look like nectar to the color detector: nectar needs a YOLO sighting.
        if not any(b.kind == "pollen" or b.src == "yolo" for b in tr):
            continue
        r = float(np.median([b.r for b in tr]))
        for i in range(len(tr) - MIN_POINTS + 1):  # ponytail: O(n^2) per track; tracks are short
            w = [b for b in tr[i:] if b.t - tr[i].t <= ARC_WINDOW_S]
            if len(w) < MIN_POINTS or np.hypot(w[-1].x - w[0].x, w[-1].y - w[0].y) < FLIGHT_TRAVEL_R * r:
                continue
            if _Arc(w, r).ok():
                out.append(w)
                break
    return sorted(out, key=lambda w: w[0].t)

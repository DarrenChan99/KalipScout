"""What a robot does over and over: its scoring cycles, where it shoots from, where it stops, how far it drives."""
import numpy as np

from . import game

VOLLEY_GAP_S = 4.0    # balls closer together than this belong to one visit to the hive
SPOT_IN = 18.0        # shots from within this distance of each other come from one spot
STOP_IN, STOP_S = 6.0, 3.0  # staying within this many inches this long is a stop
SPEED_S = 1.0         # speed is measured over this long, so a jump of the box doesn't look like a sprint
MAX_FPS = 12.0        # ft/s: faster than any FTC robot drives, so it is a tracking jump


def distance(samples):
    """(feet driven, top speed in ft/s) from positions one SPEED_S apart, skipping gaps and jumps."""
    if len(samples) < 2:
        return 0.0, 0.0
    a = np.array(samples, float)
    t = np.arange(a[0, 0], a[-1, 0], SPEED_S)
    i = np.clip(np.searchsorted(a[:, 0], t), 0, len(a) - 1)
    ok = np.abs(a[i, 0] - t) < SPEED_S / 2
    d = np.linalg.norm(np.diff(a[i, 1:], axis=0), axis=1) / 12
    v = d / SPEED_S
    good = ok[1:] & ok[:-1] & (v < MAX_FPS)
    moving = good & (d > 0.25)  # a parked robot's position still trembles by an inch or two
    return float(d[moving].sum()), float(np.percentile(v[moving], 95)) if moving.any() else 0.0


def cycles(times):
    """Visits to the hive: runs of balls with no long pause between them."""
    out = []
    for t in sorted(times):
        if out and t - out[-1]["end"] <= VOLLEY_GAP_S:
            out[-1]["end"] = t
            out[-1]["balls"] += 1
        else:
            out.append({"start": t, "end": t, "balls": 1})
    return out


def spots(points):
    """Places shots come from: [{x, y, balls}], most used first."""
    out = []
    for p in map(np.array, points):
        near = min(out, key=lambda c: np.linalg.norm(np.mean(c, 0) - p), default=None)
        if near is not None and np.linalg.norm(np.mean(near, 0) - p) <= SPOT_IN:
            near.append(p)
        else:
            out.append([p])
    return [{"x": round(float(np.mean(c, 0)[0]), 1), "y": round(float(np.mean(c, 0)[1]), 1), "balls": len(c)}
            for c in sorted(out, key=len, reverse=True)]


def stops(samples):
    """Places it stood still: [{x, y, s, t}]."""
    out, i = [], 0
    a = np.array(samples, float).reshape(-1, 3)
    while i < len(a):
        j = i
        while j + 1 < len(a) and np.linalg.norm(a[j + 1, 1:] - a[i, 1:]) <= STOP_IN and a[j + 1, 0] - a[j, 0] < 2:
            j += 1
        if a[j, 0] - a[i, 0] >= STOP_S:
            x, y = np.median(a[i:j + 1, 1:], 0)
            out.append({"x": round(float(x), 1), "y": round(float(y), 1), "s": round(float(a[j, 0] - a[i, 0]), 1), "t": float(a[i, 0])})
        i = j + 1
    return out


def summary(samples, shots, at):
    """samples: [(t, x, y)]. shots: times this robot's balls left it. at(samples, t): its position then, or None."""
    c = cycles(shots)
    tele = [q["start"] for q in c if q["start"] >= game.TELEOP_START]
    feet, top = distance(samples)
    return {"distance_ft": round(feet), "top_speed_fps": round(top, 1), "cycles": c,
            "cycle_s": round(float(np.median(np.diff(tele))), 1) if len(tele) > 2 else None,
            "shot_spots": spots([p for t in shots if (p := at(samples, t))]), "stops": stops(samples)}

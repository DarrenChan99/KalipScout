"""Who is which robot, for a whole match, from saved detections.

Boxes are linked into short tracks, then the short tracks are grouped into the match's robots by looks, alliance
color and whether a robot could have driven from one to the next. Two tracks seen together are never one robot."""
import numpy as np

from . import camera as C

MIN_CONF = 0.35
LINK_IOU = 0.3
NESTED = 0.85        # share of the smaller box inside the bigger one
GAP_S = 0.4          # a box may vanish this long inside one short track
MIN_TRACK_S = 0.5
IN_FIELD = 14.0      # in: how far outside the walls a robot's floor point may land from camera error
BOX_DEPTH = 8.0      # in: the box bottom is the robot's near edge, its middle is about this much farther away
V_MAX = 120.0        # in/s
OVERLAP_S = 0.3      # two boxes on one robot may overlap this long while a track hands over
W_LOOK, W_TINT, W_DRIVE = 1.0, 0.3, 0.3
MAX_COST = 0.6
START_S = 1.0        # robots seen by now are where they started


def iou(a, b):
    x = np.maximum(0, np.minimum(a[:, None, 2], b[None, :, 2]) - np.maximum(a[:, None, 0], b[None, :, 0]))
    y = np.maximum(0, np.minimum(a[:, None, 3], b[None, :, 3]) - np.maximum(a[:, None, 1], b[None, :, 1]))
    area = lambda q: (q[:, 2] - q[:, 0]) * (q[:, 3] - q[:, 1])
    return x * y / (area(a)[:, None] + area(b)[None] - x * y + 1e-6)


def floor(P, boxes):
    """Field positions (in) of the robots in these boxes, seen by camera P."""
    p = C.floor_xy(P, np.c_[(boxes[:, 0] + boxes[:, 2]) / 2, boxes[:, 3]])
    d = p + np.linalg.solve(P[:, :3], P[:, 3])[:2]  # from the camera to the robot
    return p + d / np.linalg.norm(d, axis=1, keepdims=True) * BOX_DEPTH


def one_box_each(rows, box, conf):
    """Drop a box that lies inside a surer one: a robot half hidden by the wall is often boxed twice."""
    out = []
    for k in sorted(rows, key=lambda k: -conf[k]):
        a = box[k]
        for o in out:
            b = box[o]
            both = max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))
            if both > NESTED * min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1])):
                break
        else:
            out.append(k)
    return out


def short_tracks(d, robot: int, field) -> list[dict]:
    d = dict(d)  # an open .npz unpacks an array again every time it is read
    fps, off = float(d["fps"]), float(d["start"])
    det = d["det"]
    keep = np.flatnonzero((det[:, 1] == robot) & (det[:, 2] >= MIN_CONF))
    look = {int(r): i for i, r in enumerate(d["look_row"])}
    live, done = [], []
    fs, first = np.unique(det[keep, 0], return_index=True)
    for f, rows in zip(fs, np.split(keep, first[1:])):
        t = f / fps - off
        rows = one_box_each(rows, det[:, 3:7], det[:, 2])
        at = dict(zip(rows, floor(field.pose(t), det[rows, 3:7])))
        rows = [k for k in rows if (at[k] > -IN_FIELD).all() and (at[k] < 144 + IN_FIELD).all()]
        done += [x for x in live if t - x["t"][-1] > GAP_S]
        live = [x for x in live if t - x["t"][-1] <= GAP_S]
        free = set(rows)
        if live and rows:
            m = iou(np.array([x["box"][-1] for x in live]), det[rows, 3:7])
            for i, j in sorted(np.argwhere(m > LINK_IOU).tolist(), key=lambda q: -m[q[0], q[1]]):
                if rows[j] in free and live[i]["t"][-1] < t:
                    _add(live[i], t, det[rows[j]], at[rows[j]], look.get(int(rows[j])), d)
                    free.discard(rows[j])
        for k in free:
            live.append({"t": [], "box": [], "xy": [], "look": [], "tint": []})
            _add(live[-1], t, det[k], at[k], look.get(int(k)), d)
    out = []
    for x in done + live:
        if x["t"][-1] - x["t"][0] >= MIN_TRACK_S and x["look"]:
            x["n"] = len(x["look"])
            x["look"], x["tint"] = np.mean(x["look"], 0), np.mean(x["tint"], 0)
            out.append(x)
    return sorted(out, key=lambda x: x["t"][0])


def _add(x, t, row, xy, i, d):
    x["t"].append(t), x["box"].append(row[3:7]), x["xy"].append(xy)
    if i is not None:
        x["look"].append(d["look"][i].astype(float)), x["tint"].append(d["tint"][i])


def _cos(a, b):
    return 1 - float(a @ b / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-9))


def _side(tint):
    return float((tint[1] - tint[0]) / (tint.sum() + 0.02))  # -1 red ... +1 blue


def _clash(x, group):
    return any(min(x["t"][-1], g["t"][-1]) - max(x["t"][0], g["t"][0]) > OVERLAP_S for g in group)


def _cost(x, group):
    n = np.array([g["n"] for g in group], float)
    look = np.average([g["look"] for g in group], 0, n)
    tint = np.average([g["tint"] for g in group], 0, n)
    before = max((g for g in group if g["t"][0] <= x["t"][0]), key=lambda g: g["t"][-1], default=None)
    after = min((g for g in group if g["t"][0] > x["t"][0]), key=lambda g: g["t"][0], default=None)
    drive = 0.0
    for a, b in ((before, x), (x, after)):
        if a and b:
            gap = max(b["t"][0] - a["t"][-1], 0.1)
            need = np.linalg.norm(b["xy"][0] - a["xy"][-1]) - 24  # a robot can hide behind another
            drive = max(drive, need / gap / V_MAX if need > 0 else 0)
    return W_LOOK * _cos(x["look"], look) + W_TINT * abs(_side(x["tint"]) - _side(tint)) / 2 + W_DRIVE * min(drive, 3)


def group(short: list[dict], n: int = 4) -> list[list[dict]]:
    """Up to n robots. Starts from the moment when the most tracks were in view for the longest."""
    if not short:
        return []
    length = lambda x: x["t"][-1] - x["t"][0]
    # Everyone is parked against a wall when the match starts, so that is the best time to tell robots apart.
    now = lambda t: sorted((y for y in short if y["t"][0] <= t <= y["t"][-1]), key=length, reverse=True)[:n]
    best = now(START_S)
    for x in short:
        c = now(x["t"][0] + 0.1)
        if len(c) > len(best):
            best = c
    robots = [[x] for x in best]
    rest = [x for x in short if not any(x is b for b in best)]
    while rest:
        # Settle the surest match first; every one makes the robots' looks better known.
        c = [(min(_cost(x, g) / (1 + min(length(x), 10) / 10) if not _clash(x, g) else np.inf for g in robots), i) for i, x in enumerate(rest)]
        v, i = min(c)
        if v > MAX_COST:
            break
        x = rest.pop(i)
        min((g for g in robots if not _clash(x, g)), key=lambda g: _cost(x, g)).append(x)
    for g in robots:
        g.sort(key=lambda x: x["t"][0])
    return robots


def name(robots) -> dict:
    """{'red1': tracks, ...}. Rule G304: a robot starts on its own alliance's half, red on the left from the
    audience. One that was not seen at the start goes by the color on it. Then left to right within an alliance."""
    def blue(g):
        if g[0]["t"][0] <= START_S:
            return g[0]["xy"][0][0] > 72
        return _side(np.average([x["tint"] for x in g], 0, [x["n"] for x in g])) > 0
    out = {}
    for color, own in (("red", [g for g in robots if not blue(g)]), ("blue", [g for g in robots if blue(g)])):
        for k, g in enumerate(sorted(own, key=lambda g: g[0]["xy"][0][0])):
            out[f"{color}{k + 1}"] = g
    return out

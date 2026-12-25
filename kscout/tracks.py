"""Who is which robot, for a whole match, from saved detections.

Boxes are linked into short tracks, then the short tracks are grouped into the match's robots by looks, alliance
color and whether a robot could have driven from one to the next. Two tracks seen together are never one robot."""
import cv2
import numpy as np

from . import camera as C

MIN_CONF = 0.35
LINK_IOU = 0.3
NESTED = 0.85        # share of the smaller box inside the bigger one
GAP_S = 0.4          # a box may vanish this long inside one short track
MIN_TRACK_S = 0.3
IN_FIELD = 14.0      # in: how far outside the walls a robot's floor point may land from camera error
BOX_DEPTH = 8.0      # in: the box bottom is the robot's near edge, its middle is about this much farther away
V_MAX = 120.0        # in/s
OVERLAP_S = 0.3      # two boxes on one robot may overlap this long while a track hands over
SLACK = 24.0         # in: position jumps this much when a robot comes out from behind another
W_DRIVE = 2.0
NEXT_S, NEXT_IN, W_NEXT = 1.5, 30.0, 10.0  # a track that starts where another just ended is likely the same robot
LEAVE_OUT = 6.0, 6.0, 6.0, 15.0, 15.0, 15.0  # cost of "none of the robots" per round: learn from the sure ones first
DIMS, TINT = 24, 5.0 # fingerprint size kept, and the weight of the red and blue share in it
BEAM = 400
VIEWS = 4
CROWD_IOU = 0.15     # boxes overlapping more than this may swap robots: end both short tracks there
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
        if len(rows) > 1:
            m = iou(det[rows, 3:7], det[rows, 3:7])
            crowded = {k for i, k in enumerate(rows) if (np.delete(m[i], i) > CROWD_IOU).any()}
        else:
            crowded = set()
        free = set(rows)
        if live and rows:
            m = iou(np.array([x["box"][-1] for x in live]), det[rows, 3:7])
            for i, j in sorted(np.argwhere(m > LINK_IOU).tolist(), key=lambda q: -m[q[0], q[1]]):
                # Where two robots meet, boxes can swap. Cut there and let looks decide who came out.
                if rows[j] in free and live[i]["t"][-1] < t and live[i]["crowded"] == (rows[j] in crowded):
                    _add(live[i], t, det[rows[j]], at[rows[j]], look.get(int(rows[j])), d)
                    free.discard(rows[j])
        for k in free:
            live.append({"t": [], "box": [], "xy": [], "look": [], "tint": [], "crowded": k in crowded})
            _add(live[-1], t, det[k], at[k], look.get(int(k)), d)
    out = []
    for x in done + live:
        if x["t"][-1] - x["t"][0] >= MIN_TRACK_S and x["look"]:
            x["looks"], x["tints"] = np.array(x.pop("look")), np.array(x.pop("tint"))
            x["n"], x["tint"] = len(x["looks"]), x["tints"].mean(0)
            out.append(x)
    return sorted(out, key=lambda x: x["t"][0])


def _add(x, t, row, xy, i, d):
    x["t"].append(t), x["box"].append(row[3:7]), x["xy"].append(xy)
    if i is not None:
        x["look"].append(d["look"][i].astype(float)), x["tint"].append(d["tint"][i])


def _side(tint):
    return float((tint[1] - tint[0]) / (tint.sum() + 0.02))  # -1 red ... +1 blue


def _features(short):
    """Every fingerprint of every short track, rescaled so that only what tells this match's robots apart counts.

    Within one short track the robot is the same, so whatever varies there (angle, light, blur) is noise."""
    X = np.concatenate([np.c_[x["looks"], x["tints"] * TINT] for x in short])
    who = np.repeat(np.arange(len(short)), [len(x["looks"]) for x in short])
    X = X - X.mean(0)
    _, _, V = np.linalg.svd(X, full_matrices=False)
    X = X @ V[:DIMS].T
    mean = np.array([X[who == i].mean(0) for i in range(len(short))])
    W = X - mean[who]
    S = W.T @ W / max(len(W) - len(short), 1)
    S += np.eye(len(S)) * np.trace(S) / len(S) * 0.1
    L = np.linalg.cholesky(np.linalg.inv(S))
    X = X @ L
    return [X[who == i] for i in range(len(short))]


def _views(X):
    """A few typical looks of one robot: its front, back and sides differ more than two robots can."""
    k = min(VIEWS, max(1, len(X) // 15))
    if k == 1:
        return X.mean(0, keepdims=True)
    _, _, c = cv2.kmeans(X.astype(np.float32), k, None, (3, 30, 0.01), 3, cv2.KMEANS_PP_CENTERS)
    return c


def _drive(a, b):
    """Cost of the trip from the end of one track to the start of the next. Negative = it carries straight on."""
    gap = max(b["t"][0] - a["t"][-1], 0.1)
    far = np.linalg.norm(b["xy"][0] - a["xy"][-1])
    if gap < NEXT_S and far < NEXT_IN:
        return -W_NEXT * (1 - gap / NEXT_S) * (1 - far / NEXT_IN)
    return min(max((far - SLACK) / gap / V_MAX - 0.5, 0) * W_DRIVE, 6.0)


def _assign(short, cost, n):
    """Best robot for every short track, in time order (beam search). -1 = not one of them."""
    beam = [(0.0, (None,) * n, ())]  # total, last track of each robot, choices
    for i, x in enumerate(short):
        new = []
        for c, last, ch in beam:
            new.append((c + cost[i, n], last, ch + (-1,)))
            for k in range(n):
                p = last[k]
                if p is not None and short[p]["t"][-1] - x["t"][0] > OVERLAP_S:
                    continue
                d = 0 if p is None else _drive(short[p], x)
                new.append((c + cost[i, k] + d, last[:k] + (i,) + last[k + 1:], ch + (k,)))
        seen, beam = set(), []
        for q in sorted(new, key=lambda q: q[0]):
            if q[1] not in seen:  # same robots in the same places: only the cheapest history matters
                seen.add(q[1])
                beam.append(q)
                if len(beam) == BEAM:
                    break
    return beam[0][2]


def group(short: list[dict], n: int = 4) -> list[list[dict]]:
    """Up to n robots, each a list of short tracks in time order."""
    if not short:
        return []
    length = lambda x: x["t"][-1] - x["t"][0]
    # Everyone is parked against a wall when the match starts, so that is the best time to tell robots apart.
    now = lambda t: sorted((i for i, y in enumerate(short) if y["t"][0] <= t <= y["t"][-1]), key=lambda i: -length(short[i]))[:n]
    seed = now(START_S)
    for x in short:
        c = now(x["t"][0] + 0.1)
        if len(c) > len(seed):
            seed = c
    n = len(seed)
    F = _features(short)
    mine = [[i] for i in seed]
    choice = None
    for leave_out in LEAVE_OUT:
        mu = [_views(np.concatenate([F[i] for i in g])) for g in mine]
        cost = np.zeros((len(short), n + 1))
        for i, f in enumerate(F):
            d = np.stack([((f[:, None] - m[None]) ** 2).sum(2).min(1) for m in mu], 1) / 2
            d = np.minimum(d - d.min(1, keepdims=True), 8).mean(0)  # how much worse than the best robot
            cost[i, :n] = d * (1 + min(len(f), 60) / 10)
            cost[i, n] = leave_out * (1 + min(len(f), 60) / 10)
        for k, i in enumerate(seed):  # the seeds define the robots
            cost[i] = 1e6
            cost[i, k] = 0
        new = _assign(short, cost, n)
        choice = new
        mine = [[i for i, c in enumerate(choice) if c == k] for k in range(n)]
    return [[short[i] for i in g] for g in mine]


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

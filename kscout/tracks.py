"""Who is which robot, for a whole match, from saved detections.

Boxes are linked into short tracks, then the short tracks are grouped into the match's robots by looks, alliance
color and whether a robot could have driven from one to the next. Two tracks seen together are never one robot."""
from collections import Counter
from difflib import SequenceMatcher

import cv2
import numpy as np

from . import camera as C, game

MIN_CONF = 0.35
LINK_IOU = 0.3
NESTED = 0.85        # share of the smaller box inside the bigger one
GAP_S = 0.4          # a box may vanish this long inside one short track
MIN_TRACK_S = 0.3
IN_FIELD = 14.0      # in: how far outside the walls a robot's floor point may land from camera error
BOX_DEPTH = 8.0      # in: the box bottom is the robot's near edge, its middle is about this much farther away
NEAR_WALL_IN = 60.0  # in from the audience wall, which can hide the lower part of a robot...
HIDDEN = 0.85        # ...that then looks less than this share of its height
ROBOT_HALF = 9.0
V_MAX = 120.0        # in/s
OVERLAP_S = 0.3      # two boxes on one robot may overlap this long while a track hands over
SLACK = 24.0         # in: position jumps this much when a robot comes out from behind another
W_DRIVE = 2.0
NEXT_S, NEXT_IN, W_NEXT = 1.5, 30.0, 10.0  # a track that starts where another just ended is likely the same robot
LEAVE_OUT = 10.0, 10.0, 10.0, 20.0, 20.0, 20.0  # cost of "none of the robots" per round: learn from the sure ones first
DIMS, TINT = 24, 5.0 # fingerprint size kept, and the weight of the red and blue share in it
PLATE_MATCH, PLATE_VOTES, W_PLATE = 0.75, 3, 10.0
BEAM = 150
VIEWS = 4
TWICE_S, W_TWICE, W_APART = 3.0, 4.0, 20.0
SWAP_N, SWAP_GAIN = 6, 25.0  # fingerprints on either side of a swap, and how much better two robots must explain them
CROWD_IOU = 0.15     # boxes overlapping more than this may swap robots: end both short tracks there
START_S = 1.0        # robots seen by now are where they started
PLATES = 5           # plate readings at which their color counts half
WALL_IN = 45.0       # in: every robot starts touching a wall (G304), so a box farther in than this is something else
                     # (real ones measure up to 37 when half hidden, a spectator's phone 52)
DEEP_IN = 30.0       # in from the middle line: surely that alliance's half
SAME_SPOT = 8.0      # in
STARTS = 3           # moments to grow the robots from; the one that explains the match best wins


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


def stand(P, boxes, xy):
    """How tall (in) what is in each box is, if it stands at xy."""
    X = np.c_[xy, np.zeros(len(xy))]
    a, b = C.project(P, X), C.project(P, X + (0, 0, 10.0))
    return (boxes[:, 3] - boxes[:, 1]) / np.maximum(np.hypot(*(a - b).T) / 10, 1e-6)


def lift_hidden(robots, field):
    """Moves robots whose lower part is hidden, mostly by the near wall. The bottom of the box is then too high in the
    picture, which puts the robot too far away; its top is still right, and its height is known from the rest of the match."""
    for g in robots:
        tall = [stand(field.pose(t), b[None], p[None])[0] for x in g for t, b, p in zip(x["t"][::5], x["box"][::5], x["xy"][::5])
                if p[1] > NEAR_WALL_IN]
        if len(tall) < 10:
            continue
        H = float(np.median(tall))
        for x in g:
            xy = []
            for t, b, p in zip(x["t"], x["box"], x["xy"]):
                if p[1] <= NEAR_WALL_IN:
                    P = field.pose(t)
                    if stand(P, b[None], p[None])[0] < HIDDEN * H:
                        up = P.copy()
                        up[:, 3] += P[:, 2] * H  # the floor raised to the robot's top
                        q = floor(up, np.array([[b[0], b[1], b[2], b[1]]]))[0]
                        p = np.array([q[0], np.clip(q[1], ROBOT_HALF, p[1])])
                xy.append(p)
            x["xy"] = xy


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


def short_tracks(d, robot: int, field, plates=None) -> list[dict]:
    d = dict(d)  # an open .npz unpacks an array again every time it is read
    fps, off = float(d["fps"]), float(d["start"])
    det = d["det"]
    keep = np.flatnonzero((det[:, 1] == robot) & (det[:, 2] >= MIN_CONF))
    look = {int(r): i for i, r in enumerate(d["look_row"])}
    reads = {}
    if plates is not None:
        tints = plates["tint"] if "tint" in plates else np.zeros((len(plates["row"]), 2))
        for k, text, tint in zip(plates["row"], plates["text"], tints):
            reads.setdefault(int(k), []).append((str(text), *tint.tolist()))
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
                    live[i]["reads"] += [(t, *r) for r in reads.get(int(rows[j]), ())]
                    free.discard(rows[j])
        for k in free:
            live.append({"t": [], "box": [], "xy": [], "look": [], "tint": [], "look_t": [], "reads": [], "crowded": k in crowded})
            live[-1]["reads"] += [(t, *r) for r in reads.get(int(k), ())]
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
        x["look"].append(d["look"][i].astype(float)), x["tint"].append(d["tint"][i]), x["look_t"].append(t)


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
    S += np.eye(len(S)) * (np.trace(S) / len(S) * 0.1 + 1e-6)  # a robot that never moves looks the same every time
    L = np.linalg.cholesky(np.linalg.inv(S))
    X = X @ L
    return [X[who == i] for i in range(len(short))]


def _views(X):
    """A few typical looks of one robot: its front, back and sides differ more than two robots can."""
    k = min(VIEWS, max(1, len(X) // 15))
    if k == 1:
        return X.mean(0, keepdims=True)
    cv2.setRNGSeed(0)  # the same video must give the same answer. With 3 tries instead of 30 it hung on the luck of the seed
    _, _, c = cv2.kmeans(X.astype(np.float32), k, None, (3, 30, 0.01), 30, cv2.KMEANS_PP_CENTERS)
    return c


def _drive(a, b):
    """Cost of the trip from the end of one track to the start of the next. Negative = it carries straight on."""
    gap = max(b["t"][0] - a["t"][-1], 0.1)
    far = np.linalg.norm(b["xy"][0] - a["xy"][-1])
    if gap < NEXT_S and far < NEXT_IN:
        return -W_NEXT * (1 - gap / NEXT_S) * (1 - far / NEXT_IN)
    return min(max((far - SLACK) / gap / V_MAX - 0.5, 0) * W_DRIVE, 6.0)


def _same(read, number):
    return SequenceMatcher(None, read, number).ratio() >= PLATE_MATCH


def _fits(read, numbers):
    """The numbers a read may stand for. An exact one leaves no doubt, however alike two teams' numbers are."""
    return [read] if read in numbers else [m for m in numbers if _same(read, m)]


def _numbers(short, mine, teams):
    """The number each robot wears, by majority of the reads in its tracks. None = never read well enough.
    teams: {'red1': '6165', ...} if known. A robot that starts deep in one half cannot be a team of the other."""
    color = {str(m): k.rstrip("12") for k, m in (teams or {}).items()}

    def barred(g, m):
        x = next((short[i]["xy"][0][0] for i in g if short[i]["t"][0] <= START_S), 72)
        return m in color and abs(x - 72) > DEEP_IN and color[m] != ("red" if x < 72 else "blue")
    votes = [Counter(q[1] for i in g for q in short[i]["reads"]) for g in mine]
    names = list(color) or [r for r, c in sum(votes, Counter()).most_common() if len(r) >= 4 and c >= PLATE_VOTES]
    score = {(k, m): sum(c for r, c in v.items() if m in (_fits(r, names) if color else [m] * _same(r, m))) for k, v in enumerate(votes) for m in names if not barred(mine[k], m)}
    out = [None] * len(mine)
    for (k, m), c in sorted(score.items(), key=lambda q: -q[1]):
        if c >= PLATE_VOTES and out[k] is None and not any(o and (m == o if color else _same(m, o)) for o in out):
            out[k] = m
    return out


def _clash(a, b):
    """Cost of a and b being one robot although both are in view for a while. None = impossible."""
    both = a["t"][-1] - b["t"][0]
    if both <= OVERLAP_S:
        return 0.0
    if both > TWICE_S:
        return None
    # Close together: one robot boxed twice, top and bottom. Far apart: one box is a phantom or changed robots, so
    # it takes strong evidence, such as its number.
    far = np.linalg.norm(a["xy"][int(np.searchsorted(a["t"], b["t"][0]))] - b["xy"][0]) > SLACK
    return both * (W_APART if far else W_TWICE)


def _cut(x, k):
    """Two short tracks from one, before and after its k-th fingerprint."""
    at = x["look_t"][k]
    i = int(np.searchsorted(x["t"], at))
    out = []
    for a, b, u, v in ((0, i, 0, k), (i, len(x["t"]), k, len(x["looks"]))):
        y = {**x, "t": x["t"][a:b], "box": x["box"][a:b], "xy": x["xy"][a:b], "looks": x["looks"][u:v], "tints": x["tints"][u:v],
             "look_t": x["look_t"][u:v], "reads": [q for q in x["reads"] if (q[0] < at) == (b == i)]}
        y["n"], y["tint"] = v - u, y["tints"].mean(0)
        out.append(y)
    return out


def _swapped_at(d):
    """Fingerprint index where one track stops looking like one robot and starts looking like another, or None.
    d: fingerprints x robots, how badly each fits."""
    if len(d) < 2 * SWAP_N:
        return None
    c = np.concatenate([np.zeros((1, d.shape[1])), np.cumsum(d, 0)])
    two = c.min(1) + (c[-1] - c).min(1)
    k = SWAP_N + int(np.argmin(two[SWAP_N:len(d) - SWAP_N + 1]))
    return k if c[-1].min() - two[k] > SWAP_GAIN else None


def _assign(short, cost, n):
    """Best robot for every short track, in time order (beam search). -1 = not one of them."""
    beam = [(0.0, (None,) * n, ())]  # total, last track of each robot, choices
    for i, x in enumerate(short):
        new = []
        for c, last, ch in beam:
            new.append((c + cost[i, n], last, ch + (-1,)))
            for k in range(n):
                p = last[k]
                d = 0 if p is None else _clash(short[p], x)
                if d is None:
                    continue
                d += 0 if p is None else _drive(short[p], x)
                new.append((c + cost[i, k] + d, last[:k] + (i,) + last[k + 1:], ch + (k,)))
        seen, beam = set(), []
        for q in sorted(new, key=lambda q: q[0]):
            if q[1] not in seen:  # same robots in the same places: only the cheapest history matters
                seen.add(q[1])
                beam.append(q)
                if len(beam) == BEAM:
                    break
    return beam[0][0], beam[0][2]


def group(short: list[dict], n: int = 4, teams: dict | None = None) -> list[list[dict]]:
    """Up to n robots, each a list of short tracks in time order. teams: {'red1': '6165', ...} if known."""
    if not short:
        return []
    length = lambda x: x["t"][-1] - x["t"][0]
    # Everyone is parked against a wall when the match starts, so that is the best time to tell robots apart.
    # A spectator's phone or head can look like a robot all match long. It gets an identity of its own, dropped at the end.
    wall = lambda x: min(*x["xy"][0], *(game.FIELD - x["xy"][0]))
    junk = [i for i, x in enumerate(short) if x["t"][0] <= START_S <= x["t"][-1] and wall(x) > WALL_IN]
    spot = np.array([np.median(x["xy"], 0) for x in short])
    # Its box breaks up and comes back in the same place, so nothing seen there may stand for a robot.
    bad = {i for i in range(len(short)) if any(np.linalg.norm(spot[i] - spot[j]) < SAME_SPOT for j in junk)}
    now = lambda t: sorted((i for i, y in enumerate(short) if y["t"][0] <= t <= y["t"][-1] and i not in bad),
                           key=lambda i: -length(short[i]))[:n]
    sets = {tuple(sorted(now(t))) for t in [START_S, *(x["t"][0] + 0.1 for x in short)]}
    most = max(len(q) for q in sets)
    # The best moments to tell robots apart: all of them in view, each for a good while.
    sets = sorted((q for q in sets if len(q) == most), key=lambda q: -min((length(short[i]) for i in q), default=0))
    first = tuple(sorted(now(START_S)))
    picks = ([first] if len(first) == most else []) + [q for q in sets if q != first]
    F = _features(short)
    return min((_grow(short, F, [*q, *junk], most, teams) for q in picks[:STARTS]), key=lambda r: r[0])[1]


def _grow(short, F, seed, real, teams):
    """(cost, robots) grown from the short tracks in `seed`; only the first `real` of them are robots."""
    n = len(seed)
    mine = [[i] for i in seed]
    fit = lambda f, mu: np.stack([((f[:, None] - m[None]) ** 2).sum(2).min(1) for m in mu], 1) / 2
    for r, leave_out in enumerate(LEAVE_OUT):
        mu = [_views(np.concatenate([F[i] for i in g])) for g in mine]
        if r == 2:  # the robots' looks are known well enough by now to notice two of them in one track
            new, new_F, where = [], [], {}
            for i, (x, f) in enumerate(zip(short, F)):
                where[i] = len(new)
                d = fit(f, mu)
                k = _swapped_at(np.minimum(d - d.min(1, keepdims=True), 8))
                new += [x] if k is None else _cut(x, k)
                new_F += [f] if k is None else [f[:k], f[k:]]
            short, F, seed = new, new_F, [where[i] for i in seed]
        cost = np.zeros((len(short), n + 1))
        worn = _numbers(short, mine, teams) if r != 2 else worn
        for i, f in enumerate(F):
            d = fit(f, mu)
            d = np.minimum(d - d.min(1, keepdims=True), 8).mean(0)  # how much worse than the best robot
            cost[i, :n] = d * (1 + min(len(f), 60) / 10)
            cost[i, n] = leave_out * len(f) / 10
            for text, c in Counter(q[1] for q in short[i]["reads"]).items():
                near = _fits(text, [m for m in worn if m])
                fits = [k for k in range(n) if worn[k] in near]
                if len(fits) == 1:  # a number on the robot beats any likeness
                    cost[i, [k for k in range(n + 1) if k != fits[0]]] += W_PLATE * min(c, 5)
        for k, i in enumerate(seed):  # the seeds define the robots
            cost[i] = 1e6
            cost[i, k] = 0
        total, choice = _assign(short, cost, n)
        mine = [[i for i, c in enumerate(choice) if c == k] for k in range(n)]
    return total, [[short[i] for i in g] for g in mine[:real]]


def name(robots, teams: dict | None = None) -> dict:
    """{'red1': tracks, ...}. teams: {'red1': '6165', ...} if the schedule is known; a robot whose number was read then
    gets its own slot. Otherwise two against two, by the color of the number plate, the color of the robot and the starting half (rule G304), left to right."""
    def blue(g):
        """More than 0 = blue. A robot near the middle line says little by its place, so its color decides."""
        half = np.clip((g[0]["xy"][0][0] - 72) / 36, -1, 1) if g[0]["t"][0] <= START_S else 0
        plates = np.array([q[2:] for x in g for q in x["reads"] if len(q) > 2]).reshape(-1, 2)
        sure = len(plates) / (len(plates) + PLATES)
        return half + 2 * _side(np.average([x["tint"] for x in g], 0, [x["n"] for x in g])) + 4 * sure * _side(plates.sum(0))
    out, left = {}, list(robots)
    if teams:
        pieces = [x for g in robots for x in g]
        at = {id(x): i for i, x in enumerate(pieces)}
        slot = {str(v): k for k, v in teams.items()}
        for g, m in zip(robots, _numbers(pieces, [[at[id(x)] for x in g] for g in robots], teams)):
            if m:
                out[slot[m]] = g
                left = [x for x in left if x is not g]
    free = {c: 2 - sum(k.startswith(c) for k in out) for c in ("red", "blue")}
    left.sort(key=blue)
    if len(left) == sum(free.values()):
        reds = free["red"]
    else:
        reds = int(np.clip(sum(blue(g) <= 0 for g in left), len(left) - free["blue"], free["red"]))
    for color, own in (("red", left[:reds]), ("blue", left[reds:])):
        open_slots = [f"{color}{k}" for k in (1, 2) if f"{color}{k}" not in out]
        for k, g in zip(open_slots, sorted(own, key=lambda g: g[0]["xy"][0][0])):
            out[k] = g
    return {k: out[k] for k in sorted(out, key=lambda k: (k[0] == "b", k))}


def teams_of(robots: dict, teams: dict | None = None) -> dict:
    """{'red1': '6165', ...} for the robots whose number could be read."""
    pieces = [x for g in robots.values() for x in g]
    at = {id(x): i for i, x in enumerate(pieces)}
    got = _numbers(pieces, [[at[id(x)] for x in g] for g in robots.values()], teams)
    return {k: m for k, m in zip(robots, got) if m}

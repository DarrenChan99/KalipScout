"""Livestreams that switch cameras: where the picture jumps, which camera is showing, and what each one can tell.

Works on the two pictures a second field_track already has, so the video is not read again. The field is found once per
camera. A time without a camera that shows the field is "not seen", never "nothing happened": a hive that stands the
other way after such a gap did tip, but when is not known. The scoreboard in the picture is read too and kept apart:
it is what the scorekeeper pressed, not what the camera saw."""
import json

import cv2
import numpy as np

from . import game, overlay

WORK_W = 640
SAME = 15             # background points two pictures of one camera share at least; see bench/CUTS.md
AGAIN = 40            # and this many when a camera comes back later: crowds and close-ups share up to 16 by chance
BLANK = 50            # a picture with fewer points is no camera at all: black or "No signal" has about 10, real ones 190 and more
SKIP = 2              # pictures a cross-fade may take up
MIN_SHOT = 3          # pictures; anything shorter is not worth finding a camera in
MIN_CAMERA_S = 6.0    # a camera on screen for less than this in all is not looked at
MAX_CAMERAS = 4       # the ones longest on screen; finding the field takes up to a minute each
NEAR_CUT_S = 3.0      # two cameras must agree on a hive this close to a cut
SURE = 1.0            # field_track.SURE, which cannot be imported from here
BAR = 54              # px at 720 high: the black title bar over the scoreboard
ROBOTS = 2.0          # of the four robots, how many a camera must follow on average to say what they did
WEAK = 0.2            # a picture that shares less than this of what its camera's pictures usually share is not that camera's
EARLY_S, LATE_S = 3.0, 8.0  # the scorekeeper presses this much before or after the hive tips (bench/OVERLAY.md)


# --- which camera

def blank(im: np.ndarray, at: int | None) -> np.ndarray:
    """The picture without the scoreboard, which stays put when the camera changes. at: its top row at 720 high."""
    if at is None:
        return im
    im, s = im.copy(), im.shape[0] / overlay.H
    im[max(0, int((at - BAR) * s)):int((at + 124) * s)] = 0
    return im


def features(im: np.ndarray, sift):
    s = WORK_W / im.shape[1]
    k, d = sift.detectAndCompute(cv2.cvtColor(cv2.resize(im, None, fx=s, fy=s, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY), None)
    return np.float32([p.pt for p in k]).reshape(-1, 2), d


def shared(a, b) -> int:
    """How many background points of two pictures move together."""
    if a[1] is None or b[1] is None or min(len(a[0]), len(b[0])) < 8:
        return 0
    m = [q[0] for q in cv2.BFMatcher().knnMatch(a[1], b[1], k=2) if q[0].distance < 0.75 * q[1].distance]
    if len(m) < 6:
        return 0
    M, ok = cv2.estimateAffinePartial2D(a[0][[p.queryIdx for p in m]], b[0][[p.trainIdx for p in m]], method=cv2.RANSAC,
                                        ransacReprojThreshold=4)
    return 0 if M is None else int(ok.sum())


def shots(n: int, same) -> list[tuple[int, int]]:
    """[first, last] picture of every uncut stretch. same(i, j): do these two show the same view?
    A cut: nothing before it is found again right after it, also when a picture or two in between are left out, as they
    may be half of each camera. One blurred or covered picture is no cut: the ones around it still match."""
    def torn(i, skip):  # is the view gone between picture i and picture i + 1 + skip?
        return not any(same(a, b) for b in (i + 1 + skip, i + 2 + skip) for a in (i, i - 1) if a >= 0 and b < n)
    gaps: list[tuple[int, int]] = []  # last picture before, first one after
    for skip in range(SKIP + 1):  # clean cuts first, or the pictures beside one would pass for a cross-fade
        for i in range(n - 1 - skip):
            if torn(i, skip) and not any(a <= i + 1 + skip and i <= b for a, b in gaps):
                gaps.append((i, i + 1 + skip))
    gaps.sort()
    return list(zip([0] + [b for _, b in gaps], [a for a, _ in gaps] + [n - 1]))


def cameras(n: int, same, again=None) -> np.ndarray:
    """Which camera each picture is from: 0, 1, ... in order of appearance, -1 = a cross-fade or too short to tell.
    again(i, j): the same question as same(), but asked more strictly, for a camera that comes back later."""
    cam, looks, again = np.full(n, -1), [], again or same
    for a, b in shots(n, same):
        if b - a + 1 < MIN_SHOT:
            continue
        # Not the first or last picture: they may still be half of the camera before or after.
        mine = sorted({a + 1, (a + b) // 2, b - 1})
        # Static cameras come back to the very same view; a handheld one that does not is a new camera.
        k = next((k for k, seen in enumerate(looks) if any(again(i, j) for i in seen for j in mine)), len(looks))
        if k == len(looks):
            looks.append([])
        looks[k] += mine
        cam[a:b + 1] = k
    return cam


def changes(cam: np.ndarray) -> list[int]:
    """Pictures at which another camera takes over."""
    on = np.flatnonzero(cam >= 0)
    return [int(b) for a, b in zip(on, on[1:]) if cam[a] != cam[b]]


# --- following the field with each camera

def follow(frames: list, size: tuple[int, int], one) -> dict:
    """field_track's result for these (match time, jpeg) pictures. one(frames) follows the field with a single camera.
    With one camera up to the buzzer, that is the answer, untouched: result screens after it are no concern."""
    get = lambda k: cv2.imdecode(frames[k][1], cv2.IMREAD_COLOR)
    t, sift, feats, rows, at = np.array([f[0] for f in frames]), cv2.SIFT_create(800), [], [], []
    for k in range(len(frames)):
        im = get(k)
        small = cv2.resize(im, (overlay.W, overlay.H), interpolation=cv2.INTER_AREA)
        r = overlay.read(small)
        if r:
            rows.append((float(t[k]), r)), at.append(r["y0"])
        feats.append(im)
        feats[k] = features(blank(im, int(np.median(at)) if at else None), sift)
    at = int(np.median(at)) if len(at) >= 0.2 * len(frames) else None
    empty, known = [len(f[0]) < BLANK for f in feats], {}

    def alike(i, j):
        if (i, j) not in known:
            known[i, j] = shared(feats[i], feats[j]) if not (empty[i] or empty[j]) else WORK_W * int(empty[i] and empty[j])
        return known[i, j]
    cam = cameras(len(frames), lambda i, j: alike(i, j) >= SAME, lambda i, j: alike(i, j) >= AGAIN)
    board = {"board": json.dumps(scoreboard(rows))}
    if not (t[changes(cam)] <= game.MATCH_END).any():
        return one(frames) | board
    step = float(np.median(np.diff(t)))
    got = {}
    for c in sorted(range(cam.max() + 1), key=lambda c: -(cam == c).sum())[:MAX_CAMERAS]:
        idx = np.flatnonzero(cam == c)
        if len(idx) * step >= MIN_CAMERA_S and not empty[idx[len(idx) // 2]]:
            mine = [(frames[k][0], cv2.imencode(".jpg", blank(get(k), at), [cv2.IMWRITE_JPEG_QUALITY, 92])[1]) for k in idx]
            r = one(mine)
            if r["ok"]:
                got[c] = idx, r
    if not got:
        return {"ok": False, "why": "no camera shows the field"} | board
    return merge(t, cam, got) | {"size": size} | board


def merge(t: np.ndarray, cam: np.ndarray, got: dict) -> dict:
    """One track out of the cameras' own. got: camera -> (its pictures, field_track's result for them)."""
    n = len(t)
    out = {"ok": True, "t": t, "P": np.full((n, 3, 4), np.nan), "inliers": np.zeros(n, int), "red": np.full(n, np.nan),
           "blue": np.full(n, np.nan), "cam": cam, "cuts": t[changes(cam)]}
    good = trusted(t, cam, got)
    for c in good:
        idx, r = got[c]
        for k in ("P", "inliers", "red", "blue"):
            out[k][idx] = r[k]
        weak = idx[np.asarray(r["inliers"]) < WEAK * np.median(r["inliers"])]
        for k in ("P", "red", "blue"):
            out[k][weak] = np.nan
    best = max(good, key=lambda c: len(got[c][0]))
    return out | {"fit": got[best][1]["fit"], "anchor_t": got[best][1]["anchor_t"], "good": np.array(good)}


def trusted(t, cam, got) -> list[int]:
    """The cameras whose hive readings hold together. A camera with the field placed wrongly reads a hive the wrong way
    up, so the hive seems to tip at the cut to it and back at the cut away from it. Real tips do not follow the cuts."""
    read = {s: np.full(len(t), np.nan) for s in ("red", "blue")}
    for idx, r in got.values():
        for s in read:
            read[s][idx] = r[s]
    good = sorted(got, key=lambda c: -got[c][1]["fit"] * len(got[c][0]))
    for c in good[1:]:
        for s, m in read.items():
            sure = np.flatnonzero(np.abs(np.nan_to_num(m)) >= SURE)
            pairs = [(a, b) for a, b in zip(sure, sure[1:]) if (cam[a] == c) != (cam[b] == c) and t[b] - t[a] <= NEAR_CUT_S]
            flips = sum(m[a] * m[b] < 0 for a, b in pairs)
            if flips >= 2 and flips * 2 >= len(pairs):
                good = [x for x in good if x != c]
                for q in read.values():
                    q[got[c][0]] = np.nan
                break
    return good


# --- what was seen

def seen(ft) -> np.ndarray | None:
    """For each time of the track: did a camera show the field? None when the camera never changed."""
    return np.isfinite(np.asarray(ft["P"])).all(axis=(1, 2)) if "cam" in ft else None


def poor(ft, tracks: list[dict]) -> set[int]:
    """Cameras that show the hives but too few robots, as people stand in front or part of the floor is cut off. What a
    robot did cannot be told from them. tracks: tracks.short_tracks."""
    t, n = np.asarray(ft["t"]), np.zeros(len(ft["t"]))
    for x in tracks:
        n[np.unique(np.searchsorted(t, x["t"], side="right")) - 1] += 1
    during = (t >= 0) & (t <= game.MATCH_END)
    return {int(c) for c in ft["good"] if (k := during & (ft["cam"] == c)).any() and n[k].mean() < ROBOTS}


def saw(ft, a: float, b: float, but=()) -> bool:
    """Did a usable camera, other than these, show the field at any time from a to b? Always yes with a single camera."""
    on = seen(ft)
    if on is not None:
        on = on & ~np.isin(ft["cam"], list(but))
    t = np.asarray(ft["t"])
    return on is None or bool(on[(t >= a - 0.01) & (t <= b + 0.01)].any())


def spans(t, on) -> list[list[float]]:
    """[from, to] of every stretch where `on`."""
    edge = np.flatnonzero(np.diff(np.r_[0, np.asarray(on, int), 0]))
    return [[round(float(t[a]), 1), round(float(t[b - 1]), 1)] for a, b in zip(edge[::2], edge[1::2])]


def views(ft) -> dict | None:
    """For the result: how often the camera changed and which part of the match a usable camera saw."""
    on = seen(ft)
    if on is None:
        return None
    t = np.asarray(ft["t"])
    k = (t >= 0) & (t <= game.MATCH_END)
    return {"cuts": int(((ft["cuts"] >= 0) & (ft["cuts"] <= game.MATCH_END)).sum()), "usable": round(float(on[k].mean()), 2),
            "seen": spans(t[k], on[k]), "not_seen": spans(t[k], ~on[k])}


def hide(det: np.ndarray, at: np.ndarray, ft) -> np.ndarray:
    """The detections with those from unusable times given no confidence. Between two pictures only counts what both saw
    with one camera, since the cut lies somewhere between them. at: match time of each detection."""
    t, on, cam = np.asarray(ft["t"]), seen(ft), np.asarray(ft["cam"])
    i = np.clip(np.searchsorted(t, at, side="right"), 1, len(t) - 1)
    det = det.copy()
    det[~(on[i - 1] & on[i] & (cam[i - 1] == cam[i])), 2] = 0
    return det


def unsure_since(ft, side: str, tip: float) -> float | None:
    """The last time the hive was read before this tip, if a cut or an unseen time lies between: it tipped somewhere in
    there. None when the camera watched it tip."""
    if "cam" not in ft:
        return None
    t, m, on, cam = (np.asarray(x) for x in (ft["t"], ft[side], seen(ft), ft["cam"]))
    before = np.flatnonzero((t < tip) & (np.abs(np.nan_to_num(m)) >= SURE))
    a, b = int(before[-1]) if len(before) else 0, int(np.searchsorted(t, tip))
    broken = not on[a:b + 1].all() or len(set(cam[a:b + 1].tolist())) > 1
    return float(t[a]) if broken and t[b] - t[a] > 0 else None


# --- the scoreboard, a source of its own

def scoreboard(rows: list[tuple[float, dict]]) -> dict | None:
    """What the scoreboard in the picture says: each alliance's tips and when they were counted, or None without one."""
    if len(rows) < 20:
        return None
    out: dict = {"seen": round(sum(0 <= t <= game.MATCH_END for t, _ in rows) / (2 * game.MATCH_END), 2)}
    for a in ("red", "blue"):
        reads = [(t, r[a]["tips"]) for t, r in rows if r[a]["tips"] is not None and t >= -1]
        tips, _ = overlay.tip_times(reads)
        score = [r[a]["score"] for t, r in rows if r[a]["score"] is not None and t > game.MATCH_END - 5]
        out[a] = {"tips": [{"t": round(x["t"], 1), "period": game.period(x["t"])} for x in tips] if reads else None,
                  "last_t": round(reads[-1][0], 1) if reads else None, "score": score[-1] if score else None}
    return out


def missed(board: dict, tips: dict) -> dict:
    """The scoreboard with, for each of its tips, whether the camera found one that fits. The two counts stay apart."""
    for a in ("red", "blue"):
        left = [(x.get("after", x["t"]), x["t"]) for x in tips[a]]
        for x in board[a]["tips"] or []:
            k = next((k for k, (lo, hi) in enumerate(left) if lo - EARLY_S <= x["t"] <= hi + LATE_S), None)
            x["camera"] = k is not None
            if k is not None:
                left.pop(k)
    return board


def doubt(board: dict, tips: dict, views: dict | None) -> str | None:
    """A line for people when our tips and the scoreboard's do not add up. A field placed wrongly can fit well enough to
    pass, but then its hives do not tip when the real ones do. The scorekeeper misses a tip now and then too, so this only
    asks to look. How far the hives lie outside the picture tells nothing: see bench/CUTS.md."""
    read = [a for a in ("red", "blue") if board[a]["tips"] is not None]
    hidden = views and any(b - a >= 1 for a, b in views["not_seen"])  # then a few tips of ours may well be missing

    def off(a):
        theirs, sure = len(board[a]["tips"]), board[a]["last_t"] - LATE_S  # a later tip may not have been on the board yet
        return sum(x["t"] <= sure for x in tips[a]) > theirs or (len(tips[a]) < theirs and not hidden)
    if not any(map(off, read)):
        return None
    say = lambda n: ", ".join(f"{len(n[a])} {a}" for a in read)
    return (f"Check the field. Tips Vision counted: {say(tips)}. On the scoreboard in the video: {say({a: board[a]['tips'] for a in read})}. "
            "Either can be wrong, so none of this match’s numbers are certain.")

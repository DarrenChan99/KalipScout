"""3D field model and camera pose. Inches; origin at the audience-left floor corner, x right, y away from the
audience, z up (same x, y as game.py). One pose gives robot floor positions and where each hive opening is.

Hive sizes are from manual TU15 Figures 9-8 to 9-11, cross-checked with the AprilTag field map.
"""
import cv2
import numpy as np

F = 144.0
PIVOT_Z = 43.95
HIVE_X = {"red": 72 - 12.75, "blue": 72 + 12.75}
TILT = np.radians(30)
CELL_OUT, CELL_IN = 21.455, 9.42   # opening and back of a cell, distance from the pivot along the arm
CELL_FLOOR, CELL_TOP = -1.36, 12.64  # across the arm: cell floor and roof peak
SHOULDER = 6.5                      # where side walls end and the roof starts; best fit on Berkeley Q17
CELL_HALF_W = 10.0
START_UP = {"red": "aud", "blue": "far"}  # cell facing up at the start of a match
OTHER = {"aud": "far", "far": "aud"}
STATES = [(r, b) for r in ("aud", "far") for b in ("aud", "far")]
AT_START = [(START_UP["red"], START_UP["blue"])]


def cell(side: str, end: str, up: str, face: str = "out") -> np.ndarray:
    """5 corners (floor-left, floor-right, shoulder-right, peak, shoulder-left) of one end of a cell.
    end: 'aud' | 'far'; up: the end facing up now; face: 'out' = the opening, 'in' = the closed back."""
    s = CELL_OUT if face == "out" else CELL_IN
    a = TILT if end == up else -TILT
    d = -1 if end == "aud" else 1
    w = CELL_HALF_W
    prof = [(-w, CELL_FLOOR), (w, CELL_FLOOR), (w, SHOULDER), (0, CELL_TOP), (-w, SHOULDER)]
    return np.array([[HIVE_X[side] + dx, 72 + d * (s * np.cos(a) - h * np.sin(a)),
                      PIVOT_Z + s * np.sin(a) + h * np.cos(a)] for dx, h in prof])


def landmarks(red_up: str = "aud", blue_up: str = "far") -> dict[str, np.ndarray]:
    """Named 3D points that can be picked out in a video frame."""
    p = {"floor_al": (0, 0, 0), "floor_ar": (F, 0, 0), "floor_fr": (F, F, 0), "floor_fl": (0, F, 0)}
    for n, x, y in (("al", -1, -1), ("ar", 1, -1), ("fr", 1, 1), ("fl", -1, 1)):
        p[f"foot_{n}"] = (72 + x * 24.73, 72 + y * 19.475, 0)
    for side, up in (("red", red_up), ("blue", blue_up)):
        for end in ("aud", "far"):
            for face in ("out", "in"):
                for i, c in enumerate(cell(side, end, up, face)):
                    p[f"{side}_{end}_{'' if face == 'out' else 'in_'}{i}"] = tuple(c)
    return {k: np.array(v, float) for k, v in p.items()}


def solve(names_px: dict[str, tuple], size: tuple[int, int], lm: dict[str, np.ndarray]):
    """Camera (3x4 projection matrix, focal px, RMS px) from named image points. Focal length is unknown for
    internet video, so it's searched. Needs 6+ points that aren't all on the floor. None if nothing fits."""
    names = [n for n in names_px if n in lm]
    if len(names) < 6:
        return None
    X, x = np.array([lm[n] for n in names]), np.array([names_px[n] for n in names], float)
    w, h = size

    def fit(f):
        K = np.array([[f, 0, w / 2], [0, f, h / 2], [0, 0, 1.0]])
        try:
            ok, r, t = cv2.solvePnP(X, x, K, None, flags=cv2.SOLVEPNP_SQPNP)
            if not ok:
                return None
            r, t = cv2.solvePnPRefineLM(X, x, K, None, r, t)
        except cv2.error:  # raised when the points all but fall together, from a camera far off
            return None
        R = cv2.Rodrigues(r)[0]
        q = cv2.projectPoints(X, r, t, K, None)[0].reshape(-1, 2)
        if (X @ R.T + t.T)[:, 2].min() <= 0 or (-R.T @ t)[2, 0] <= 0:  # behind the camera, or camera underground
            return None
        return float(np.sqrt(((q - x) ** 2).sum(1).mean())), f, K @ np.c_[R, t]

    lo, hi, best = 0.4 * w, 4.0 * w, None
    for _ in range(4):
        fs = np.geomspace(lo, hi, 25)
        got = [g for g in map(fit, fs) if g]
        if not got:
            return None
        best = min(got + ([best] if best else []), key=lambda g: g[0])
        lo, hi = best[1] * 0.93 ** (_ + 1), best[1] / 0.93 ** (_ + 1)
    err, f, P = best
    return P, f, err


def project(P: np.ndarray, X) -> np.ndarray:
    X = np.asarray(X, float).reshape(-1, 3)
    q = np.c_[X, np.ones(len(X))] @ P.T
    return q[:, :2] / q[:, 2:]


def floor_xy(P: np.ndarray, px, z: float = 0.0) -> np.ndarray:
    """Image points -> field x, y, assuming they sit at height z."""
    H = np.c_[P[:, 0], P[:, 1], P[:, 2] * z + P[:, 3]]
    px = np.asarray(px, float).reshape(-1, 2)
    q = np.c_[px, np.ones(len(px))] @ np.linalg.inv(H).T
    return q[:, :2] / q[:, 2:]


def draw(img: np.ndarray, P: np.ndarray, red_up: str = "aud", blue_up: str = "far") -> np.ndarray:
    poly = lambda X, c, t=2: cv2.polylines(img, [np.round(project(P, X)).astype(np.int32)], True, c, t, cv2.LINE_AA)
    poly([(0, 0, 0), (F, 0, 0), (F, F, 0), (0, F, 0)], (0, 255, 0))
    lm = landmarks(red_up, blue_up)
    poly([lm[f"foot_{n}"] for n in ("al", "ar", "fr", "fl")], (255, 255, 0))
    for side, up, c in (("red", red_up, (80, 80, 255)), ("blue", blue_up, (255, 160, 60))):
        for end in ("aud", "far"):
            poly(cell(side, end, up), c, 3 if end == up else 2)
            poly(cell(side, end, up, "in"), c, 1)
    return img


# --- snap a rough pose onto the picture -------------------------------------------------------------------
FLOWERS = ((48.0, F - 2), (2.0, 48.0), (F - 2, 96.0), (96.0, 2.0))  # manual Figure 9-17; posts stand just inside the wall
FLOWER_TOP = 19.0
TUBE_MAX = 26    # px at 1920 wide: thickest a hive edge gets
TUBE_MIN = 28    # how much redder (bluer) than its surroundings, 0-255
MIN_SEEN = 0.4   # share of each hive that must be in the picture
W_FLOWERS = 0.4
SNAP_MAX = 40.0  # px at 1920 wide: farther than this from its color, an edge point is treated as hidden


def color_dist(img: np.ndarray) -> dict[str, np.ndarray]:
    """Distance (px) from every pixel to the nearest hive-red, hive-blue and flower-green pixel."""
    # Hive edges are thin tubes, so look for lines redder (bluer) than what is right beside them. A fixed color range
    # loses red tubes against a magenta wall and keeps shirts, banners and scoreboard graphics.
    b, g, r = (c.astype(np.int16) for c in cv2.split(img))
    k = cv2.getStructuringElement(cv2.MORPH_RECT, (max(3, img.shape[1] * TUBE_MAX // 1920) | 1,) * 2)
    m = {}
    for c, more in (("red", r - np.maximum(g, b)), ("blue", b - np.maximum(r, g * 9 // 10))):
        more = np.clip(more, 0, 255).astype(np.uint8)
        m[c] = cv2.subtract(more, cv2.morphologyEx(more, cv2.MORPH_OPEN, k)) > TUBE_MIN
    h, s, v = cv2.split(cv2.cvtColor(img, cv2.COLOR_BGR2HSV))
    m["green"] = (h > 45) & (h < 85) & (s > 110) & (v > 50)
    return {k: cv2.distanceTransform((~x).astype(np.uint8), cv2.DIST_L2, 5) for k, x in m.items()}


def _outline(poly: np.ndarray, n: int = 12) -> np.ndarray:
    k = np.linspace(0, 1, n, endpoint=False)[:, None]
    return np.concatenate([a + (b - a) * k for a, b in zip(poly, np.roll(poly, -1, 0))])


def _model(red_up: str, blue_up: str) -> list[tuple[str, np.ndarray]]:
    hive = [(s, np.concatenate([_outline(cell(s, e, up, f)) for e in ("aud", "far") for f in ("out", "in")]))
            for s, up in (("red", red_up), ("blue", blue_up))]
    z = np.linspace(2, FLOWER_TOP, 12)
    return hive + [("green", np.concatenate([np.c_[np.full((12, 2), xy), z] for xy in FLOWERS]))]


def _sample(d: np.ndarray, q: np.ndarray, cap: float) -> np.ndarray:
    r = cv2.remap(d, q[:, :1].astype(np.float32), q[:, 1:].astype(np.float32), cv2.INTER_LINEAR,
                  borderMode=cv2.BORDER_CONSTANT, borderValue=float(cap))[:, 0]
    return np.minimum(r, cap)


def split(P: np.ndarray):
    """P -> focal, rotation vector, translation."""
    K, R, c = cv2.decomposeProjectionMatrix(P)[:3]
    K = K / K[2, 2]
    c = (c[:3] / c[3]).ravel()
    return (K[0, 0] + K[1, 1]) / 2, cv2.Rodrigues(R)[0].ravel(), -R @ c


def hive_span(P: np.ndarray) -> float:
    q = project(P, np.concatenate([cell(s, "aud", "aud") for s in ("red", "blue")]))
    return float(np.ptp(q[:, 0]))


def agreement(P: np.ndarray, red_up: str, blue_up: str, dist: dict) -> float:
    """0-1: hives and flowers together. Flowers that are hidden, or not green in this light, cost up to W_FLOWERS."""
    hives, flowers = agreements(P, red_up, blue_up, dist)
    return hives * (1 - W_FLOWERS) + flowers * W_FLOWERS


def agreements(P: np.ndarray, red_up: str, blue_up: str, dist: dict) -> tuple[float, float]:
    """(hives, flowers), each 0-1: do the picture and the model cover each other? Model points must land on their color,
    and the thin red and blue edges around the hives must be explained by the model. A shrunken model fails the second."""
    span = hive_span(P)
    tol = 0.03 * span
    h, w = dist["red"].shape
    on, near = [], []
    model = [(k, project(P, X)) for k, X in _model(red_up, blue_up)]
    hive = np.concatenate([q for _, q in model[:2]])
    x0, y0 = np.clip(((hive.min(0) - span / 2) / 4).astype(int), 0, (w // 4, h // 4))
    x1, y1 = np.clip(((hive.max(0) + span / 2) / 4).astype(int), 0, (w // 4, h // 4))
    inside = lambda q: (q[:, 0] >= 0) & (q[:, 0] < w) & (q[:, 1] >= 0) & (q[:, 1] < h)
    if min(inside(q).mean() for _, q in model[:2]) < MIN_SEEN:
        return 0.0, 0.0
    for k, q in model[:2]:
        on.append(_sample(dist[k], q[inside(q)], tol * 4) < tol)  # a hive cut off by the edge of the picture is no miss
        img = np.full((h // 4, w // 4), 255, np.uint8)
        for u, v in np.round(q / 4).astype(int):
            if 0 <= u < w // 4 and 0 <= v < h // 4:
                img[v, u] = 0
        gap = cv2.distanceTransform(img, cv2.DIST_L2, 5)
        ys, xs = np.nonzero(dist[k][::4, ::4][:h // 4, :w // 4] < 1)
        here = (xs >= x0) & (xs < x1) & (ys >= y0) & (ys < y1)  # shirts elsewhere in the room say nothing
        near.append(gap[ys, xs][here] < 2 * tol / 4 + 1)
    a, b = np.concatenate(on).mean() if sum(map(len, on)) else 0.0, np.concatenate(near).mean() if sum(map(len, near)) else 0.0
    q = model[2][1]
    q = q[inside(q)]
    flowers = (_sample(dist["green"], q, tol * 4) < tol).mean() if len(q) else 0.0
    return float(2 * a * b / (a + b) if a + b else 0.0), float(flowers)


def state_margin(P: np.ndarray, dist: dict, side: str) -> float:
    """How much better 'audience cell up' fits than 'far cell up', in px at 1920 wide. Positive = audience up."""
    w = dist[side].shape[1]
    cap = SNAP_MAX * w / 1920
    cost = {}
    for up in ("aud", "far"):
        X = np.concatenate([_outline(cell(side, e, up, f)) for e in ("aud", "far") for f in ("out", "in")])
        cost[up] = np.minimum(_sample(dist[side], project(P, X), cap), cap / 2).mean()
    return float(cost["far"] - cost["aud"]) * 1920 / w


def hives_up(P: np.ndarray, dist: dict) -> tuple[str, str]:
    return tuple("aud" if state_margin(P, dist, s) > 0 else "far" for s in ("red", "blue"))


def refine(P: np.ndarray, img: np.ndarray, dist: dict | None = None, iters: int = 25, reach: float = 1.0, states=STATES):
    """Snap P onto the hives and flowers. Returns (P, red_up, blue_up, cost px, share of
    model points found), or None if the guess isn't a possible camera. Needs a guess that's roughly right.
    states: the (red, blue) hive states it may be in.
    reach: how many times farther than a hive edge a flower may be from where it should stand and still pull."""
    h, w = img.shape[:2]
    return _snap(P, [(np.eye(3), dist or color_dist(img))], (w, h), [[s] for s in states], iters, reach)


def refine_over(P: np.ndarray, views: list, size: tuple[int, int]):
    """Snap one camera onto several pictures at once, or None. views: (homography from P's picture, color_dist there).
    The hives stand differently in them, so the camera can't slide to where it explains one wrong state."""
    up = None
    for _ in range(3):  # the states follow from the camera and the camera from the states
        was, up = up, [hives_up(H @ P, dist) for H, dist in views]
        if up == was:
            break
        got = _snap(P, views, size, [up])
        if got is None:
            return None
        P = got[0]
    return P


def _snap(P, views, size, readings, iters=25, reach=1.0):
    """readings: for each answer to try, the (red, blue) state in every view."""
    w, h = size
    # A guess carried over from another frame is a warped camera, not a physical one: solve for a real one first.
    lm = {k: v for k, v in landmarks().items() if "_in_" not in k}
    real = solve({k: tuple(project(P, v)[0]) for k, v in lm.items()}, (w, h), lm)
    if real is None:
        return None
    f0, r0, t0 = split(real[0])
    cap = min(SNAP_MAX * w / 1920, 0.15 * hive_span(real[0]))  # small in the picture = tighter fit needed
    scale = np.array([0.02, 0.002, 0.002, 0.002, 0.3, 0.3, 1.0])

    def build(p):
        f, r, t = f0 * np.exp(p[0]), r0 + p[1:4], t0 + p[4:]
        return np.array([[f, 0, w / 2], [0, f, h / 2], [0, 0, 1]]) @ np.c_[cv2.Rodrigues(r)[0], t]

    best = None
    for ups in readings:
        models = [_model(*up) for up in ups]

        def res(p):
            M = build(p)
            return np.concatenate([_sample(dist[k], project(H @ M, X), cap * reach) / reach if k == "green" else _sample(dist[k], project(H @ M, X), cap)
                                   for (H, dist), model in zip(views, models) for k, X in model])

        p, lam = np.zeros(7), 1e-2
        e = res(p)
        for _ in range(iters):
            # a point far from its color says little about where to move
            wt = 1 / (1 + (e / (cap / 4)) ** 2)
            J = np.stack([(res(p + d) - res(p - d)) / 2 for d in np.diag(scale)], 1)
            A = J.T @ (J * wt[:, None])
            step = -np.linalg.solve(A + lam * np.diag(np.diag(A) + 1e-6), J.T @ (wt * e)) * scale
            e2 = res(p + step)
            if np.minimum(e2, cap / 2).sum() < np.minimum(e, cap / 2).sum():
                done = np.abs(step / scale).max() < 0.02
                p, e, lam = p + step, e2, lam / 3
                if done:
                    break
            else:
                lam *= 5
                if lam > 1e6:
                    break
        got = (float(np.minimum(e, cap / 2).mean()), build(p), *ups[0], float((e < cap / 8).mean()))
        if best is None or got[0] < best[0]:
            best = got
    c, M, ru, bu, share = best
    return M, ru, bu, c, share


# --- find the field from nothing ----------------------------------------------------------------------------
def look(az: float, elev: float, dist: float, f: float, size: tuple[int, int]) -> np.ndarray:
    """Camera aimed at the hives. az: degrees around the field, 0 = from the audience, 180 = from the far side."""
    w, h = size
    at = np.array([72, 72, 42.0])
    a, e = np.radians(az), np.radians(elev)
    eye = at + dist * np.array([np.sin(a) * np.cos(e), -np.cos(a) * np.cos(e), np.sin(e)])
    z = (at - eye) / dist
    x = np.cross(z, [0, 0, 1])
    x /= np.linalg.norm(x)
    R = np.stack([x, np.cross(z, x), z])
    return np.array([[f, 0, w / 2], [0, f, h / 2], [0, 0, 1]]) @ np.c_[R, -R @ eye]


SEARCH_W = 160
VIEWS = [(az, el, d) for az in (0, -20, 20, -40, 40, 180, 160, 200) for el in (4, 12, 22) for d in (150, 260)]
VIEWS += [(az, 32, 260) for az in (0, -20, 20, 180, 160, 200)]
VIEWS += [(az, el, 260) for az in (0, 90, 180, 270) for el in (40, 62, 88)]  # cameras up high or straight above
SIZES = (0.09, 0.12, 0.16, 0.21, 0.28)  # width of the two hives together, as a share of the picture


def locate(img: np.ndarray, keep: int = 10, states=STATES) -> list:
    """Cameras that may explain this picture, with no starting guess: [(P, red_up, blue_up, cost px, agreement 0-1)],
    best first. One picture can't always tell: a wrong one has scored 0.63 with the right one at 0.56."""
    h, w = img.shape[:2]
    dist = color_dist(img)
    s = SEARCH_W / w
    low = {k: cv2.resize(d, None, fx=s, fy=s, interpolation=cv2.INTER_AREA) * s for k, d in dist.items()}
    sh, sw = low["red"].shape
    by_size = {z: {k: np.minimum(d / (0.12 * z * sw), 1).astype(np.float32) for k, d in low.items()} for z in SIZES}
    pad = sw // 5  # hives may be cut off by the edge of the picture; out there a point counts as half a miss
    by_size = {z: {k: cv2.copyMakeBorder(d - 1, pad, pad, pad, pad, cv2.BORDER_CONSTANT, value=-0.5) for k, d in m.items()} for z, m in by_size.items()}
    found = []
    for az, el, d in VIEWS:
        for ru, bu in states:
            P1 = look(az, el, d, 1.0, (0, 0))
            pts = [(k, project(P1, X)) for k, X in _model(ru, bu)]
            hive = np.concatenate([q for k, q in pts if k != "green"])
            span = np.ptp(hive[:, 0])
            for size in SIZES:
                f = size * sw / span
                total = 0
                for (k, q), wt in zip(pts, (1.0, 1.0, 0.7)):
                    q = np.round(q * f).astype(int)
                    r = int(np.abs(q).max()) + 1
                    ker = np.zeros((2 * r + 1, 2 * r + 1), np.float32)
                    np.add.at(ker, (q[:, 1] + r, q[:, 0] + r), wt / len(q))
                    # Beyond the padding filter2D reads 0, which after the shift by 1 means "far from the color".
                    total = total + wt + cv2.filter2D(by_size[size][k], -1, ker, borderType=cv2.BORDER_CONSTANT)
                y, x = np.unravel_index(total.argmin(), total.shape)
                found.append((float(total[y, x]), az, el, d, f / s, (x - pad + .5) / s, (y - pad + .5) / s))
    found.sort()
    got, used = [], []
    for c, az, el, d, f, x, y in found:
        if any(a == az and abs(x - u) + abs(y - v) < 0.03 * w and abs(np.log(f / g * e / d)) < 0.15 for a, u, v, g, e in used):
            continue
        used.append((az, x, y, f, d))
        P = np.array([[1, 0, x], [0, 1, y], [0, 0, 1]]) @ look(az, el, d, f, (0, 0))
        r = refine(P, img, dist, states=states)
        if r:
            got.append((*r[:4], agreement(*r[:3], dist)))
        if len(used) >= keep:
            break
    best = max(got, key=lambda g: g[4], default=None)
    # The hives alone leave the floor loose. Now that they are in place, let the flowers pull from farther away.
    for reach in (8.0, 4.0) if best else ():
        r = refine(best[0], img, dist, reach=reach, states=states)
        r = r and refine(r[0], img, dist, states=states)
        if r and (a := agreement(*r[:3], dist)) > best[4]:
            best = (*r[:4], a)
            got.append(best)
    return sorted(got, key=lambda g: -g[4])

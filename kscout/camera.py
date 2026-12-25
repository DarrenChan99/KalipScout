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
        ok, r, t = cv2.solvePnP(X, x, K, None, flags=cv2.SOLVEPNP_SQPNP)
        if not ok:
            return None
        r, t = cv2.solvePnPRefineLM(X, x, K, None, r, t)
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
SNAP_MAX = 40.0  # px at 1920 wide: farther than this from its color, an edge point is treated as hidden


def color_dist(img: np.ndarray) -> dict[str, np.ndarray]:
    """Distance (px) from every pixel to the nearest hive-red, hive-blue and flower-green pixel."""
    h, s, v = cv2.split(cv2.cvtColor(img, cv2.COLOR_BGR2HSV))
    m = {"red": ((h < 8) | (h > 172)) & (s > 150) & (v > 90), "blue": (h > 105) & (h < 125) & (s > 140) & (v > 60),
         "green": (h > 45) & (h < 85) & (s > 110) & (v > 50)}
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


def refine(P: np.ndarray, img: np.ndarray, dist: dict | None = None, iters: int = 25):
    """Snap P onto the hives and flowers. Tries every hive state. Returns (P, red_up, blue_up, cost px, share of
    model points found), or None if the guess isn't a possible camera. Needs a guess that's roughly right."""
    dist = dist or color_dist(img)
    h, w = img.shape[:2]
    cap = SNAP_MAX * w / 1920
    # A guess carried over from another frame is a warped camera, not a physical one: solve for a real one first.
    lm = {k: v for k, v in landmarks().items() if "_in_" not in k}
    real = solve({k: tuple(project(P, v)[0]) for k, v in lm.items()}, (w, h), lm)
    if real is None:
        return None
    f0, r0, t0 = split(real[0])
    scale = np.array([0.02, 0.002, 0.002, 0.002, 0.3, 0.3, 1.0])

    def build(p):
        f, r, t = f0 * np.exp(p[0]), r0 + p[1:4], t0 + p[4:]
        return np.array([[f, 0, w / 2], [0, f, h / 2], [0, 0, 1]]) @ np.c_[cv2.Rodrigues(r)[0], t]

    best = None
    for ru in ("aud", "far"):
        for bu in ("aud", "far"):
            model = _model(ru, bu)

            def res(p):
                M = build(p)
                return np.concatenate([_sample(dist[k], project(M, X), cap) for k, X in model])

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
            got = (float(np.minimum(e, cap / 2).mean()), build(p), ru, bu, float((e < cap / 8).mean()))
            if best is None or got[0] < best[0]:
                best = got
    c, M, ru, bu, share = best
    return M, ru, bu, c, share

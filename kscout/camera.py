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

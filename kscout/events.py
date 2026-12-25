"""Per-robot field events from (t, x, y) samples in field inches."""
import numpy as np

from . import game

Sample = tuple[float, float, float]
STILL_IN = 10.0


def resample(raw: list[Sample], hz: float = 5.0, window: int = 5) -> list[Sample]:
    """Bucket to `hz`, then a running median over `window` buckets (kills homography jitter)."""
    if not raw:
        return []
    a = np.array(raw, float)
    keys = np.round(a[:, 0] * hz).astype(int)
    buckets = [(k / hz, *np.median(a[keys == k, 1:], axis=0)) for k in np.unique(keys)]
    b = np.array(buckets)
    half = window // 2
    sm = [np.median(b[max(0, i - half):i + half + 1, 1:], axis=0) for i in range(len(b))]
    return [(round(float(t), 2), round(float(x), 1), round(float(y), 1)) for t, (x, y) in zip(b[:, 0], sm)]


def at(samples: list[Sample], t: float, max_gap: float = 1.5):
    """Position nearest to t, or None if the robot wasn't seen within max_gap seconds. A robot that comes back into
    view where it went out of view was there all along."""
    if not samples:
        return None
    s = min(samples, key=lambda p: abs(p[0] - t))
    if abs(s[0] - t) <= max_gap:
        return s[1], s[2]
    a = max((p for p in samples if p[0] <= t), default=None)
    b = min((p for p in samples if p[0] >= t), default=None)
    if a and b and np.hypot(a[1] - b[1], a[2] - b[2]) <= STILL_IN:
        return a[1], a[2]
    return None


def leave(samples: list[Sample]) -> bool | None:
    p = at(samples, game.AUTO_END)
    if p is None:
        return None
    x, y = p
    dx, dy = game.LEAVE_MIN_WALL_DIST
    return min(x, game.FIELD - x) > dx and min(y, game.FIELD - y) > dy


def parked(samples: list[Sample], alliance: str, t: float) -> bool | None:
    """At least partly in its loading zone when it comes to rest after t."""
    rest = [s for s in samples if t <= s[0] <= t + game.REST_S]
    p = rest[-1][1:] if rest else at(samples, t, 3.0)
    if p is None:
        return None
    x0, y0, x1, y1 = game.LOADING_ZONE[alliance]
    mx, my = game.PARK_MARGIN
    return x0 - mx <= p[0] <= x1 + mx and y0 - my <= p[1] <= y1 + my


def auto_path(samples: list[Sample], alliance: str) -> list[Sample]:
    """Auto samples; blue rotated 180° onto the red side so routines overlay on the Team screen."""
    path = [s for s in samples if s[0] <= game.AUTO_END]
    if alliance == "blue":
        path = [(t, round(game.FIELD - x, 1), round(game.FIELD - y, 1)) for t, x, y in path]
    return path

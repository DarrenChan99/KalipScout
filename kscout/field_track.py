"""Follow the field through a video from a moving camera, and read each hive's state over time.

One solved reference frame (any match in the same venue) is matched to a few frames of the video, snapped onto the
hives, and the best one becomes the anchor. From there it is carried to key frames along the match, and every other
frame is matched by its background to the key frame it shares most with."""
import cv2
import numpy as np

from . import camera as C
from . import detect

WORK_W = 960          # px: feature matching runs at this width
MIN_INLIERS = 25
GOOD_FIT, MIN_FIT = 0.65, 0.55  # agreement(): stop searching / ask a person. Right answers scored 0.60+, a wrong one 0.51
STEP_S = 0.5
KEYS, KEY_SLACK = 5, 0.1  # frames along the match to go by, and how much worse the field may fit there
MOVED = 2.0               # a key frame must share this many times more than the first one: the camera has moved
END_S = 168.0         # a hive still swinging at the buzzer counts once it settles; one took 5 s
FIRST_S = 2.0         # no hive can fill and tip sooner, so an earlier reading is noise
HOLD_S = 1.0          # a hive state shorter than this is a wobble or something passing in front
SURE = 1.0            # px at 1920 wide: how much better one state must fit to count as a reading


class Matcher:
    def __init__(self, img: np.ndarray):
        self.sift = cv2.SIFT_create(1500)
        self.k, self.d, self.s = self.feats(img)

    def feats(self, img):
        s = WORK_W / img.shape[1]
        g = cv2.cvtColor(cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
        k, d = self.sift.detectAndCompute(g, None)
        return np.float32([p.pt for p in k]).reshape(-1, 2) / s, d, s

    def to(self, img: np.ndarray, feats=None):
        """Homography from this image to `img`, and how many background points agree."""
        k, d, s = feats or self.feats(img)
        if d is None or len(k) < 8:
            return None, 0
        m = [a for a, b in cv2.FlannBasedMatcher({"algorithm": 1, "trees": 4}, {"checks": 48}).knnMatch(self.d, d, k=2)
             if a.distance < 0.75 * b.distance]
        if len(m) < 8:
            return None, 0
        H, ok = cv2.findHomography(self.k[[a.queryIdx for a in m]], k[[a.trainIdx for a in m]], cv2.RANSAC, 3 / s)
        return H, int(ok.sum()) if H is not None else 0


def state_margin(P: np.ndarray, dist: dict, side: str, w: int) -> float:
    """How much better 'audience cell up' fits than 'far cell up', in px at 1920 wide. Positive = audience up."""
    cap = C.SNAP_MAX * w / 1920
    cost = {}
    for up in ("aud", "far"):
        X = np.concatenate([C._outline(C.cell(side, e, up, f)) for e in ("aud", "far") for f in ("out", "in")])
        cost[up] = np.minimum(C._sample(dist[side], C.project(P, X), cap), cap / 2).mean()
    return float(cost["far"] - cost["aud"]) * 1920 / w


def tips(t, margin, start_up: str) -> list[float]:
    """Times the hive settles into its other state. margin > 0 means the audience cell is up."""
    up, out, since, cand = start_up, [], None, None
    for ti, m in zip(t, margin):
        if not np.isfinite(m) or abs(m) < SURE or ti < FIRST_S:
            continue  # hidden, mid-swing or not started: no evidence either way
        now = "aud" if m > 0 else "far"
        if now == up:
            since = None
        elif since is None:
            since = ti
        elif ti - since >= HOLD_S:
            out.append(float(since))
            up, since = now, None
    return out


def find_anchor(get, n: int, ref_img=None, ref_P=None, early=()):
    """(frame index, P, agreement) of the frame where the field fits best. A solved frame from the same venue is
    tried first because it's quick and precise; otherwise the field is searched for from nothing.
    early: frames from before any hive can have tipped. Their state is known, so they can't settle on a camera that
    explains the wrong state, which has happened with a better score (0.76) than the right one (0.60)."""
    if ref_img is None:
        found = [(k, r[0], r[4]) for k in early if (r := C.locate(get(k), states=C.AT_START))]
        if found and (top := max(found, key=lambda f: f[2]))[2] >= MIN_FIT:
            return top
    best = None
    ref = Matcher(ref_img) if ref_img is not None else None
    for from_ref, tries in ((True, 14), (False, 8)):
        if from_ref and ref is None:
            continue
        for k in np.linspace(0, n - 1, tries).astype(int):
            im = get(k)
            if from_ref:
                H, inl = ref.to(im)
                r = C.refine(H @ ref_P, im) if inl >= MIN_INLIERS else None
            else:
                r = C.locate(im)
            if r:
                a = C.agreement(*r[:3], C.color_dist(im))
                if best is None or a > best[2]:
                    best = (k, r[0], a)
        if best and best[2] >= GOOD_FIT:
            break
    return best if best and best[2] >= MIN_FIT else None


def track(video: str, start: float, ref_img=None, ref_P=None, end: float = END_S, hw=None) -> dict:
    """start = match start in video seconds (may be negative). Returns times, camera per time, hive margins."""
    w, h, fps = detect.probe(video)
    every = max(1, round(fps * STEP_S))
    f0, fps, it = detect.frames(video, start, end, hw, every)
    frames = [((f0 + i * every) / fps - start, cv2.imencode(".jpg", im, [cv2.IMWRITE_JPEG_QUALITY, 92])[1])
              for i, im in enumerate(it)]
    get = lambda k: cv2.imdecode(frames[k][1], cv2.IMREAD_COLOR)
    if not frames:
        return {"ok": False, "why": "no frames"}

    best = find_anchor(get, len(frames), ref_img, ref_P, [k for k, (tk, _) in enumerate(frames) if tk < FIRST_S])
    if best is None:
        return {"ok": False, "why": "field not found"}
    k0, P0, fit = best
    keys = [(Matcher(get(k0)), P0)]
    # A handheld camera drifts until little of the first picture is left. Carry the field to a few frames along the
    # match, snap it on there, and let a frame go by one of those
    # when it has far more in common with it. A camera that never moved keeps the first, which knew the hives' state.
    for k in np.linspace(0, len(frames) - 1, KEYS + 2)[1:-1].astype(int):
        im = get(k)
        H, c = keys[0][0].to(im)
        got = C.refine(H @ P0, im) if c >= MIN_INLIERS else None
        if got and C.agreement(*got[:3], C.color_dist(im)) >= max(MIN_FIT, fit - KEY_SLACK):
            keys.append((Matcher(im), got[0]))
    t, P, inl, red, blue = [], [], [], [], []
    for k, (tk, _) in enumerate(frames):
        im = get(k)
        f = keys[0][0].feats(im)
        (H, c), Pk = keys[0][0].to(im, f), P0
        (H2, c2), P2 = max(((m.to(im, f), Pk) for m, Pk in keys[1:]), key=lambda x: x[0][1], default=((None, 0), None))
        if c2 > MOVED * c:
            H, c, Pk = H2, c2, P2
        t.append(tk)
        inl.append(c)
        good = c >= MIN_INLIERS
        M = H @ Pk if good else np.full((3, 4), np.nan)
        P.append(M)
        d = C.color_dist(im) if good else None
        red.append(state_margin(M, d, "red", w) if good else np.nan)
        blue.append(state_margin(M, d, "blue", w) if good else np.nan)
    return {"ok": True, "t": t, "P": np.array(P), "inliers": inl, "red": red, "blue": blue, "fit": fit,
            "anchor_t": frames[k0][0], "size": (w, h)}

"""Follow the field through a video from a moving camera, and read each hive's state over time.

One solved reference frame (any match in the same venue) is matched to a few frames of the video, snapped onto the
hives, and the best one becomes the anchor. Every other frame is matched to the anchor by its background."""
import cv2
import numpy as np

from . import camera as C

WORK_W = 960          # px: feature matching runs at this width
MIN_INLIERS = 25
GOOD_FIT, MIN_FIT = 0.5, 0.45  # agreement(): stop searching / give up. Right answers score 0.5+, wrong ones 0.40-
STEP_S = 0.5
HOLD_S = 1.0          # a hive state shorter than this is a wobble or something passing in front
SURE = 1.0            # px at 1920 wide: how much better one state must fit to count as a reading


class Matcher:
    def __init__(self, img: np.ndarray):
        self.sift = cv2.SIFT_create(3000)
        self.k, self.d, self.s = self._feats(img)

    def _feats(self, img):
        s = WORK_W / img.shape[1]
        g = cv2.cvtColor(cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
        k, d = self.sift.detectAndCompute(g, None)
        return np.float32([p.pt for p in k]).reshape(-1, 2) / s, d, s

    def to(self, img: np.ndarray):
        """Homography from this image to `img`, and how many background points agree."""
        k, d, s = self._feats(img)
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
        if not np.isfinite(m) or abs(m) < SURE:
            continue  # hidden or mid-swing: no evidence either way
        now = "aud" if m > 0 else "far"
        if now == up:
            since = None
        elif since is None:
            since = ti
        elif ti - since >= HOLD_S:
            out.append(float(since))
            up, since = now, None
    return out


def find_anchor(get, n: int, ref_img=None, ref_P=None):
    """(frame index, P, agreement) of the frame where the field fits best. A solved frame from the same venue is
    tried first because it's quick and precise; otherwise the field is searched for from nothing."""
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


def track(video: str, start: float, ref_img=None, ref_P=None, end: float = 163.0) -> dict:
    """start = match start in video seconds (may be negative). Returns times, camera per time, hive margins."""
    cap = cv2.VideoCapture(video)
    fps, n = cap.get(cv2.CAP_PROP_FPS) or 30, int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    want = {round((start + t) * fps): t for t in np.arange(0, end, STEP_S) if 0 <= round((start + t) * fps) < n}
    frames, i, last = [], 0, max(want, default=-1)
    while i <= last:
        if not cap.grab():
            break
        if i in want:
            ok, im = cap.retrieve()
            if ok:
                frames.append((want[i], cv2.imencode(".jpg", im, [cv2.IMWRITE_JPEG_QUALITY, 92])[1]))
        i += 1
    get = lambda k: cv2.imdecode(frames[k][1], cv2.IMREAD_COLOR)
    if not frames:
        return {"ok": False, "why": "no frames"}

    best = find_anchor(get, len(frames), ref_img, ref_P)
    if best is None:
        return {"ok": False, "why": "field not found"}
    k0, P0, fit = best
    im0 = get(k0)
    anchor, w = Matcher(im0), im0.shape[1]
    t, P, inl, red, blue = [], [], [], [], []
    for k, (tk, _) in enumerate(frames):
        im = get(k)
        H, c = anchor.to(im)
        t.append(tk)
        inl.append(c)
        good = c >= MIN_INLIERS
        M = H @ P0 if good else np.full((3, 4), np.nan)
        P.append(M)
        d = C.color_dist(im) if good else None
        red.append(state_margin(M, d, "red", w) if good else np.nan)
        blue.append(state_margin(M, d, "blue", w) if good else np.nan)
    return {"ok": True, "t": t, "P": np.array(P), "inliers": inl, "red": red, "blue": blue, "fit": fit,
            "anchor_t": frames[k0][0]}

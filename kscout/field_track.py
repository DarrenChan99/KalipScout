"""Follow the field through a video from a moving camera, and read each hive's state over time.

One solved reference frame (any match in the same venue) is matched to a few frames of the video, snapped onto the
hives, and the best one becomes the anchor. From there it is carried to key frames along the match, and every other
frame is matched by its background to the key frame it shares most with."""
import cv2
import numpy as np

from . import camera as C
from . import cuts, detect

WORK_W = 960          # px: feature matching runs at this width
MIN_INLIERS = 25
MIN_FIT = 0.55        # Fit: below this, ask a person to tap the corners
LOOKS, TIE = 13, 0.1  # pictures along the match to judge a camera by, and how much the flowers count
SNAP = 3              # cameras per picture worth snapping onto all of those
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

    def to(self, img: np.ndarray | None, feats=None):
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


class Fit:
    """Judges a camera by how well its hives fit all along the match, not in the one picture it came from. A wrong camera
    can explain the hives in the state they are in, but not after they tip."""

    def __init__(self, get, n: int):
        self.pics = []
        for k in np.linspace(0, n - 1, LOOKS + 1)[:-1].astype(int):  # the last one is after the buzzer
            im = get(k)
            m = Matcher(im)
            self.pics.append(((m.k, m.d, m.s), C.color_dist(im)))

    def views(self, m: Matcher) -> list:
        """The pictures that share enough background with this one: (homography there, color distances)."""
        got = [(m.to(None, f), dist) for f, dist in self.pics]
        return [(H, dist) for (H, c), dist in got if c >= MIN_INLIERS]

    def __call__(self, P: np.ndarray, views: list) -> tuple[float, float]:
        """(hives 0-1, the same with the flowers as a tie-break: they alone show how the floor lies). Flowers count for
        little because a wide lens bends them away and dark pictures lose their green."""
        if not views:
            return 0.0, 0.0
        margins = [[C.state_margin(H @ P, dist, s) for s in ("red", "blue")] for H, dist in views]
        if np.median(np.abs(margins), axis=0).min() < SURE:
            return 0.0, 0.0  # a hive that looks the same either way up is no hive, but say a scoreboard
        hives, flowers = np.mean([C.agreements(H @ P, *("aud" if m > 0 else "far" for m in up), dist)
                                  for (H, dist), up in zip(views, margins)], axis=0)
        return float(hives), float(hives + TIE * flowers)

    def best(self, cameras: list, views: list):
        """(score, P, hives) of the best of these cameras, each also tried after snapping it onto all views at once."""
        if not views:
            return 0.0, None, 0.0
        h, w = views[0][1]["red"].shape
        scored = lambda some: [(score, P, hives) for P in some for hives, score in [self(P, views)]]
        rough = sorted(scored(cameras), key=lambda x: -x[0])[:SNAP]
        snapped = scored(Q for _, P, _ in rough if (Q := C.refine_over(P, views, (w, h))) is not None)
        return max(rough + snapped, key=lambda x: x[0])


def find_anchor(get, n: int, fit: Fit, ref_img=None, ref_P=None, early=()):
    """(frame index, its Matcher, P, fit) of the camera that fits best along the match. A solved frame from the same
    venue is tried first because it's quick and precise; otherwise the field is searched for from nothing.
    early: frames from before any hive can have tipped. Their state is known, which leaves fewer wrong answers."""
    ref = Matcher(ref_img) if ref_img is not None else None

    def from_ref(im):
        H, inl = ref.to(im)
        r = C.refine(H @ ref_P, im) if inl >= MIN_INLIERS else None
        return [r] if r else []

    spread = lambda tries: np.linspace(0, n - 1, tries).astype(int)
    best = given = None
    for frames, search in ((spread(14), from_ref) if ref else ((), None), (early, lambda im: C.locate(im, states=C.AT_START)), (spread(8), C.locate)):
        for k in frames:
            im = get(k)
            found = search(im)
            if not found:
                continue
            m = Matcher(im)
            views = fit.views(m)
            score, P, hives = fit.best([r[0] for r in found], views)
            if hives >= MIN_FIT and (best is None or score > best[0]):
                best = score, (k, m, P, hives)
            elif search is from_ref and score > (given[0] if given else 0):
                given = score, (k, m, P, hives)
        if best:
            return best[1]
    return given and given[1]  # below the limit, but a person showed where the field is


def track(video: str, start: float, ref_img=None, ref_P=None, end: float = END_S, hw=None) -> dict:
    """start = match start in video seconds (may be negative). Returns times, camera per time, hive margins."""
    w, h, fps = detect.probe(video)
    every = max(1, round(fps * STEP_S))
    f0, fps, it = detect.frames(video, start, end, hw, every)
    frames = [((f0 + i * every) / fps - start, cv2.imencode(".jpg", im, [cv2.IMWRITE_JPEG_QUALITY, 92])[1])
              for i, im in enumerate(it)]
    if not frames:
        return {"ok": False, "why": "no frames"}
    return cuts.follow(frames, (w, h), lambda some: follow(some, (w, h), ref_img, ref_P))


def follow(frames: list, size: tuple[int, int], ref_img=None, ref_P=None) -> dict:
    """The track of the field through these (match time, jpeg) pictures, all from one camera."""
    get = lambda k: cv2.imdecode(frames[k][1], cv2.IMREAD_COLOR)
    judge = Fit(get, len(frames))
    best = find_anchor(get, len(frames), judge, ref_img, ref_P, [k for k, (tk, _) in enumerate(frames) if tk < FIRST_S])
    if best is None:
        return {"ok": False, "why": "field not found"}
    k0, first, P0, fit = best
    keys = [(first, P0)]
    # A handheld camera drifts until little of the first picture is left. Carry the field to a few frames along the
    # match, and let a frame go by one of those when it has far more in common with it. It is snapped on again there,
    # to mend what the way lost, but onto all the match: onto one picture it once slid to where blue read upside down.
    for k in np.linspace(0, len(frames) - 1, KEYS + 2)[1:-1].astype(int):
        im = get(k)
        H, c = first.to(im)
        if c < MIN_INLIERS:
            continue
        m = Matcher(im)
        _, Pk, hives = judge.best([H @ P0], judge.views(m))
        if hives >= max(min(MIN_FIT, fit), fit - KEY_SLACK):
            keys.append((m, Pk))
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
        red.append(C.state_margin(M, d, "red") if good else np.nan)
        blue.append(C.state_margin(M, d, "blue") if good else np.nan)
    return {"ok": True, "t": t, "P": np.array(P), "inliers": inl, "red": red, "blue": blue, "fit": fit,
            "anchor_t": frames[k0][0], "size": size}

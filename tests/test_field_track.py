import cv2
import numpy as np

from kscout import camera
from kscout.field_track import MIN_FIT, Fit, find_anchor, tips
from tests.test_camera import _cam


def test_tips_ignore_wobbles_and_hidden_frames():
    t = np.arange(0, 20, 0.5)
    m = np.where(t < 5, 8.0, -8.0)      # one real tip at 5 s
    m[(t >= 10) & (t < 11)] = 8.0       # half-second misreads: not held long enough
    m[(t >= 13) & (t < 15)] = np.nan    # hidden
    assert tips(t, m, "aud") == [5.0]
    m[t >= 16] = 8.0                    # tips back
    assert tips(t, m, "aud") == [5.0, 16.0]


def test_the_anchor_is_the_camera_that_fits_all_match_long_not_the_one_the_search_liked_best(monkeypatch):
    P = _cam(eye=(66, -140, 60), at=(72, 72, 42))
    room = cv2.GaussianBlur(np.random.default_rng(0).integers(60, 160, (1080, 1920), np.uint8), (0, 0), 4)
    room = cv2.cvtColor(cv2.normalize(room, None, 40, 200, cv2.NORM_MINMAX), cv2.COLOR_GRAY2BGR)  # no green anywhere
    pics = []
    for up in (("aud", "far"), ("far", "far"), ("far", "aud"), ("aud", "aud")) * 4:
        pics.append(room.copy())
        for side, u, col in zip(("red", "blue"), up, ((40, 40, 220), (220, 60, 40))):
            for end in ("aud", "far"):
                for face in ("out", "in"):
                    cv2.polylines(pics[-1], [camera.project(P, camera.cell(side, end, u, face)).round().astype(np.int32)], True, col, 5)
    get = lambda k: pics[k]
    wrong = camera.refine(P, pics[0], states=[("far", "aud")])[0]  # both hives read the wrong way round
    monkeypatch.setattr(camera, "locate", lambda im, **_: [(wrong, "far", "aud", 1.0, 0.63), (P, "aud", "far", 1.0, 0.56)])
    _, _, got, fit = find_anchor(get, len(pics), Fit(get, len(pics)), early=[0])
    assert np.allclose(got, P)
    assert fit > MIN_FIT  # although no flower is to be seen

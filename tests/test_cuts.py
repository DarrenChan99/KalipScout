"""Broadcasts that switch cameras: cuts are found, and never turned into tips."""
import cv2
import numpy as np

from kscout import cuts, field_track, stream


def _cameras(pictures):
    """Each picture is the set of views to be seen in it: "A", "AB" while A fades into B, "" when something hides it all."""
    v = [set(p) for p in pictures]
    cam = cuts.cameras(len(v), lambda i, j: bool(v[i] & v[j]))
    return cam.tolist(), len(cuts.changes(cam))


def test_hard_cuts_and_fades_split_the_match_and_a_camera_that_comes_back_is_known():
    assert _cameras(["A"] * 6 + ["B"] * 5 + ["A"] * 4) == ([0] * 6 + [1] * 5 + [0] * 4, 2)
    assert _cameras(["A"] * 6 + ["AB"] * 2 + ["B"] * 5) == ([0] * 6 + [-1] * 2 + [1] * 5, 1)
    assert _cameras(["A"] * 6 + ["B"] * 3 + ["A"] * 5)[1] == 2  # a short insert


def test_a_hidden_picture_or_a_turning_camera_is_no_cut():
    assert _cameras(["A"] * 6 + [""] + ["A"] * 5)[1] == 0
    assert _cameras(["A"] * 6 + ["", "", ""] + ["A"] * 5)[1] == 0
    assert _cameras([[k, k + 1, k + 2, k + 3] for k in range(20)])[1] == 0


def test_the_scoreboard_does_not_make_two_cameras_look_like_one():
    rng, sift = np.random.default_rng(0), cv2.SIFT_create(800)
    board = cv2.resize(rng.integers(0, 255, (30, 160, 3), np.uint8), (1280, 120), interpolation=cv2.INTER_NEAREST)
    pics = []
    for _ in range(2):
        im = cv2.resize(rng.integers(0, 255, (72, 128, 3), np.uint8), (1280, 720), interpolation=cv2.INTER_CUBIC)
        im[600:] = board
        pics.append(im)
    look = lambda at: [cuts.features(cuts.blank(im, at), sift) for im in pics]
    assert cuts.shared(*look(None)) >= cuts.SAME > cuts.shared(*look(600))


def _track(red_b, red_a_after=8.0):
    """Camera 0, then 1 from 10 to 15 s, then 0 again. The blue hive never moves."""
    t = np.arange(0, 25, 0.5)
    cam = np.where((t >= 10) & (t < 15), 1, 0)
    P, a, b = np.zeros((len(t), 3, 4)), np.flatnonzero(cam == 0), np.flatnonzero(cam == 1)
    one = lambda idx, red, fit: {"P": P[idx], "inliers": np.full(len(idx), 99), "red": red, "blue": np.full(len(idx), -8.0), "fit": fit, "anchor_t": 0.0}
    red_a = np.where(t[a] < 10, 8.0, red_a_after)
    return cuts.merge(t, cam, {0: (a, one(a, red_a, 0.8)), 1: (b, one(b, np.full(len(b), red_b), 0.6))})


def test_a_camera_that_reads_the_hive_the_wrong_way_up_makes_no_tips():
    ft = _track(red_b=-8.0)
    assert field_track.tips(ft["t"], ft["red"], "aud") == []
    v = cuts.views(ft)
    assert v["cuts"] == 2 and v["not_seen"] == [[10.0, 14.5]]


def test_a_hive_that_stands_the_other_way_after_a_gap_tipped_somewhere_in_it():
    ft = _track(red_b=np.nan, red_a_after=-8.0)
    ft["P"][ft["cam"] == 1] = np.nan
    assert (tips := field_track.tips(ft["t"], ft["red"], "aud")) == [15.0]
    assert cuts.unsure_since(ft, "red", tips[0]) == 9.5


def test_detections_at_a_cut_or_from_an_unusable_camera_are_not_used():
    ft = _track(red_b=np.nan)
    ft["P"][ft["cam"] == 1] = np.nan
    at = np.array([5.0, 9.7, 12.0, 14.7, 15.2])
    assert (cuts.hide(np.ones((5, 7)), at, ft)[:, 2] > 0).tolist() == [True, False, False, False, True]


def test_too_few_tips_is_no_answer_when_part_of_the_match_was_not_seen():
    score = {"autoHiveTips": 1, "dcHiveTips": 2}
    theirs = {"teams": [], "scores": {"red": score, "blue": score}}
    tip = lambda t: {"t": t, "period": "auto" if t < 38 else "teleop"}
    ours = {"tips": {"red": [tip(10)], "blue": [tip(10)] + [tip(t) for t in (50, 70, 90)]}, "robots": [], "views": {"not_seen": [[60, 90]]}}
    got = stream.check(ours, theirs)
    assert {"what": "red tips", "official": 3, "at_least": 1} in got["unsure"]
    assert [d["what"] for d in got["differ"]] == ["blue tips", "blue tips in TELEOP"]  # too many is still a mistake


def _follow(kinds, step=2.0):
    """cuts.follow on made-up pictures: "A" and "B" are two rooms, "-" is a lost signal. Returns it and what it asked for."""
    rng, asked = np.random.default_rng(1), []
    room = {k: cv2.resize(rng.integers(0, 255, (72, 128, 3), np.uint8), (1280, 720), interpolation=cv2.INTER_CUBIC) for k in "AB"}
    room["-"] = np.full((720, 1280, 3), 40, np.uint8)
    frames = [(i * step, cv2.imencode(".jpg", room[k])[1]) for i, k in enumerate(kinds)]

    def one(some):
        asked.append([t for t, _ in some])
        n = len(some)
        return {"ok": True, "P": np.zeros((n, 3, 4)), "inliers": [99] * n, "red": [8.0] * n, "blue": [-8.0] * n, "fit": 1.0, "anchor_t": 0.0}
    return cuts.follow(frames, (1280, 720), one), asked


def test_a_single_camera_is_followed_as_ever_even_with_a_result_screen_after_the_buzzer():
    got, asked = _follow("A" * 80 + "BBBB")  # the screen comes at 160 s
    assert "cam" not in got and len(asked) == 1 and len(asked[0]) == 84


def test_a_lost_signal_is_time_not_seen():
    got, asked = _follow("A" * 10 + "----" + "A" * 10)
    assert len(asked) == 1 and cuts.views(got)["not_seen"] == [[20.0, 26.0]]


def test_a_camera_that_hardly_shows_robots_says_nothing_about_them():
    ft = _track(red_b=8.0)
    whole, a_only = {"t": np.arange(0, 25, 0.1)}, {"t": np.r_[np.arange(0, 10, 0.1), np.arange(15, 25, 0.1)]}
    bad = cuts.poor(ft, [whole, a_only, a_only])
    assert bad == {1}
    assert cuts.saw(ft, 11, 14) and not cuts.saw(ft, 11, 14, bad) and cuts.saw(ft, 14, 16, bad)


def _doubt(red, blue, on_board, last=165.0, not_seen=None):
    tips = {"red": [{"t": t} for t in red], "blue": [{"t": t} for t in blue]}
    board = {s: {"tips": n if n is None else [{"t": 0.0}] * n, "last_t": last} for s, n in zip(("red", "blue"), on_board)}
    return cuts.doubt(board, tips, not_seen and {"not_seen": not_seen})


def test_tips_that_do_not_fit_the_scoreboard_ask_to_check_the_field():
    assert "0 red, 1 blue. On the scoreboard in the video: 2 red, 3 blue." in _doubt([], [2.0], (2, 3))
    assert _doubt([10, 50, 90], [], (2, 0))  # one too many counts as well
    assert _doubt([10, 50], [70], (2, 1)) is None


def test_no_alarm_for_what_the_scoreboard_or_the_camera_could_not_show():
    assert _doubt([10, 157], [], (1, 0), last=158.0) is None  # it tipped just before the scoreboard went away
    assert _doubt([10], [], (3, 0), not_seen=[[40.0, 60.0]]) is None
    assert _doubt([10, 50, 90], [], (2, 0), not_seen=[[40.0, 60.0]])  # time not seen explains no extra tips
    assert "blue" not in _doubt([10], [20], (3, None))  # blue's count was never readable

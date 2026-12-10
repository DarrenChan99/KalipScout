"""Synthetic checks for every piece of pipeline logic that can silently produce wrong numbers."""
import numpy as np

from kscout import calib, events, game, robots, shots, tips

CORNERS = [[200, 900], [1700, 900], [1400, 300], [500, 300]]  # trapezoid like a stands view


def test_homography_maps_corners():
    H = calib.homography(CORNERS)
    got = calib.image_to_field(H, np.array(CORNERS, float))
    want = [[0, 0], [144, 0], [144, 144], [0, 144]]
    assert np.abs(got - want).max() < 0.5
    back = calib.field_to_image(H, np.array([[72.0, 72.0]]))
    assert np.abs(calib.image_to_field(H, back) - [[72, 72]]).max() < 1e-6


def _crop_seq(pattern):
    """pattern of 'A' / 'B' / 'X' (occluder) per 0.1 s -> crops."""
    rng = np.random.default_rng(0)
    A = rng.integers(0, 255, (32, 32)).astype(np.float32)
    B = rng.integers(0, 255, (32, 32)).astype(np.float32)
    X = rng.integers(0, 255, (32, 32)).astype(np.float32)
    lut = {"A": A, "B": B, "X": X}
    return [i * 0.1 for i in range(len(pattern))], [lut[c] + rng.normal(0, 3, A.shape) for c in pattern]


def test_tips_bistable_rejects_occlusion():
    # A 3 s, tip to B 5 s, robot occludes 3 s (stable!), back to B, tip back to A.
    pat = "A" * 30 + "B" * 50 + "X" * 30 + "B" * 20 + "A" * 40
    t, crops = _crop_seq(pat)
    found = tips.detect(t, crops)
    assert [round(x.t, 1) for x in found] == [3.0, 13.0]


def test_tips_up_cell_alternates():
    tl = [tips.Tip(t=10.0, conf=1), tips.Tip(t=50.0, conf=1)]
    assert [tips.up_cell(tl, t) for t in (0, 11, 51)] == [0, 1, 0]


def test_leave_and_park():
    zx0, zy0, zx1, zy1 = game.LOADING_ZONE["red"]
    s_wall = [(t, 9.0, 60.0) for t in np.arange(0, 31, 0.2)]  # never leaves the wall
    s_park = [(t, (zx0 + zx1) / 2, (zy0 + zy1) / 2) for t in np.arange(0, 159, 0.2)]
    s_mid = [(t, 72.0, 72.0) for t in np.arange(0, 159, 0.2)]
    assert events.leave(s_wall) is False
    assert events.leave(s_mid) is True
    assert events.parked(s_park, "red", game.AUTO_END) is True
    assert events.parked(s_park, "blue", game.AUTO_END) is False
    assert events.parked(s_mid, "red", game.MATCH_END) is False


ROBOT_BOX = (400, 600, 520, 720)  # x1 y1 x2 y2 px
CELL = (900, 200, 1000, 260)


def _arc(x0, y0, vx, vy, n, g=1.2, fps=30, t0=5.0, kind="pollen"):
    return [shots.Ball(t0 + i / fps, x0 + vx * i, y0 + vy * i + 0.5 * g * i * i, 6, kind, 0.9, "color")
            for i in range(n)]


def _run(balls, robots=None):
    frames = {}
    for b in balls:
        frames.setdefault(round(b.t, 4), []).append(b)
    rob = {"R1": ROBOT_BOX} if robots is None else robots
    hives = {"red": {"crop": CELL, "cells": [CELL, CELL]}}
    tr = shots.ArcTracker()
    for t in sorted(frames):
        tr.step(t, frames[t], rob)
    return shots.find(tr.finish(), lambda _t: rob, hives)


def _arc_into_cell(n):
    # launched from just above the robot box toward the cell; solve vx so it lands at cell center
    x0, y0, g, k = 530, 590, 1.2, n - 1
    vy = (230 - y0 - 0.5 * g * k * k) / k  # ends at y=230, inside the cell
    return _arc(x0, y0, (950 - x0) / k, vy, n, g)


def test_shot_scored():
    arc = _arc_into_cell(30)
    assert 200 < arc[-1].y < 260 and 900 < arc[-1].x < 1000
    out = _run(arc)
    assert len(out) == 1 and out[0].slot == "R1" and out[0].scored and out[0].hive == "red"


def _arc_past_cell(t0=5.0, kind="pollen"):
    return _arc(530, 590, 14, -29, 54, t0=t0, kind=kind)  # flies through the hive's zone and falls beyond it


def test_shot_missed():
    out = _run(_arc_past_cell())
    assert len(out) == 1 and out[0].slot == "R1" and not out[0].scored


def test_blob_inside_robot_box_is_not_a_shot():
    wiggle = [shots.Ball(5 + i / 30, 450 + (i % 3) * 4, 650, 6, "red_nectar", 0.9, "color") for i in range(40)]
    assert _run(wiggle) == []


def test_shot_that_never_reaches_a_hive_does_not_count():
    assert _run(_arc(530, 590, 14, -18, 34)) == []


def test_bounce_out_is_a_miss():
    up = _arc_into_cell(30)
    out = _run(up + [shots.Ball(up[-1].t + i / 30, up[-1].x + 9 * i, up[-1].y - 4 * i + 0.6 * i * i, 6, "pollen", 0.9, "color")
                     for i in range(1, 25)])
    assert len(out) == 1 and not out[0].scored
    # same, but the tracker drops the ball at the bounce and picks it up as a new one
    late = [shots.Ball(up[-1].t + 0.2 + i / 30, up[-1].x + 12 * i, up[-1].y + 20 + 14 * i, 6, "pollen", 0.9, "color") for i in range(12)]
    out = _run(up + late)
    assert len(out) == 1 and not out[0].scored


def test_straight_mover_through_the_hive_is_not_a_shot():  # rolling ball, arm, shirt: fast, but no gravity
    assert _run(_arc(530, 590, 14, -12, 34, g=0.0)) == []


def test_ball_sitting_in_or_dropping_from_the_hive_is_not_a_shot():
    assert _run([shots.Ball(5 + i / 30, 950 + i % 2, 230, 6, "pollen", 0.9, "yolo") for i in range(40)]) == []
    assert _run(_arc(950, 230, 3, 0, 25)) == []  # a tip pours the balls out


def test_broken_track_still_finds_its_robot():
    whole = _arc_into_cell(30)
    assert shots.box_dist(whole[10].x, whole[10].y, ROBOT_BOX) > shots.ATTR_K * 120
    out = _run(whole[10:])
    assert len(out) == 1 and out[0].slot == "R1" and abs(out[0].t - 5.0) < 0.15
    assert _run(whole[10:], robots={})[0].slot is None


def test_two_simultaneous_shots():
    a = _arc_into_cell(30)
    b = _arc_past_cell(t0=5.5, kind="red_nectar")
    out = _run(a + b)
    assert sorted((s.kind, s.scored) for s in out) == [("pollen", True), ("red_nectar", False)]


def test_bind_tracks_coasting():
    # track 1 = R1, lost at t=5; new id 7 appears near R1's last spot at t=6 -> rebound to R1.
    tracks = {
        1: [(t, (100, 100, 150, 150)) for t in np.arange(0, 5, 0.2)],
        2: [(t, (800, 100, 850, 150)) for t in np.arange(0, 20, 0.2)],
        7: [(t, (110, 100, 160, 150)) for t in np.arange(6, 20, 0.2)],
    }
    slots, flags = robots.bind_tracks(tracks, {1: "R1", 2: "B1"}, hints={})
    assert [t for t, _ in slots["R1"]][-1] > 19 and len(flags) == 1
    assert flags[0]["slot"] == "R1"


def test_color_motion_finds_only_moving_ball():
    import cv2

    from kscout import balls

    det = balls.ColorMotion()
    found = []
    for i in range(6):
        f = np.full((400, 600, 3), 90, np.uint8)
        cv2.circle(f, (100, 100), 6, (0, 220, 240), -1)           # static yellow (e.g. a ball in a garden)
        cv2.circle(f, (200 + 15 * i, 300 - 10 * i), 6, (0, 220, 240), -1)  # flying yellow
        found.append(det(i / 30, f))
    assert all(len(d) == 1 for d in found[1:])
    b = found[-1][0]
    assert b.kind == "pollen" and abs(b.x - 275) < 3 and abs(b.y - 250) < 3


def test_merge_prefers_yolo():
    from kscout import balls

    c = [shots.Ball(0, 100, 100, 5, "red_nectar", 0.5, "color"), shots.Ball(0, 300, 300, 5, "pollen", 0.5, "color")]
    y = [shots.Ball(0, 102, 101, 6, "blue_nectar", 0.9, "yolo")]
    m = balls.merge(c, y)
    assert sorted((b.kind, b.src) for b in m) == [("blue_nectar", "yolo"), ("pollen", "color")]


def test_robot_rows_skip_unseen_robots():
    from kscout import db

    def rob(slot, team, seen):
        return {"slot": slot, "team": team, "alliance": game.slot_alliance(slot), "leave": None, "auto_park": None,
                "teleop_park": None, "launched": {"pollen": 0, "nectar": 0}, "scored": {"pollen": 0, "nectar": 0},
                "auto_launched": 0, "auto_scored": 0, "tracked_pct": 0.9 if seen else 0.0,
                "samples": [[0, 1, 1]] if seen else [], "auto_path": []}
    m = {"event": "e", "match": "Q1", "tips": {"red": [{"t": 5, "period": "auto"}], "blue": []},
         "robots": [rob("R1", "1", True), rob("R2", "2", False)]}
    rows = db.robot_rows(m)
    assert [r[2] for r in rows] == [1] and rows[0][14:16] == (1, 0)

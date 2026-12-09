"""Points, headless auto-assign, and swap: the pieces that let a match process with nobody at the laptop."""
import json

import pytest

from kscout import db, game, process, robots


def test_est_points():
    assert game.est_points({"pollen": 8, "nectar": 0}) == 20.0  # one tip's worth
    assert game.est_points({"pollen": 2, "nectar": 3}) == 20.0
    assert game.est_points({}) == 0


def test_auto_assign_by_hint_then_left_to_right():
    box = lambda x: (x, 100, x + 40, 140)
    boxes = {1: box(900), 2: box(100), 3: box(500), 4: box(1300)}
    # 2 and 3 red, 1 blue, 4 unknown -> fills the last blue slot
    got = robots.auto_assign(boxes, {2: "red", 3: "red", 1: "blue"})
    assert got == {2: "R1", 3: "R2", 1: "B1", 4: "B2"}
    # no hints at all: leftmost two red
    assert robots.auto_assign(boxes, {}) == {2: "R1", 3: "R2", 1: "B1", 4: "B2"}
    # three red hints: the third overflows to a free slot instead of being dropped
    got = robots.auto_assign(boxes, {1: "red", 2: "red", 3: "red", 4: "blue"})
    assert sorted(got.values()) == ["B1", "B2", "R1", "R2"]


def _match(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    d = tmp_path / "out" / "ev"
    d.mkdir(parents=True)
    rob = lambda slot, team: {"slot": slot, "team": team, "alliance": game.slot_alliance(slot), "scored": {}}
    m = {"teams": {"R1": "111", "R2": "222", "B1": "333", "B2": "444"},
         "robots": [rob("R1", "111"), rob("R2", "222"), rob("B1", "333"), rob("B2", "444")],
         "shots": [{"slot": "R1", "team": "111"}, {"slot": None, "team": None}],
         "flags": [{"kind": "auto_assigned"}, {"kind": "rebind"}]}
    (d / "q1.json").write_text(json.dumps(m))
    (d / "q1.assign.json").write_text(json.dumps({"5": "R1", "7": "R2", "_auto": True}))
    return d


def test_swap_same_alliance(tmp_path, monkeypatch):
    d = _match(tmp_path, monkeypatch)
    process.swap("ev", "q1", "R1", "R2")
    m = json.loads((d / "q1.json").read_text())
    assert m["teams"]["R1"] == "222" and m["teams"]["R2"] == "111"
    assert [r["team"] for r in m["robots"]] == ["222", "111", "333", "444"]
    assert m["shots"][0]["team"] == "222" and m["shots"][1]["team"] is None
    assert [f["kind"] for f in m["flags"]] == ["rebind"]
    assert json.loads((d / "q1.assign.json").read_text()) == {"5": "R2", "7": "R1"}


def test_swap_rejects_cross_alliance(tmp_path, monkeypatch):
    _match(tmp_path, monkeypatch)
    with pytest.raises(SystemExit):
        process.swap("ev", "q1", "R1", "B1")


def test_robot_rows_carry_points():
    r = {"slot": "R1", "team": "111", "alliance": "red", "leave": True, "auto_park": False, "teleop_park": True,
         "launched": {"pollen": 10, "nectar": 2}, "scored": {"pollen": 4, "nectar": 1}, "auto_launched": 0,
         "auto_scored": 0, "tracked_pct": 0.9, "auto_path": [], "samples": [[0, 1, 1]]}
    rows = db.robot_rows({"event": "ev", "match": "q1", "tips": {"red": [], "blue": []}, "robots": [r]})
    assert rows[0][-1] == 15.0


def test_empty_slot_takes_long_late_track():
    box = lambda x: (x, 100, x + 40, 140)
    tracks = {1: [(0.0, box(100)), (5.0, box(120))],               # R1 from the start
              2: [(3.0, box(800)), (9.0, box(820))],               # blue robot first seen late, 6 s long
              3: [(4.0, box(400)), (4.2, box(400))]}               # 0.2 s noise: ignored
    out, flags = robots.bind_tracks(tracks, {1: "R1"}, {2: "blue"})
    assert len(out["R1"]) == 2 and len(out["B1"]) == 2 and not out["R2"]
    assert [(f["kind"], f["slot"]) for f in flags] == [("late_fill", "B1")]


def test_hinted_track_prefers_empty_own_alliance_slot_over_lost_other():
    box = lambda x: (x, 100, x + 40, 140)
    tracks = {1: [(0.0, box(100)), (2.0, box(100))],  # R1 lost at 2 s
              2: [(3.0, box(800)), (9.0, box(820))]}  # blue robot from 3 s
    out, flags = robots.bind_tracks(tracks, {1: "R1"}, {2: "blue"})
    assert len(out["B1"]) == 2 and len(out["R1"]) == 2
    assert flags[0]["kind"] == "late_fill"

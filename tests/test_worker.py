"""Web-job pieces that can silently bind the wrong robot, lose a match, or delete the wrong video."""
from kscout import robots, worker


def _track(t0, box, n=10):
    return [(t0 + i * 0.1, box) for i in range(n)]


def test_taps_bind_nearest_box_at_start():
    tracks = {1: _track(0.0, (100, 100, 200, 200)), 2: _track(0.0, (400, 100, 500, 200)),
              3: _track(5.0, (120, 110, 210, 210))}  # starts late: never a tap target
    initial, unmatched = robots.assign_taps(tracks, [{"slot": "R1", "x": 150, "y": 150},
                                                     {"slot": "B1", "x": 445, "y": 260}])  # 60 px below box 2 -> miss
    assert initial == {1: "R1"}
    assert unmatched == ["B1"]


def test_taps_one_track_per_slot():
    tracks = {1: _track(0.0, (100, 100, 200, 200))}
    initial, unmatched = robots.assign_taps(tracks, [{"slot": "R1", "x": 150, "y": 150},
                                                     {"slot": "R2", "x": 160, "y": 150}])
    assert initial == {1: "R1"} and unmatched == ["R2"]


def test_prune_keeps_newest_unpinned_and_all_pinned():
    rows = [{"url": f"u{i}", "pinned": i % 10 == 0, "updated_at": i} for i in range(40)]
    gone = {r["url"] for r in worker.pick_prune(rows, keep=25)}
    unpinned_newest = [r["url"] for r in sorted(rows, key=lambda r: -r["updated_at"]) if not r["pinned"]][:25]
    assert not gone & set(unpinned_newest)
    assert not any(r["pinned"] and r["url"] in gone for r in rows)
    assert len(gone) == 40 - 4 - 25


def test_step_failure_is_isolated_even_on_systemexit():
    def boom():
        raise SystemExit("no robots detected")
    ok, err = worker.attempt(boom)
    assert not ok and "no robots" in err
    assert worker.attempt(lambda: 7) == (True, 7)


def test_untapped_slot_stays_empty():
    box = lambda x: (x, 0, x + 50, 50)
    tracks = {1: [(0.0, box(0)), (10.0, box(0))], 2: [(5.0, box(500)), (15.0, box(500))]}
    out, flags = robots.bind_tracks(tracks, {1: "R1"}, {}, fill={"R1"})
    assert out["R1"] and not any(out[s] for s in ("R2", "B1", "B2")) and not flags
    out, flags = robots.bind_tracks(tracks, {1: "R1"}, {})  # CLI: no fill limit -> late fill
    assert flags and flags[0]["kind"] == "late_fill"

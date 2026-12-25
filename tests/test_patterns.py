from kscout import events, patterns


def test_a_robot_that_shoots_drives_off_and_comes_back():
    """Two volleys from one spot, a drive of 5 ft each way at 2.5 ft/s, one box jump that isn't driving."""
    path = [(t / 5, 40.0, 60.0) for t in range(0, 50)]                                  # still for 10 s
    path += [(10 + t / 5, 40.0 + 6 * t, 60.0) for t in range(0, 10)]                    # 5 ft in 2 s
    path += [(12 + t / 5, 100.0 - 6 * t, 60.0) for t in range(0, 11)]                   # and back
    path += [(14.2 + t / 5, 40.0, 60.0 + (80 if t == 5 else 0)) for t in range(0, 30)]  # still, with a jump
    r = patterns.summary(path, [5.0, 5.4, 6.1, 16.0, 16.5], events.at)
    assert [c["balls"] for c in r["cycles"]] == [3, 2]
    assert r["shot_spots"] == [{"x": 40.0, "y": 60.0, "balls": 5}]
    assert 8 <= r["distance_ft"] <= 11
    assert 2 <= r["top_speed_fps"] <= 3.5
    assert r["stops"][0]["s"] > 9

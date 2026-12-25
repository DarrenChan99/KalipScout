"""Short tracks are joined into robots by looks and by what was in view at the same time."""
import numpy as np

from kscout.tracks import group, name, teams_of


def _track(t0, t1, look, red, x0, x1):
    t = np.arange(t0, t1, 0.1)
    v = np.random.default_rng(int(t0 * 10) + look).normal(0, 0.1, (10, 8))  # ten views of one robot
    v[:, look] += 1
    return {"t": list(t), "xy": list(np.c_[np.linspace(x0, x1, len(t)), np.full(len(t), 50.0)]),
            "looks": v, "tints": np.zeros((10, 2)),
            "tint": np.array([0.1, 0.0] if red else [0.0, 0.1]), "n": 10, "reads": [], "look_t": list(np.linspace(t0, t1, 10))}


def test_a_robot_keeps_its_identity_after_it_was_hidden():
    a, b = _track(0, 10, 0, True, 20, 60), _track(0, 10, 1, False, 120, 60)
    # They meet at x = 60 and come back swapped in place, but not in looks.
    a2, b2 = _track(11, 20, 0, True, 62, 120), _track(11, 20, 1, False, 58, 20)
    robots = name(group([a, b, a2, b2], n=2))
    assert robots["red1"][0] is a and robots["red1"][1] is a2
    assert robots["blue1"][0] is b and robots["blue1"][1] is b2


def test_two_tracks_in_view_together_are_never_one_robot():
    a, twin, other = _track(0, 10, 0, True, 20, 30), _track(2, 9, 0, True, 90, 90), _track(0, 10, 1, False, 120, 120)
    robots = group([a, twin, other], n=2)
    assert not any(any(x is a for x in g) and any(x is twin for x in g) for g in robots)


def test_a_plate_beats_likeness():
    a, b = _track(0, 10, 0, True, 20, 60), _track(0, 10, 1, False, 120, 90)
    a2 = _track(12, 20, 1, True, 62, 100)        # seen from behind, robot a looks like b...
    a["reads"], b["reads"], a2["reads"] = [(1, "6165")] * 5, [(1, "13356")] * 5, [(13, "6165")] * 3 + [(14, "616")]
    robots = name(group([a, b, a2], n=2))
    assert any(x is a2 for x in robots["red1"])  # ...but it wears a's number
    assert teams_of(robots) == {"red1": "6165", "blue1": "13356"}


def test_number_plate_color_beats_the_starting_half():
    robots = [[_track(0, 10, k, True, x, x)] for k, x in enumerate((20, 40, 110, 130))]
    for g in robots:
        g[0]["tint"] = np.array([0.02, 0.02])  # robots built from grey parts
    robots[1][0]["reads"], robots[2][0]["reads"] = [(1, "23543", 0.0, 0.5)] * 20, [(1, "6165", 0.5, 0.0)] * 20
    got = name(robots)
    assert got["red1"] is robots[0] and got["red2"] is robots[2]


def test_teams_with_near_equal_numbers_keep_their_own_robot():
    a, b = _track(0, 10, 0, True, 20, 20), _track(0, 10, 1, True, 40, 40)
    a["reads"], b["reads"] = [(1, "1235")] * 3, [(1, "1234")] * 3
    got = name([[a], [b]], {"red1": "1234", "red2": "1235"})
    assert got["red1"][0] is b and got["red2"][0] is a


def test_robots_that_never_move_do_not_break_the_grouping():
    a, b = _track(0, 10, 0, True, 20, 20), _track(0, 10, 1, False, 120, 120)
    for x in (a, b):
        x["looks"][:] = x["looks"][0]
    assert len(group([a, b], n=2)) == 2

"""A ball first seen in mid-air is credited to the robot its path came from."""
import numpy as np

from kscout.analyze import shooter
from kscout.shots import Ball

FALL = 1500.0
BOXES = {"R1": (100, 700, 260, 860), "R2": (800, 700, 960, 860), "B1": (420, 700, 580, 860)}


def _shot(x0, y0, vx, vy, seen_from, n):
    t = seen_from + np.arange(n) / 30
    return [Ball(float(q), x0 + vx * q, y0 + vy * q + FALL / 2 * q * q, 9, "pollen", 0.5, "yolo") for q in t]


def test_path_is_followed_back_to_the_robot():
    seen = _shot(180, 720, 620, -1150, 0.45, 4)          # leaves R1, first seen far from it and above B1
    assert shooter(seen, lambda t: BOXES, "red", FALL)[0] == "R1"


def test_no_robot_on_the_path_means_unknown():
    seen = _shot(1500, 720, -300, -1150, 0.3, 4)
    assert shooter(seen, lambda t: BOXES, "red", FALL)[0] is None

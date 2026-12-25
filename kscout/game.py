"""BIOBUZZ 2026-27 constants and tunable thresholds. All field units are inches.

Field frame: origin at the audience-left corner (red side), x toward blue (right as seen
from the audience), y away from the audience. Matches the manual's Figure 9-2 with the
audience at the bottom.
"""

FIELD = 144.0
ROBOT = 18.0

# Match timing (s, t=0 = AUTO start). Tips completed before TELEOP count as AUTO (10.5 B).
AUTO_END = 30.0
TELEOP_START = 38.0
MATCH_END = 158.0
CUT_PAD = 3.0  # seconds kept before t=0 and after the end when cutting


def period(t: float) -> str:
    return "auto" if t < TELEOP_START else "teleop"


# Loading zones (x0, y0, x1, y1), read off manual Fig 9-2 (p65): 11 in deep x 23 in wide.
LOADING_ZONE = {
    "red": (0.0, 97.0, 11.0, 120.0),
    "blue": (133.0, 24.0, 144.0, 47.0),
}

# Leave: moved off the wall (10.5.2) -> its center is more than half a robot from every wall. Measured on Berkeley Q07, Q10,
# Q11: against the side walls 5 to 7 in, off them from 11. Along the audience wall, which hides robots, 12 in still touches.
LEAVE_MIN_WALL_DIST = (9.5, 13.0)
# Park: "at least partially in" the zone -> center within reach of it: half a robot (9 in, 12.7 turned) and camera error,
# which is larger along the side wall (y) than away from it. Berkeley Q07+Q11: parked up to 10 and 15 in out, others from 14.
PARK_MARGIN = (11.0, 16.0)
REST_S = 3.0  # a robot may still roll into the zone this long after the buzzer

SLOTS = ("R1", "R2", "B1", "B2")
PRACTICE = "PRACTICE"  # event key for practice videos (web/lib/jobs.ts PRACTICE): no schedule, no team stats


def slot_alliance(slot: str) -> str:
    return "red" if slot.startswith("R") else "blue"


# Detector classes (one YOLO model, index = class id).
CLASSES = ("robot", "pollen", "red_nectar", "blue_nectar")
BALL_COLOR = {"pollen": "yellow", "red_nectar": "red", "blue_nectar": "blue"}

# Estimated points per SCORED ball. 8 pollen tip a hive for 20 pts, so the tip's value is spread over the
# pollen (2.5 each) and tips are NOT added on top. ⚠ nectar = 5 is the team's estimate; check the manual.
# Leave/park points not included yet.
POINTS = {"pollen": 2.5, "nectar": 5.0}


def est_points(scored: dict) -> float:
    return sum(POINTS[k] * scored.get(k, 0) for k in POINTS)

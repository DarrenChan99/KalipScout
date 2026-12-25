import numpy as np

from kscout import plates


def test_plate_color_is_read_around_the_number_not_from_the_whole_robot():
    img = np.zeros((200, 300, 3), np.uint8)
    img[:] = (200, 60, 0)                    # a blue robot...
    img[80:130, 60:240] = (30, 30, 210)      # ...with a red plate
    red, blue = plates.colour(img, [(100, 90), (200, 90), (200, 120), (100, 120)])
    assert red > 0.9 and blue < 0.05


def test_scoreboard_teams_are_the_two_by_two_block_and_nothing_else():
    tag = lambda text, x, y, side, h=28: {"text": text, "x": x, "y": y, "h": h, "side": side}
    board = [tag("16460", 380, 640, "R"), tag("9225", 381, 693, "R"), tag("7732", 899, 640, "B"), tag("21180", 900, 693, "B")]
    robot_plate, logo = tag("16460", 370, 342, "R", 15), tag("882", 1149, 575, "B", 40)
    assert plates.grid([*board, robot_plate, logo]) == {"R1": "16460", "R2": "9225", "B1": "7732", "B2": "21180"}
    assert plates.grid([*board[:3], robot_plate, logo]) == {}

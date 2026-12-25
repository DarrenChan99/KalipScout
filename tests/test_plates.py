import numpy as np

from kscout import plates


def test_plate_color_is_read_around_the_number_not_from_the_whole_robot():
    img = np.zeros((200, 300, 3), np.uint8)
    img[:] = (200, 60, 0)                    # a blue robot...
    img[80:130, 60:240] = (30, 30, 210)      # ...with a red plate
    red, blue = plates.colour(img, [(100, 90), (200, 90), (200, 120), (100, 120)])
    assert red > 0.9 and blue < 0.05

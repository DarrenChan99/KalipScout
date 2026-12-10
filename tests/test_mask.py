"""Field mask (spec 011): off-field robots and floor balls outside the field are dropped; balls in the air are kept."""
import numpy as np

from kscout import calib

W, H_ = 640, 360


def test_full_view():
    # Whole field fills the frame: audience-left at bottom-left (same layout as test_process).
    H = calib.homography([[0, H_], [W, H_], [W, 0], [0, 0]])
    m = calib.FieldMask(H, W, H_)
    assert calib.field_visible(H, W, H_) > 0.99
    assert m.robot_ok((300, 100, 340, 200))       # bottom-center mid-field
    assert m.ball_ok(320, 50)


def test_partial_low_view():
    # Low camera: far wall across the middle of the frame, near corners far below and wide of the picture.
    H = calib.homography([[-400, 900], [1040, 900], [480, 150], [160, 150]])
    m = calib.FieldMask(H, W, H_)
    vis = calib.field_visible(H, W, H_)
    assert 0.1 < vis < 0.9, vis
    assert m.robot_ok((300, 200, 340, 300))       # on the field
    assert not m.robot_ok((0, 60, 40, 120))       # bottom at y=120, above the far wall: off the field (a bench)
    assert m.ball_ok(320, 20)                     # in the air above the field
    assert not m.ball_ok(-5, 100) and not m.ball_ok(W + 5, 100)


def test_ball_below_near_wall():
    # Mid-height camera with the near wall in shot: floor in front of the near wall is not field.
    H = calib.homography([[60, 300], [580, 300], [450, 100], [190, 100]])
    m = calib.FieldMask(H, W, H_)
    assert m.ball_ok(320, 40)                     # flying above the field
    assert not m.ball_ok(320, 355)                # on the floor between the camera and the near wall
    assert not m.ball_ok(10, 250)                 # beside the near-left corner: no field anywhere in that column


def test_grid_side_is_camera_side():
    # Same field clicked in the opposite winding still reports what's visible.
    H = calib.homography([[W, H_], [0, H_], [0, 0], [W, 0]])
    assert calib.field_visible(H, W, H_) > 0.99
    assert np.all(calib.FieldMask(H, W, H_).floor_bottom >= H_ - 1)

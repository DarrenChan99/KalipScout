import cv2
import numpy as np

from kscout import camera


def _cam(f=1500, w=1920, h=1080, eye=(60, -110, 70), at=(72, 80, 25)):
    eye, at = np.array(eye, float), np.array(at, float)
    z = (at - eye) / np.linalg.norm(at - eye)
    x = np.cross(z, [0, 0, 1]); x /= np.linalg.norm(x)
    R = np.stack([x, np.cross(z, x), z])
    return np.array([[f, 0, w / 2], [0, f, h / 2], [0, 0, 1]]) @ np.c_[R, -R @ eye]


def test_solve_recovers_field_positions_from_noisy_points():
    P, lm = _cam(), camera.landmarks()
    use = ["floor_fl", "floor_fr", "foot_al", "foot_ar", "red_aud_0", "red_aud_3", "blue_far_1", "blue_far_3"]
    rng = np.random.default_rng(0)
    px = {n: camera.project(P, lm[n])[0] + rng.normal(0, 1, 2) for n in use}
    got, f, err = camera.solve(px, (1920, 1080), lm)
    spots = np.array([[20, 20], [72, 40], [120, 110]], float)
    seen = camera.project(P, np.c_[spots, np.zeros(3)])
    assert err < 2 and np.abs(camera.floor_xy(got, seen) - spots).max() < 4


def test_openings_match_manual_heights():
    up, down = camera.cell("red", "aud", "aud"), camera.cell("red", "far", "aud")
    assert abs(up[0, 2] - 53.5) < 0.2 and abs(up[3, 2] - 65.6) < 0.2  # TU15 Figure 9-10
    assert down[3, 2] < up[0, 2]


def test_cell_floor_passes_through_the_official_tag():
    # AprilTag 34 (red, audience side, up at the start), from the field map: 13.1 in toward the audience, 49.8 in up
    a, b = camera.cell("red", "aud", "aud")[0], camera.cell("red", "aud", "aud", "in")[0]
    y = 72 - 13.1
    z = b[2] + (a[2] - b[2]) * (y - b[1]) / (a[1] - b[1])
    assert abs(z - 49.8) < 0.3


def test_refine_snaps_a_shifted_pose_back_and_reads_the_hive_state():
    P = _cam()
    img = np.full((1080, 1920, 3), 90, np.uint8)
    for side, col in (("red", (0, 0, 220)), ("blue", (220, 60, 0))):
        for end in ("aud", "far"):
            for face in ("out", "in"):
                q = camera.project(P, camera.cell(side, end, "far", face))
                cv2.polylines(img, [q.round().astype(np.int32)], True, col, 5)
    for x, y in camera.FLOWERS:
        a, b = camera.project(P, [(x, y, 1), (x, y, 20)]).round().astype(int)
        cv2.line(img, tuple(map(int, a)), tuple(map(int, b)), (40, 170, 40), 12)
    off = -2 * np.array([[1.01, 0.01, 9], [0, 1.02, -7], [1e-6, 0, 1]]) @ P  # warped, any scale or sign
    M, red, blue, cost, share = camera.refine(off, img)
    spots = np.array([[20, 20, 0], [72, 40, 0], [120, 110, 0]], float)
    assert (red, blue) == ("far", "far")
    assert np.abs(camera.floor_xy(M, camera.project(P, spots)) - spots[:, :2]).max() < 4

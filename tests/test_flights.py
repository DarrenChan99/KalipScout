from kscout.shots import Ball, flights


def track(f, n=12, dt=1 / 30):
    return [Ball(i * dt, *f(i * dt), 5.0, "pollen", 0.5, "color") for i in range(n)]


def test_thrown_ball_is_a_flight_roller_and_jitter_are_not():
    thrown = track(lambda t: (100 + 400 * t, 500 - 600 * t + 0.5 * 1500 * t * t))  # g = 300 r/s^2
    roller = track(lambda t: (100 + 400 * t, 500.0))                                # no fall
    jitter = track(lambda t: (100 + (t * 30 % 2), 500 + (t * 30 % 3)))             # goes nowhere
    (f,) = flights([roller, thrown, jitter])
    assert all(b in thrown for b in f)
    assert flights([roller, jitter]) == []


def test_color_only_nectar_is_the_hive_frame_not_a_shot():
    hive_edge = [Ball(b.t, b.x, b.y, b.r, "red_nectar", 0.5, "color") for b in
                 track(lambda t: (100 + 400 * t, 500 - 600 * t + 0.5 * 1500 * t * t))]
    assert flights([hive_edge]) == []
    hive_edge[3] = Ball(*vars(hive_edge[3]).values())
    hive_edge[3].src = "yolo"
    assert len(flights([hive_edge])) == 1

"""Balls into hives on a made-up camera: only balls that fly in and stay count."""
import numpy as np

from kscout import camera as C
from kscout.scoring import LOAD_FIRST, Field, arrivals, fills
from kscout.shots import Ball

FPS = 30


def _field():
    P = C.look(0, 12, 260, 1500, (1920, 1080))
    t = np.arange(0, 20, 0.5)
    red = np.where(t < 10, 5.0, -5.0)   # tips once at 10 s
    return Field({"t": t, "P": np.array([P] * len(t)), "red": red, "blue": np.full(len(t), -5.0)})


def _fly(field, t0, stay):
    """A ball thrown at the raised red cell that lands in it, or passes straight through the picture."""
    x, y = field.hull("red", t0).reshape(-1, 2).mean(axis=0)
    r, out = 10.0, {}
    for i in range(24):
        k = min(i, 12) if stay else i
        out[round(t0 * FPS) + i] = Ball(t0 + i / FPS, x - 25.0 * (12 - k), y - 3.0 * (12 - k), r, "pollen", 0.8, "yolo")
    return out


def _merge(*flights):
    out = {}
    for fl in flights:
        for f, b in fl.items():
            out.setdefault(f, []).append(b)
    return out


def test_landing_counts_and_passing_does_not():
    f = _field()
    got = arrivals(_merge(_fly(f, 2.0, True), _fly(f, 5.0, False)), f)
    assert [(round(e["t"]), e["hive"]) for e in got] == [(2, "red")]


def test_each_ball_belongs_to_the_fill_it_landed_in():
    f = _field()
    rows = fills(_merge(_fly(f, 2.0, True), _fly(f, 4.0, True), _fly(f, 14.0, True)), f, end=19)
    assert [(r["tipped"], r["in"]) for r in rows if r["hive"] == "red"] == [(True, 2), (False, 1)]


def test_a_tip_proves_balls_nobody_saw():
    """A hidden fill that ends in a tip still held a hive's load; one that didn't tip proves nothing."""
    rows = fills({0: [Ball(0.0, 5.0, 5.0, 3.0, "pollen", 0.8, "yolo")]}, _field(), end=19)
    assert [(r["tipped"], r["balls"]) for r in rows if r["hive"] == "red"] == [(True, LOAD_FIRST), (False, 0)]

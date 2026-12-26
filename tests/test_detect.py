"""Two models on one pass: whose boxes are kept, and that fingerprints still belong to the right robot."""
import types

import numpy as np
import pytest

from kscout import detect

torch = pytest.importorskip("torch")
ultralytics = pytest.importorskip("ultralytics")
NAMES = {0: "robot", 1: "pollen", 2: "red_nectar", 3: "blue_nectar"}


@pytest.fixture
def seen(tmp_path, monkeypatch):
    """run(models) on 12 made-up frames. Each model reports boxes whose x1 tells frame, model and place in its list."""
    boxes = {"robots.pt": [(1, .9), (0, .9), (2, .5), (0, .2), (0, .8)], "balls.pt": [(0, .9), (3, .7), (1, .6)]}  # class, confidence
    reads = []

    class Net:
        def __init__(self, path):
            self.path, self.names, self.n = path, NAMES, 0

        def predict(self, batch, **_):
            out = []
            for _ in batch:
                cls, conf = np.array(boxes[self.path]).T
                x = 1000 * self.n + 100 * (self.path == "balls.pt") + np.arange(len(cls))
                self.n += 1
                out.append(types.SimpleNamespace(boxes=type("Boxes", (), {"__len__": lambda s: len(s.cls)})()))
                vars(out[-1].boxes).update(cls=torch.tensor(cls), conf=torch.tensor(conf), xyxy=torch.tensor(np.c_[x, x, x + 9, x + 9]))
            return out

    def frames(*_):
        reads.append(1)
        return 30, 30.0, iter([np.zeros((48, 64, 3), np.uint8)] * 12)
    monkeypatch.setattr(ultralytics, "YOLO", Net)
    monkeypatch.setattr(torch.hub, "load", lambda *a, **k: torch.nn.Identity())
    monkeypatch.setattr(detect, "BATCH", 5)
    monkeypatch.setattr(detect, "probe", lambda v: (64, 48, 30.0))
    monkeypatch.setattr(detect, "frames", frames)
    # The fingerprint of a box is its own x1, so it can be traced back.
    monkeypatch.setattr(detect, "fingerprints", lambda net, im, b, dev: (np.repeat(b[:, :1], 384, 1), np.zeros((len(b), 2), np.float32)))

    def run(model):
        detect.run("v.mp4", tmp_path / "out.npz", 2.0, model)
        with np.load(tmp_path / "out.npz") as d:
            return {k: d[k] for k in d.files}, len(reads)
    return run


def test_balls_come_from_the_second_model_and_all_else_from_the_first(seen):
    d, reads = seen(["robots.pt", "balls.pt"])
    det = d["det"]
    assert reads == 1  # the video is decoded once, not once per model
    assert det[det[:, 0] == 37, 3].tolist() == [7001, 7003, 7004, 7101, 7102]  # x1: 7th frame, first model's robots, second model's balls
    assert d["look_row"].size == 6 and (det[d["look_row"], 3] == d["look"][:, 0]).all() and (det[d["look_row"], 1] == 0).all()


def test_one_model_keeps_all_its_boxes(seen):
    d, _ = seen("robots.pt")
    assert d["det"][:5, 1].tolist() == [1, 0, 2, 0, 0] and len(d["det"]) == 60
    assert (d["det"][d["look_row"], 3] == d["look"][:, 0]).all()


def test_models_that_number_their_classes_differently_are_refused(seen, monkeypatch):
    real = ultralytics.YOLO
    monkeypatch.setattr(ultralytics, "YOLO", lambda p: vars(n := real(p)).update(names=NAMES | {1: "red_nectar", 2: "pollen"} if p == "balls.pt" else NAMES) or n)
    with pytest.raises(ValueError):
        seen(["robots.pt", "balls.pt"])

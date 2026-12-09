"""End-to-end: synthetic match video -> process.run -> JSON, with a fake robot detector.

Scene (640x360, 30 fps, image = whole field, audience at the bottom):
- R1 (gray box) starts against the left wall, drives to center by t=10.
- t=20: R1 launches a yellow ball that ends in the red hive's up cell (scored).
- t=25: the red hive crop flips pattern (a tip, in AUTO).
"""
import json

import cv2
import numpy as np
import pytest

from kscout import process

W, H, FPS, DUR = 640, 360, 30, 40
GRAY = (128, 128, 128)
RED_CROP = [450, 20, 550, 80]
RED_CELLS = [[460, 90, 520, 130], [520, 90, 580, 130]]


class _Arr(list):
    def tolist(self):
        return list(self)

    def int(self):
        return self


class _Boxes:
    def __init__(self, boxes):
        self.xyxy = _Arr(boxes)
        self.cls = _Arr([0] * len(boxes))
        self.conf = _Arr([0.9] * len(boxes))
        self.id = _Arr(range(1, len(boxes) + 1)) if boxes else None


class _FakeRobotModel:
    names = {0: "robot"}

    def track(self, frame, **_):
        m = np.all(np.abs(frame.astype(int) - 128) < 15, axis=2).astype(np.uint8)  # mp4v is lossy
        x, y, w, h = cv2.boundingRect(m)
        r = type("R", (), {})()
        r.boxes = _Boxes([(x, y, x + w, y + h)] if w else [])
        return [r]


def _robot_box(t):
    a = min(t / 10, 1)
    cx, by = 40 + a * (320 - 40), 210 + a * (180 - 210)  # bottom-center, field (9,60) -> (72,72)
    return int(cx - 20), int(by - 40), int(cx + 20), int(by)


def _ball(i):
    k = i - 20 * FPS
    if not 0 <= k < 24:
        return None
    g, n = 0.8, 23
    vy, vx = (110 - 130 - 0.5 * g * n * n) / n, (490 - 330) / n
    return int(330 + vx * k), int(130 + vy * k + 0.5 * g * k * k)


def _video(path):
    wr = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), FPS, (W, H))
    rng = np.random.default_rng(1)
    pat_a = (rng.integers(0, 2, (6, 10)) * 200 + 30).astype(np.uint8)
    pat_b = (rng.integers(0, 2, (6, 10)) * 200 + 30).astype(np.uint8)
    for i in range(DUR * FPS):
        t = i / FPS
        f = np.full((H, W, 3), 30, np.uint8)
        x1, y1, x2, y2 = RED_CROP
        pat = pat_a if t < 25 else pat_b
        f[y1:y2, x1:x2] = cv2.resize(pat, (x2 - x1, y2 - y1), interpolation=cv2.INTER_NEAREST)[..., None]
        f[20:80, 560:630] = 90  # blue hive, never tips
        bx = _robot_box(t)
        f[bx[1]:bx[3], bx[0]:bx[2]] = GRAY
        b = _ball(i)
        if b:
            cv2.circle(f, b, 4, (0, 220, 240), -1)
        wr.write(f)
    wr.release()


def test_process_end_to_end(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setattr(process, "_load_model", lambda _p: _FakeRobotModel())
    monkeypatch.setattr(process, "_device", lambda: "cpu")
    (tmp_path / "calib").mkdir()
    (tmp_path / "calib" / "cam.json").write_text(json.dumps({
        "camera": "cam", "width": W, "height": H, "corners": [[0, H], [W, H], [W, 0], [0, 0]],
        "hives": {"red": {"crop": RED_CROP, "cells": RED_CELLS},
                  "blue": {"crop": [560, 20, 630, 80], "cells": [[560, 90, 600, 130], [600, 90, 640, 130]]}}}))
    vid = tmp_path / "q1.mp4"
    _video(vid)
    (tmp_path / "out" / "ev").mkdir(parents=True)
    (tmp_path / "out" / "ev" / "q1.assign.json").write_text(json.dumps({"1": "R1"}))

    out = json.loads(process.run(vid, "cam", ["111", "222", "333", "444"], "ev", "q1", offset=0.0).read_text())

    assert [round(x["t"]) for x in out["tips"]["red"]] == [25] and out["tips"]["red"][0]["period"] == "auto"
    assert out["tips"]["blue"] == []
    assert len(out["shots"]) == 1
    s = out["shots"][0]
    assert (s["team"], s["ball"], s["scored"], s["hive"], s["period"]) == ("111", "pollen", True, "red", "auto")
    assert abs(s["t"] - 20) < 0.2
    r1 = out["robots"][0]
    assert r1["slot"] == "R1" and r1["leave"] is True and r1["auto_park"] is False
    assert r1["launched"] == {"pollen": 1, "nectar": 0} and r1["scored"] == {"pollen": 1, "nectar": 0}
    x, y = r1["samples"][-1][1:]
    assert abs(x - 72) < 3 and abs(y - 72) < 3
    assert out["robots"][1]["leave"] is None  # R2 never seen -> unknown, not False
    assert r1["est_points"] == 2.5
    assert not any(f["kind"] == "auto_assigned" for f in out["flags"])


def test_process_auto_assign_headless(tmp_path, monkeypatch):
    """No assign.json + auto=True: never opens the cv2 window, flags the guess, caches it."""
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setattr(process, "_load_model", lambda _p: _FakeRobotModel())
    monkeypatch.setattr(process, "_device", lambda: "cpu")
    monkeypatch.setattr(process.robots, "assign_ui", lambda *a: pytest.fail("opened the click window"))
    (tmp_path / "calib").mkdir()
    (tmp_path / "calib" / "cam.json").write_text(json.dumps({
        "camera": "cam", "width": W, "height": H, "corners": [[0, H], [W, H], [W, 0], [0, 0]],
        "hives": {"red": {"crop": RED_CROP, "cells": RED_CELLS},
                  "blue": {"crop": [560, 20, 630, 80], "cells": [[560, 90, 600, 130], [600, 90, 640, 130]]}}}))
    vid = tmp_path / "q1.mp4"
    _video(vid)

    out = json.loads(process.run(vid, "cam", ["111", "222", "333", "444"], "ev", "q1", offset=0.0,
                                 auto=True).read_text())
    assert any(f["kind"] == "auto_assigned" for f in out["flags"])
    assert out["robots"][0]["team"] == "111" and out["robots"][0]["est_points"] == 2.5  # gray box, no hint -> R1
    assert json.loads((tmp_path / "out" / "ev" / "q1.assign.json").read_text()) == {"1": "R1", "_auto": True}

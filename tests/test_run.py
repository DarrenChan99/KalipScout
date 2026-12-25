"""The queue must never lose a person's video or answer."""
import json
import subprocess

import numpy as np
import pytest

from kscout import detect, run


@pytest.fixture
def folder(tmp_path):
    (tmp_path / "request.json").write_text(json.dumps({"source": "upload", "created": 1}))
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=red:s=64x48:r=30:d=1", "-f", "mp4", str(tmp_path / "original")], check=True)
    return tmp_path


def status(folder):
    return json.loads((folder / "status.json").read_text())["status"]


def test_a_result_survives_when_the_original_cannot_be_removed(folder, monkeypatch):
    monkeypatch.setattr(run, "match", lambda *a, **k: {"tips": "real"})

    def refuse(self, missing_ok=False):
        raise PermissionError
    monkeypatch.setattr(run.Path, "unlink", refuse)
    run.job(folder)
    assert status(folder) == "done" and json.loads((folder / "result.json").read_text())["tips"] == "real"


def test_a_failed_match_keeps_the_original(folder, monkeypatch):
    def broken(*a, **k):
        raise RuntimeError("the video could not be read")
    monkeypatch.setattr(run, "match", broken)
    run.job(folder)
    assert status(folder) == "failed" and (folder / "original").exists()


def test_a_broken_answer_fails_its_own_job_only(folder):
    (folder / "fix.json").write_text('{"kind": "field"}')
    run.job(folder)
    assert status(folder) == "failed" and not (folder / "fix.json").exists() and (folder / "original").exists()


def test_an_answer_taken_in_is_worked_on_after_a_stop(folder):
    (folder / "status.json").write_text('{"status": "needs-input"}')
    (folder / "fix.json").write_text('{"kind": "start", "video_s": 12.5}')
    assert run.answers(folder) == {"start": 12.5}
    assert folder in run.waiting(folder.parent)  # the worker stopped here


def test_the_field_question_shows_the_moment_it_asks_about(folder, monkeypatch):
    def lost(*a, **k):
        raise run.NeedsFix("field", "where?", 0.2, start=0.4)
    monkeypatch.setattr(run, "match", lost)
    run.job(folder)
    assert status(folder) == "needs-input" and (folder / "frame.jpg").exists()
    assert json.loads((folder / "answers.json").read_text())["start"] == 0.4


def test_an_upright_phone_video_is_read_upright(tmp_path):
    flat, turned = str(tmp_path / "flat.mp4"), str(tmp_path / "turned.mp4")
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=red:s=64x48:r=30:d=1", flat], check=True)
    subprocess.run(["ffmpeg", "-v", "error", "-display_rotation", "90", "-i", flat, "-c", "copy", turned], check=True)
    assert detect.probe(turned)[:2] == (48, 64)
    frame = next(detect.frames(turned, 0, 1)[2])
    assert frame.shape == (64, 48, 3) and np.ptp(frame.reshape(-1, 3), 0).max() < 10


def test_a_video_that_cannot_be_decoded_is_an_error(tmp_path):
    bad = tmp_path / "bad.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=red:s=64x48:r=30:d=1", str(bad)], check=True)
    _, _, frames = detect.frames(str(bad), 0, 1)
    bad.unlink()
    with pytest.raises(RuntimeError):
        list(frames)

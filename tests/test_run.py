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


def test_the_match_list_hears_about_a_doubtful_field_and_the_numbers_are_kept(folder, monkeypatch):
    r = {"tips": "real", "flags": [{"t": 0, "kind": "low_tracking", "msg": "R1"}, {"t": 0, "kind": "check_field", "msg": "Check the field."}]}
    monkeypatch.setattr(run, "match", lambda *a, **k: dict(r))
    run.job(folder)
    told = json.loads((folder / "status.json").read_text())
    assert (told["status"], told["doubt"]) == ("done", "Check the field.") and json.loads((folder / "result.json").read_text())["tips"] == "real"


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


# --- livestreams

VID = "cqFq4RJTydw"


@pytest.fixture
def live(tmp_path, monkeypatch):
    """A livestream job where YouTube, FTCScout and the listening are stood in for."""
    (tmp_path / "request.json").write_text(json.dumps({"source": "youtube", "kind": "stream", "url": f"https://www.youtube.com/watch?v={VID}"}))
    played = [{"id": 1, "tournamentLevel": "Quals", "series": 0}, {"id": 2, "tournamentLevel": "Quals", "series": 0}]
    monkeypatch.setattr(run.stream, "info", lambda url: {"title": "Day 1", "duration": 9000, "webpage_url": url, "formats": []})
    monkeypatch.setattr(run.stream, "events_showing", lambda vid: [])
    monkeypatch.setattr(run.stream, "event", lambda code: {"code": code, "name": "Beehive"} if code == "USUTSAQ" else None)
    monkeypatch.setattr(run.stream, "official", lambda code: played)
    monkeypatch.setattr(run, "yt_dlp", lambda vid, out, *o: out.write_text("sound"))
    monkeypatch.setattr(run.stream, "during", lambda found, official, s: official)
    monkeypatch.setattr(run.stream, "find", lambda audio, sheets, official, s: audio and [  # no scoreboard: only the sound helps
        {"start": np.float32(1442.5), "match": "Q1" if official else None, "id": 1 if official else None, "extra": None if official else "not on the schedule"}])
    return tmp_path


def answer(folder, event):
    (folder / "fix.json").write_text(json.dumps({"kind": "event", "event": event}))
    run.job(folder)
    return json.loads((folder / "result.json").read_text())


def test_an_unlisted_stream_asks_for_its_event_until_the_code_is_right(live):
    run.job(live)
    assert status(live) == "needs-input" and json.loads((live / "result.json").read_text())["fix"]["kind"] == "event"
    assert "NOPE" in answer(live, "NOPE")["fix"]["message"] and status(live) == "needs-input"
    got = answer(live, "USUTSAQ")
    assert status(live) == "done" and got["event"] == {"code": "USUTSAQ", "name": "Beehive"}
    assert got["matches"][0]["start"] == 1442.5 and got["missing"] == ["Q2"] and "fix" not in got
    assert not (live / "work").exists()  # hours of sound are not kept


def test_a_stream_without_a_schedule_still_gives_a_list(live):
    run.job(live)
    got = answer(live, None)
    assert status(live) == "done" and got["event"] is None
    assert [m["extra"] for m in got["matches"]] == [None]  # nothing to be "not on the schedule" of


def test_an_event_code_never_reaches_a_web_address_unchecked(live):
    (live / "fix.json").write_text(json.dumps({"kind": "event", "event": "../teams/1"}))
    run.job(live)
    assert status(live) == "failed"


@pytest.mark.parametrize("section, start, first", [(8840.5, 10.0, 8830.5), (4.0, 4.0, 0.0)])
def test_a_match_from_a_stream_uses_only_its_section_and_the_known_start_and_teams(tmp_path, monkeypatch, section, start, first):
    teams = {"R1": "36546", "B2": "32272"}
    (tmp_path / "request.json").write_text(json.dumps({"source": "youtube", "url": f"https://www.youtube.com/watch?v={VID}", "section": section,
                                                       "teams": teams, "event": "USUTSAQ", "official": 12}))
    asked, used = [], {}

    def fetch(vid, out, *options):
        asked.extend(options)
        out.write_text("clip")

    def match(video, out, start=None, teams=None, **more):
        used.update(start=start, teams=teams)
        return {"video_offset_s": start, "tips": {}}
    monkeypatch.setattr(run, "yt_dlp", fetch)
    monkeypatch.setattr(run, "length", lambda p: 999.0)
    monkeypatch.setattr(run, "match", match)
    monkeypatch.setattr(run.stream, "official", lambda code: [{"id": 11}, {"id": 12}])
    monkeypatch.setattr(run.stream, "check", lambda ours, theirs: {"differ": [theirs["id"]]})
    run.job(tmp_path)
    assert [float(x) for x in asked[asked.index("--download-sections") + 1][1:].split("-")] == [first, section + 168]
    assert used == {"start": start, "teams": teams}
    got = json.loads((tmp_path / "result.json").read_text())
    assert (got["video_offset_s"], got["video_from_s"]) == (section, first)  # the page plays the whole stream
    assert got["check"] == {"differ": [12]} and json.loads((tmp_path / "status.json").read_text())["differ"] == 1


def test_a_result_survives_when_the_official_one_cannot_be_had(tmp_path, monkeypatch):
    (tmp_path / "request.json").write_text(json.dumps({"source": "youtube", "url": f"https://youtu.be/{VID}", "section": 100, "event": "X", "official": 1}))
    (tmp_path / "youtube.mp4").write_text("clip")

    def down(code):
        raise OSError
    monkeypatch.setattr(run, "match", lambda *a, **k: {"tips": "real"})
    monkeypatch.setattr(run.stream, "official", down)
    run.job(tmp_path)
    got = json.loads((tmp_path / "result.json").read_text())
    assert status(tmp_path) == "done" and got["tips"] == "real" and got["check"] is None


def test_a_piece_of_a_stream_is_tried_again_until_it_is_whole(tmp_path, monkeypatch):
    tries = iter(["refused", 60.0, 178.0])
    monkeypatch.setattr(run, "RETRY_S", 0)
    monkeypatch.setattr(run, "length", lambda p: float(p.read_text()))

    def fetch(vid, out, *options):
        got = next(tries)
        if got == "refused":
            raise subprocess.CalledProcessError(8, "yt-dlp")
        out.write_text(str(got))
    monkeypatch.setattr(run, "yt_dlp", fetch)
    run.download(VID, tmp_path / "youtube.mp4", 500.0)
    assert (tmp_path / "youtube.mp4").read_text() == "178.0"
    # Never whole: nothing is left behind that a later try would take for the match. A stream may end early, though.
    tries = iter([60.0] * run.PIECE_TRIES + [100.0])
    with pytest.raises(RuntimeError):
        run.download(VID, tmp_path / "other.mp4", 500.0)
    assert not (tmp_path / "other.mp4").exists()
    run.download(VID, tmp_path / "last.mp4", 500.0, stream_s=590.0)
    assert (tmp_path / "last.mp4").exists()

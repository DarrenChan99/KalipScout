import json

import numpy as np

from kscout import start, stream


def recording(monkeypatch, seconds, begins, stopped=()):
    """Stands in for a sound file: noise with the match sounds laid over it."""
    ref = np.load(start.SOUNDS)
    t, per_s = ref["loud"].astype(np.float32) * float(ref["scale"]), start.RATE / start.HOP
    v = np.random.default_rng(0).random((t.shape[0], round(seconds * per_s)), np.float32) * 0.3
    for s in begins:
        k = round((s - float(ref["start"])) * per_s)
        n = round(25 * per_s) if s in stopped else t.shape[1]
        a, b = max(k, 0), min(k + n, v.shape[1])
        v[:, a:b] += t[:, a - k:b - k]
    monkeypatch.setattr(start, "loudness", lambda _, at=0, sec=None: v[:, round(at * per_s):round((at + sec) * per_s)])


def test_back_to_back_and_overlapping_matches_stay_apart(monkeypatch):
    # 170 s apart = the next match begins as the last one's closing sound fades; 60 s apart = two fields at once.
    # 300 s is the seam between two pieces; 640 was stopped after 20 s and started again.
    begins = [30.0, 200.0, 300.0, 360.0, 640.0, 700.0]
    recording(monkeypatch, 900, begins, stopped=[640.0])
    got = [x for x in start.all_by_sound("x", 900, piece=300) if max(x["conf"], x["begin"]) >= stream.SURE]
    assert len(got) == len(begins)
    assert all(abs(x["start"] - s) < 0.1 for x, s in zip(got, begins))
    assert [s for x, s in zip(got, begins) if x["end"] < stream.STOPPED] == [640.0]


def shown(start_s, until=158):
    """What the preview pictures show of one match: a clock every 10 s."""
    for m in range(3, until, 10):
        left = 150 - m if m < 30 else 38 - m if m < 38 else 158 - m
        yield {"t": start_s + m + 0.5, "clock": left, "teams": [np.zeros((44, 86), np.float32)] * 4}


def test_scoreboard_clock_splits_two_matches():
    got = stream.by_board([*shown(100), *shown(265)])
    assert [round(g["start"]) for g in got] == [100, 265]
    # An empty minute of 2:30 on the clock is not a match.
    assert stream.by_board([{"t": t, "clock": 150, "teams": []} for t in range(0, 60, 10)]) == []


def played(id, at, level="Quals", series=0, teams=(1, 22, 333, 4444)):
    seats = [("Red", "One"), ("Red", "Two"), ("Blue", "One"), ("Blue", "Two")]
    return {"id": id, "tournamentLevel": level, "series": series, "actualStartTime": f"2026-12-05T{at}Z",
            "teams": [{"alliance": a, "station": s, "teamNumber": n, "onField": True} for (a, s), n in zip(seats, teams)]}


def board(teams):
    out = []
    for n in teams:
        box = np.full((44, 86), 255, np.float32)
        p = stream._printed(n)
        box[9:9 + p.shape[0], 2:2 + p.shape[1]] = p * 255
        out.append(box)
    return out


def test_teams_name_the_match_and_time_tells_a_rematch_and_a_restart():
    a, b = (19528, 36567, 24137, 38504), (19528, 30441, 24137, 38504)
    official = [played(1, "10:00:00", teams=a), played(2, "10:06:00", teams=b), played(20001, "11:00:00", "Finals", teams=a)]
    found = [{"start": 100.0, "teams": board(a), "end": 0.0}, {"start": 220.0, "teams": board(a), "end": 0.9},
             {"start": 582.0, "end": 0.9}, {"start": 3821.0, "teams": board(a), "end": 0.9}, {"start": 9000.0, "end": 0.9}]
    got = stream.name(found, official)
    assert [x["match"] for x in got] == ["Q1", "Q1", "Q2", "F1", None]
    assert [x["extra"] for x in got] == ["started again", None, None, None, "not on the schedule"]
    assert [x["named_by"] for x in got] == ["teams", "teams", "time", "teams", None]
    assert [x["stopped"] for x in got] == [True, False, False, False, False]


def test_a_recording_that_lost_time_keeps_its_names_and_its_matches_whole():
    # The clock jumps 37 s ahead in the middle: still one match, starting where its first part says.
    a = list(shown(1000))
    got = stream.by_board(a[:5] + [{**r, "t": r["t"] - 37} for r in a[10:]])
    assert [(round(g["start"]), g["skips"][0][1]) for g in got] == [(1000, 37.0)]
    # No scoreboard at all, 60 s lost after the second match: order and gaps still name them.
    official = [played(i + 1, f"10:{m:02d}:00") for i, m in enumerate((0, 6, 11, 19, 24))]
    starts = [100, 460, 700, 1180, 1480]
    assert [x["match"] for x in stream.name([{"start": float(s)} for s in starts], official)] == ["Q1", "Q2", "Q3", "Q4", "Q5"]


def test_check_reports_differences_and_never_guesses():
    side = {"autoHiveTips": 1, "dcHiveTips": 2, "autoLeave1": 3, "autoLeave2": 0, "autoParkPoints1": 5, "autoParkPoints2": 0,
            "dcParkPoints1": 5, "dcParkPoints2": 0}
    theirs = {**played(1, "10:00:00"), "scores": {"red": side, "blue": side}}

    def robot(team, side, v):
        return {"team": team, "alliance": side, "leave": v, "auto_park": v, "teleop_park": v}
    tip = lambda t: {"t": t, "period": "auto" if t < 38 else "teleop"}
    ours = {"tips": {"red": [tip(20), tip(37.5), tip(90)], "blue": [tip(20), tip(60)]},
            "robots": [robot("1", "red", True), robot("22", "red", None), robot("333", "blue", True)]}
    got = stream.check(ours, theirs)
    differ = {d["what"]: d for d in got["differ"]}
    assert set(differ) == {"red tips in AUTO", "red tips in TELEOP", "blue tips", "blue tips in TELEOP"}
    assert "either period" in differ["red tips in AUTO"]["note"] and "note" not in differ["blue tips"]
    assert len(got["unsure"]) == 6 and "balls per robot" in got["cannot_tell"]  # 22 not measured, 4444 not found


def test_the_event_is_the_one_that_shows_the_stream(monkeypatch):
    listed = [{"code": "AAA", "liveStreamURL": "https://www.youtube.com/live/cqFq4RJTydw", "livestreamsByDay": None},
              {"code": "BBB", "liveStreamURL": None, "livestreamsByDay": ["https://youtu.be/abcdefghijk"]}]
    monkeypatch.setattr(stream, "_get", lambda url: json.dumps(listed))
    assert [e["code"] for e in stream.events_showing("cqFq4RJTydw")] == ["AAA"]
    assert [e["code"] for e in stream.events_showing("abcdefghijk")] == ["BBB"]
    assert stream.events_showing("zzzzzzzzzzz") == []


def test_only_matches_played_during_the_stream_can_be_missing():
    days = [played(1, "10:00:00"), played(2, "10:10:00"), played(3, "18:00:00"), played(4, "18:10:00"), played(5, "18:20:00")]
    found = [{"zero": False}, {"zero": stream._at(days[2]) - 100}, {"zero": stream._at(days[4]) - 1300 + 37}]  # 37 s lost
    assert [m["id"] for m in stream.during(found, days, 1500)] == [3, 4, 5]
    assert stream.during([{"zero": None}], days, 1500) == []

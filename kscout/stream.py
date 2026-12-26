"""One long event livestream -> every match in it, named, and our results checked against the official ones.
    python -m kscout.stream URL --event CODE [--sheets DIR] [--audio FILE]     # JSON: the matches found

YouTube's preview pictures (one per 10 s, 320x180, about 30 MB for a whole day) show the scoreboard: its clock dates the
start to half a second, its team numbers name the match. That alone found 152 of 152 matches in four streams.
--audio also listens for the field's sounds, for streams without a scoreboard. Not yet measured on a whole stream.
Nothing here downloads the video itself; run.download does that for the matches someone wants."""
import argparse
import json
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np

from . import game, overlay
from . import start as sound

SURE = 0.6          # a sound this clear is a match even where no scoreboard shows
CLOSE_S = 3.0       # sound and scoreboard clock mean the same match
FITS = 0.75         # a team number on the scoreboard fits its box this well. Right ones: 0.80 to 0.95
NAMED = 0.06        # and the right match's numbers this much better than any other's
JUMP_S = 120.0      # losing this much recording between two matches is as unlikely as missing a match
STOPPED = 0.35      # the closing sounds score below this when a match was stopped
SPLIT_S = 3.0       # a tip this close to TELEOP may count for either period
FTCSCOUT = "https://api.ftcscout.org/rest/v1/"


# --- getting the pieces

def _get(url, tries=4):
    for k in range(tries):  # one of several hundred small downloads failing must not cost the rest
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=30) as r:
                return r.read()
        except OSError as e:
            if k == tries - 1 or getattr(e, "code", 500) < 500:  # refused, not dropped
                raise
            time.sleep(2 ** k)


def official(event: str, season: int = 2026) -> list[dict]:
    """The played matches of an event, by the time they really started."""
    got = [m for m in json.loads(_get(f"{FTCSCOUT}events/{season}/{event}/matches")) if m["hasBeenPlayed"] and m["actualStartTime"]]
    return sorted(got, key=lambda m: m["actualStartTime"])


def event(code: str, season: int = 2026) -> dict | None:
    """The event with this code, or None if FTCScout has no such event."""
    try:
        return json.loads(_get(f"{FTCSCOUT}events/{season}/{code}"))
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
        raise


def events_showing(video_id: str, season: int = 2026) -> list[dict]:
    """The events that name this YouTube video as their livestream."""
    every = json.loads(_get(f"{FTCSCOUT}events/search/{season}?limit=5000"))
    return [e for e in every if video_id in json.dumps([e.get(k) for k in ("liveStreamURL", "livestreamsByDay", "webcasts")])]


def info(url: str) -> dict:
    import yt_dlp

    with yt_dlp.YoutubeDL({"quiet": True, "no_warnings": True}) as y:
        return y.extract_info(url, download=False)


def fetch_audio(url: str, out: Path) -> Path:
    import yt_dlp

    with yt_dlp.YoutubeDL({"format": "139/249/wa", "outtmpl": str(out), "quiet": True, "noprogress": True}) as y:
        y.download([url])
    return out


def fetch_sheets(meta: dict, folder: Path) -> Path:
    """The preview pictures, nine to a sheet, with sheets.json saying how to read them."""
    f = max((f for f in meta["formats"] if f["format_id"].startswith("sb")), key=lambda f: f["width"])
    folder.mkdir(parents=True, exist_ok=True)

    def one(job):
        p = folder / f"{job[0]:04d}.img"
        if not p.exists():
            p.write_bytes(_get(job[1]["url"]))
    with ThreadPoolExecutor(4) as pool:  # they are small: most of the time goes into waiting
        list(pool.map(one, enumerate(f["fragments"])))
    (folder / "sheets.json").write_text(json.dumps({k: f[k] for k in ("width", "height", "rows", "columns", "fps")}))
    return folder


# --- the scoreboard in the preview pictures

def pictures(folder: Path):
    """(seconds, picture at the size overlay.read expects)."""
    # The fps YouTube gives is pictures / length, which drifts 20 s in a day. They really are a whole number apart.
    s, n = json.loads((folder / "sheets.json").read_text()), 0
    w, h, every = s["width"], s["height"], round(1 / s["fps"])
    for p in sorted(folder.glob("*.img")):
        sheet = cv2.imread(str(p))
        for k in range(s["rows"] * s["columns"]):
            y, x = k // s["columns"] * h, k % s["columns"] * w
            if sheet is not None and y + h <= sheet.shape[0] and x + w <= sheet.shape[1]:
                yield n * every, cv2.resize(sheet[y:y + h, x:x + w], (overlay.W, overlay.H), interpolation=cv2.INTER_CUBIC)
            n += 1


def read_boards(pics) -> list[dict]:
    """t, clock and the four team number boxes of every picture that shows the scoreboard."""
    out = []
    for t, im in pics:
        r = overlay.read(im)
        if r and r["clock"] is not None:
            gray, y = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), r["y0"]
            box = [gray[y + a:y + a + 44, x:x + 86].astype(np.float32) for x in (338, 858) for a in (18, 71)]
            out.append({"t": t, "clock": r["clock"], "teams": box if r["left"] == "red" else box[2:] + box[:2]})
    return out


def _starts(t: float, clock: int) -> list[float]:
    """When the match started if the clock shows this at t. The clock rounds up, so half a second is taken off."""
    if clock in (0, 120, 150):  # it stands still here
        return []
    at = [150.5 - clock] if clock > 120 else [game.MATCH_END + 0.5 - clock]
    return [t - a for a in at + ([game.TELEOP_START + 0.5 - clock] if clock <= 8 else [])]


def by_board(rows: list[dict]) -> list[dict]:
    """Pictures whose clocks agree on one start -> one match: start, seen (how many), teams (its boxes, averaged) and
    skips, where the recording lost time in the middle of the match: [(seconds in the video, seconds lost)]."""
    groups: list[dict] = []
    for r in rows:
        for s in _starts(r["t"], r["clock"]):
            near = [g for g in groups[-3:] if abs(np.median(g["starts"]) - s) < CLOSE_S]
            if near:
                near[-1]["starts"].append(s), near[-1]["boxes"].append(r["teams"])
                near[-1]["last"] = r["t"]
                break
        else:
            if r["clock"] > 8 and _starts(r["t"], r["clock"]):
                groups.append({"starts": [s], "boxes": [r["teams"]], "first": r["t"], "last": r["t"]})
    out: list[dict] = []
    for g in groups:
        g["start"] = float(np.median(g["starts"]))
        if len(g["starts"]) < 2:
            continue
        # The clock ran ahead of the video: seconds are missing. A new match could not have started before the last one.
        lost = out[-1]["start"] - sum(x for _, x in out[-1]["skips"]) - g["start"] if out else 0
        if lost > 0 and g["first"] - out[-1]["start"] < game.MATCH_END:
            out[-1]["skips"].append((g["first"], round(lost, 1)))
            out[-1]["starts"] += g["starts"]
            out[-1]["boxes"] += g["boxes"]
        else:
            out.append({**g, "skips": []})
    return [{"start": g["start"], "seen": len(g["starts"]), "skips": g["skips"],
             "teams": [np.mean(b, 0) for b in zip(*g["boxes"])]} for g in out]


def _printed(number: int) -> np.ndarray:
    """A team number the way the scoreboard prints it, dark on light."""
    pic = np.full((26, 15 * len(str(number)) + 4), 1.0, np.float32)
    for i, d in enumerate(str(number)):
        pic[3:23, 3 + 15 * i:16 + 15 * i] -= cv2.resize(overlay.DIGITS[int(d)], (13, 20), interpolation=cv2.INTER_AREA)
    return cv2.GaussianBlur(pic, (0, 0), 1.5)


def _fits(box: np.ndarray, number: int) -> float:
    return float(cv2.matchTemplate(box, _printed(number), cv2.TM_CCOEFF_NORMED).max())


def sides(m: dict) -> list[int]:
    """[red 1, red 2, blue 1, blue 2]"""
    by = {(t["alliance"], t["station"]): t["teamNumber"] for t in m["teams"]}
    return [by.get((a, s), 0) for a in ("Red", "Blue") for s in ("One", "Two")]


def who(boxes: list[np.ndarray], matches: list[dict]) -> list[dict]:
    """The official matches whose four teams are on the scoreboard: none, one, or more when the same four met again.
    The scoreboard is too small here to read a number out of nothing, but large enough to tell which of the matches
    played it is. Only seats where two matches differ can tell them apart."""
    fit = {(i, n): _fits(boxes[i], n) for m in matches for i, n in enumerate(sides(m))}

    def ahead(a, b):  # how much better a fits than b, per seat that differs
        d = [fit[i, x] - fit[i, y] for i, (x, y) in enumerate(zip(sides(a), sides(b))) if x != y]
        return float(np.mean(d)) if d else 1.0
    best = max(matches, key=lambda m: sum(fit[i, n] for i, n in enumerate(sides(m))), default=None)
    if best is None or any(ahead(best, m) < NAMED for m in matches):
        return []
    # Being the best of the wrong ones is not enough: practice matches and other events have teams of their own.
    if min(fit[i, n] for i, n in enumerate(sides(best))) < FITS:
        return []
    return [m for m in matches if set(sides(m)) == set(sides(best))]


# --- putting it together

def join(sounds: list[dict], boards: list[dict]) -> list[dict]:
    """Matches heard and matches seen -> one list. A faint sound counts only where the scoreboard agrees."""
    out, free = [], list(boards)
    for s in sounds:
        b = min(free, key=lambda b: abs(b["start"] - s["start"]), default=None)
        if b and abs(b["start"] - s["start"]) <= CLOSE_S:
            free = [x for x in free if x is not b]
            out.append({**b, **s, "clock_start": b["start"], "by": "both"})
        elif max(s["conf"], s["begin"]) >= SURE:
            out.append({**s, "by": "sound"})
    return sorted(out + [{**b, "clock_start": b["start"], "by": "board"} for b in free], key=lambda m: m["start"])


def _at(m: dict) -> float:
    return datetime.fromisoformat(m["actualStartTime"].replace("Z", "+00:00")).timestamp()


def line_up(starts: list[float], matches: list[dict], known: dict[int, set]) -> dict[int, dict]:
    """Which found match is which official one, by order and by the time between them: {index: match}.
    A recording that drops out loses time, so the distance to the official clock may jump, but each jump costs.
    known: index -> the only match ids it can be, where the scoreboard told."""
    best: dict = {}  # (i, j) -> (points, the pair before)
    at = [_at(m) for m in matches]
    for i, s in enumerate(starts):
        for j, m in enumerate(matches):
            if i in known and m["id"] not in known[i]:
                continue
            points, before = 0.0, None
            for (a, b), (p, _) in best.items():
                if a < i and b < j:
                    p -= abs((at[j] - s) - (at[b] - starts[a])) / JUMP_S
                    if p > points:
                        points, before = p, (a, b)
            best[i, j] = (points + (3.0 if i in known else 1.0), before)
    k, out = max(best, key=lambda k: best[k][0], default=None), {}
    while k:
        out[k[0]], k = matches[k[1]], best[k][1]
    return out


def label(m: dict) -> str:
    if m["tournamentLevel"] == "Quals":
        return f"Q{m['id']}"
    n = m["id"] % 1000  # above 1 in a bracket match: played again after a tie
    return f"F{n}" if m["tournamentLevel"] == "Finals" else f"M{m['series']}" + (f" ({n})" if n > 1 else "")


def name(found: list[dict], matches: list[dict]) -> list[dict]:
    """Adds to each: match (label), id, teams, named_by, stopped, and extra: why it has no official result."""
    told = {i: {m["id"] for m in who(f["teams"], matches)} for i, f in enumerate(found) if f.get("teams")}
    told = {i: ids for i, ids in told.items() if ids}
    pairs, by_id, out = line_up([f["start"] for f in found], matches, told), {m["id"]: m for m in matches}, []
    first = min(pairs, default=0)
    for i, f in enumerate(found):
        m, extra = pairs.get(i), None
        if m is None and i in told:  # its official result belongs to another start of the same match
            m, extra = by_id[min(told[i])], "started again"
        elif m is None:
            extra = "before the first match: practice?" if i < first else "not on the schedule"
        out.append({k: v for k, v in f.items() if k != "teams"} | {
            "match": m and label(m), "id": m and m["id"], "teams": m and sides(m), "extra": extra,
            "named_by": m and ("teams" if i in told else "time"), "zero": m and not extra and round(_at(m) - f["start"], 1),
            "stopped": f["end"] < STOPPED and not f.get("skips") if "end" in f else None})
    return out


def during(found: list[dict], matches: list[dict], seconds: float) -> list[dict]:
    """The official matches played while the stream ran: it may show one day of several. Found by the real time of the
    recording's first second, which moves on when the recording drops out."""
    zeros = [f["zero"] for f in found if f.get("zero")]
    return [m for m in matches if zeros and zeros[0] <= _at(m) <= zeros[-1] + seconds]


# --- checking our result

def check(ours: dict, theirs: dict) -> dict:
    """Our result for a match (analyze.run) next to the official one. Neither is taken as right: officials miss a tip
    now and then, so a difference is something to look at. Returns agree, differ (what, ours, official, note), unsure
    (we had no answer) and cannot_tell (nothing official to compare with)."""
    out: dict = {"agree": [], "differ": [], "unsure": [],
                 "cannot_tell": ["balls per robot", "who tipped the hive", "when each tip happened", "missed shots"]}

    views = ours.get("views")  # with camera changes, a tip nobody could see is no mistake but also no answer
    def put(what, a, b, note=""):
        if a is None:
            out["unsure"].append({"what": what, "official": b})
        elif views and any(z - y >= 1 for y, z in views["not_seen"]) and type(a) is int and a < b:
            out["unsure"].append({"what": what, "official": b, "at_least": a})
        elif a == b:
            out["agree"].append({"what": what, "value": a})
        else:
            out["differ"].append({"what": what, "ours": a, "official": b, **({"note": note} if note else {})})

    seat = {(t["alliance"].lower(), {"One": 1, "Two": 2}[t["station"]]): t for t in theirs["teams"]}
    for side in ("red", "blue"):
        o, tips = theirs["scores"][side], ours["tips"][side]
        torn = any(t.get("after", t["t"]) < game.TELEOP_START <= t["t"] for t in tips)  # tipped unseen: in either period
        early = sum(t["period"] == "auto" for t in tips)
        put(f"{side} tips", len(tips), o["autoHiveTips"] + o["dcHiveTips"])
        off = early - o["autoHiveTips"]
        edge = sum(abs(t["t"] - game.TELEOP_START) <= SPLIT_S and (t["period"] == "auto") == (off > 0) for t in tips)
        same = len(tips) == o["autoHiveTips"] + o["dcHiveTips"]
        note = "a tip fell right at the start of TELEOP: either period is possible" if same and abs(off) <= edge else ""
        put(f"{side} tips in AUTO", None if torn else early, o["autoHiveTips"], note)
        put(f"{side} tips in TELEOP", None if torn else len(tips) - early, o["dcHiveTips"], note)

        robots = {str(r["team"]): r for r in ours["robots"] if r["alliance"] == side and r.get("team")}
        for n in (1, 2):
            t = seat.get((side, n))
            if not t or not t["onField"]:
                continue
            r = robots.get(str(t["teamNumber"]), {})
            for what, key, field in (("left the wall", "leave", "autoLeave"), ("parked in AUTO", "auto_park", "autoParkPoints"),
                                     ("parked at the end", "teleop_park", "dcParkPoints")):
                put(f"{t['teamNumber']} {what}", r.get(key), o[f"{field}{n}"] > 0)
    return out


def find(audio: Path | None, sheets: Path | None, matches: list[dict], seconds: float) -> list[dict]:
    sounds = sound.all_by_sound(audio, seconds) if audio else []
    return name(join(sounds, by_board(read_boards(pictures(sheets))) if sheets else []), matches)


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("url"), a.add_argument("--event", required=True), a.add_argument("--audio", type=Path), a.add_argument("--sheets", type=Path)
    a = a.parse_args()
    meta = info(a.url)
    work = Path("data/streams") / meta["id"]
    work.mkdir(parents=True, exist_ok=True)
    if a.audio and not a.audio.exists():
        fetch_audio(a.url, a.audio)
    sheets = a.sheets or fetch_sheets(meta, work / "sheets")
    print(json.dumps(find(a.audio, sheets, official(a.event), meta["duration"]), indent=1, default=float))

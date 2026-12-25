"""Read the official FTC scoreboard overlay (BIOBUZZ, "FIRST Canopy" graphic) from a match video.

Gives an answer key for the vision system: clock, tips, nectar still locked, leave/park marks, score and
team numbers per alliance. No OCR package: digits are matched against ten small templates.
How it works and how it was checked: bench/OVERLAY.md.

  python -m kscout.overlay VIDEO [VIDEO ...]     # one JSON object per video
"""
from __future__ import annotations

import base64
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

import cv2
import numpy as np

from .game import MATCH_END, TELEOP_START

FPS = 5
W, H = 1280, 720  # every position below is for the picture scaled to this size
# Digits 0-9, 12x18, one bit per pixel, averaged from the overlay's own clock and team numbers.
DIGITS = np.unpackbits(np.frombuffer(base64.b64decode(
    "HwP8f+ce8O8P4P4P4P4P4P4P8P8OcOf+P8HwAYD8P8P8M8A8A8A8A8A8A8A8A8A8A8A8A8A4H4P8f+8e4O4OAOAeAcA8B4DwHgPAeA//////H4f8f+8O4PAPAOD8D8D+AOAPAH4P8Pf+P8HwAcA8B8B8D8D8HcGcOccccc//////AcAcAcAcf+f+f+cAcAcAfw/8/+IeAOAOAO4O8ef+P8HwB4H4P4PAeAcA/4/8/+8P4P4P4P8Pcef+P8Dw//////AOAOAcAcA8A4B4BwBwDwDgHgHAPAOAH4P8f+cOcOcOcOf+P8P8ee8P8P8P8Pf+P8H4HwP8f+cO8O4P4P8P8Pf/P/HuAOAeA8H4HwHA"
), np.uint8)).reshape(10, 18, 12).astype(np.float32)
MIN_MATCH = 0.62  # correlation a digit needs; right ones score 0.65 to 0.95
MIN_MARGIN = 0.10  # and its lead over the second best digit, usually 0.15 to 0.5


def _glyph(ink: np.ndarray) -> np.ndarray:
    """Ink (0-1, bright on dark) cropped to one character -> 18x12, keeping its proportions."""
    h, w = ink.shape
    pad = max(0, round(h * 2 / 3) - w)
    ink = np.pad(ink, ((0, 0), (pad // 2, pad - pad // 2)))
    return cv2.resize(ink.astype(np.float32), (12, 18), interpolation=cv2.INTER_AREA)


def _unit(a: np.ndarray) -> np.ndarray:
    a = a.reshape(-1) - a.mean()
    return a / (np.linalg.norm(a) + 1e-6)


_T = np.stack([_unit(d) for d in DIGITS])


def characters(gray: np.ndarray, hmin: int, hmax: int) -> list[tuple[int, int, int, int, np.ndarray]]:
    """Digit-sized blobs in a one-background patch, left to right: x, y, w, h, 18x12 picture."""
    g = gray.astype(np.float32)
    bg = np.median(g)
    ink = np.abs(g - bg)
    top = np.percentile(ink, 99)
    if top < 50:
        return []
    ink = np.clip(ink / top, 0, 1)
    _, _, st, _ = cv2.connectedComponentsWithStats((ink > 0.5).astype(np.uint8), connectivity=4)
    return [(x, y, w, h, _glyph(ink[y:y + h, x:x + w])) for x, y, w, h, _ in sorted(map(tuple, st[1:]))
            if hmin <= h <= hmax and 0.2 * h <= w <= 0.95 * h]


def number(gray: np.ndarray, hmin: int, hmax: int) -> str | None:
    """Digits in the patch as text, '' if there are none, None if any digit is doubtful."""
    out = ""
    for *_, pic in characters(gray, hmin, hmax):
        s = _T @ _unit(pic)
        a, b = np.argsort(s)[::-1][:2]
        if s[a] < MIN_MATCH or s[a] - s[b] < MIN_MARGIN:
            return None
        out += str(a)
    return out


def find(im: np.ndarray) -> tuple[int, str] | None:
    """(top row of the coloured panel, colour of the left alliance), or None when the overlay is not showing."""
    def share(x: int, test) -> np.ndarray:  # per row, how much of a thin column passes the colour test
        b, g, r = np.moveaxis(im[:, x:x + 12].astype(int), 2, 0)
        return test(b, g, r).mean(1) > 0.8

    def red(b, g, r): return (r > 150) & (g < 80) & (b < 90)
    def blue(b, g, r): return (b > 120) & (r < 90) & (g < 140)
    clock = share(576, lambda b, g, r: np.minimum(np.minimum(b, g), r) > 190)
    for left, a, z in (("red", red, blue), ("blue", blue, red)):
        rows = np.flatnonzero(share(429, a) & share(841, z) & clock)
        if len(rows) > 70 and 95 <= rows[-1] - rows[0] <= 125:  # full panel is 119 rows
            return int(rows[0]), left
    return None


def _is_check(cell: np.ndarray) -> bool | None:
    """True for a check mark, False for a cross, None for neither. A cross looks the same in a mirror."""
    ink = 255.0 - cell
    ink = np.clip((ink - np.median(ink)) / 200, 0, 1)
    ys, xs = np.where(ink > 0.5)
    if len(xs) < 20:
        return None
    a = ink[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    s = float(_unit(a) @ _unit(a[:, ::-1]))
    return False if s > 0.7 else True if s < 0.4 else None


def _side(gray: np.ndarray, y0: int, x0: int) -> dict:
    """Tips, locked nectar and leave/park marks from one 300 px wide alliance panel."""
    p = gray[y0 + 14:y0 + 118, x0:x0 + 300]
    out: dict = {"tips": None, "nectar": None, "leave": None, "park": None}
    _, _, st, _ = cv2.connectedComponentsWithStats((p > 190).astype(np.uint8), connectivity=4)
    tip = None
    for x, y, w, h, area in st[1:]:
        if abs(y + h / 2 - 53) > 6:  # tip count and marks sit on the middle line, flower counts do not
            continue
        if 28 <= h <= 40 and 36 <= w <= 60 and area > 0.6 * w * h:
            tip = (x, w)
            out["tips"] = number(p[y + 3:y + h - 3, x + 3:x + w - 3], 14, 24) or None
        elif 60 <= h <= 72 and 58 <= w <= 90:
            c = p[y + 2:y + h - 2, x + 2:x + w - 2]
            hh, ww = c.shape[0] // 2, c.shape[1] // 2
            m = [_is_check(q) for q in (c[:hh, :ww], c[:hh, ww:], c[hh:, :ww], c[hh:, ww:])]
            if None not in m:
                out["leave"], out["park"] = m[:2], m[2:]
    if tip:  # the lock (nectar) sits between the tip box and the team numbers, its number below the ball
        a, b = (tip[0] + tip[1], 300) if x0 < W / 2 else (0, tip[0])
        got = characters(p[58:104, a:b], 13, 24) if b - a > 20 else []
        if len(got) == 1:
            s = _T @ _unit(got[0][4])
            if s.max() > MIN_MATCH:
                out["nectar"] = int(s.argmax())
    out["tips"] = int(out["tips"]) if out["tips"] else None
    return out


def read(im: np.ndarray) -> dict | None:
    """Everything the overlay shows in one 1280 px wide picture, or None if it is not there."""
    at = find(im)
    if not at:
        return None
    y0, left = at
    gray = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
    clock = number(gray[y0 + 36:y0 + 94, 575:705], 30, 50)
    out: dict = {"clock": int(clock[0]) * 60 + int(clock[1:]) if clock and len(clock) == 3 and clock[1] < "6" else None,
                 "left": left, "y0": y0}
    for i, name in enumerate((left, "blue" if left == "red" else "red")):
        s = number(gray[y0 + 56:y0 + 118, (428, 712)[i]:(568, 852)[i]], 30, 50)
        x0 = (340, 858)[i]
        teams = [number(gray[y0 + a:y0 + a + 44, x0:x0 + 82], 14, 24) for a in (18, 71)]
        out[name] = {"score": int(s) if s else None, "teams": teams, **_side(gray, y0, (0, 980)[i])}
    return out


def frames(video: Path, fps: int = FPS):
    """(video seconds, 1280x720 picture), decoded on the video chip if there is one."""
    p = subprocess.Popen(
        ["nice", "-n", "10", "ffmpeg", "-v", "error", "-hwaccel", "auto", "-i", str(video), "-an",
         "-vf", f"fps={fps},scale={W}:{H}", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], stdout=subprocess.PIPE)
    n = 0
    try:
        while len(b := p.stdout.read(W * H * 3)) == W * H * 3:
            yield n / fps, np.frombuffer(b, np.uint8).reshape(H, W, 3)
            n += 1
    finally:
        p.stdout.close()
        if p.wait() and not n:
            raise RuntimeError(f"ffmpeg could not read {video}")


def match_start(clock: list[tuple[float, int]]) -> tuple[float, float, int] | None:
    """(video time of match second 0, spread in s, ticks used) from (video time, clock seconds) readings.

    The clock rounds up: it shows 1:59 from the moment 119 s are left. So each change to a new value dates the
    start, and the 0:08 countdown between periods, which looks like the end of the match, is outvoted.
    """
    est = []
    for (t0, a), (t1, b) in zip(clock, clock[1:]):
        if a - b == 1 and t1 - t0 <= 0.5:
            at = 150 - b if b >= 120 else MATCH_END - b
            est.append((t0 + t1) / 2 - at)
    if len(est) < 10:
        return None
    e = np.array(est)
    good = e[np.abs(e - np.median(e)) < 1.5]
    if len(good) < 0.7 * len(e):  # the picture was cut or paused: no single start fits
        return None
    return float(np.median(good)), float(np.percentile(np.abs(good - np.median(good)), 90)), len(good)


def tip_times(reads: list[tuple[float, int]], hold: float = 0.8, undo: float = 3.0) -> tuple[list[dict], list[dict]]:
    """(tips, corrections) from (time, count) readings.

    A new count is believed after it has shown for `hold` s. A lower count is a misread unless it stays `undo` s;
    then the scorekeeper took a tip back, and the newest tips are dropped.
    Each tip: t = first time the count was seen, before = last time the old count was seen.
    """
    runs: list[list] = []  # value, first, last
    for t, v in reads:
        if runs and runs[-1][0] == v:
            runs[-1][2] = t
        else:
            runs.append([v, t, t])
    tips: list[dict] = []
    fixes: list[dict] = []
    cur, last = None, 0.0
    for v, a, b in runs:
        if v == cur:
            last = b
        elif cur is None:
            if b - a >= hold:
                tips += [{"t": a, "before": None}] * v  # already on the board when the overlay appeared
                cur, last = v, b
        elif v > cur and b - a >= hold:
            tips += [{"t": a, "before": last}] * (v - cur)
            cur, last = v, b
        elif v < cur and b - a >= undo:
            fixes.append({"t": a, "from": cur, "to": v})
            del tips[v:]
            cur, last = v, b
    return tips, fixes


def _steady(values: list, share: float = 0.8):
    """The usual value, or None when readings disagree too much."""
    values = [v for v in values if v is not None]
    if len(values) < 5:
        return None
    v, n = Counter(values).most_common(1)[0]
    return v if n >= share * len(values) else None


def summarize(rows: list[tuple[float, dict]]) -> dict:
    """One match's overlay readings -> start, tips with times, marks, teams, last live score."""
    start = match_start([(t, r["clock"]) for t, r in rows if r["clock"] is not None])
    if not start:
        return {"why": "no steady clock"}
    s, spread, ticks = start
    end = [(t, r) for t, r in rows if s - 5 <= t]
    out: dict = {"start": round(s, 2), "start_spread": round(spread, 2), "clock_ticks": ticks,
                 "left": _steady([r["left"] for _, r in rows]),
                 "layout": "top" if np.median([r["y0"] for _, r in rows]) < H / 2 else "bottom",
                 "shown": [round(rows[0][0] - s, 1), round(rows[-1][0] - s, 1)]}
    for a in ("red", "blue"):
        tips, fixes = tip_times([(t - s, r[a]["tips"]) for t, r in end if r[a]["tips"] is not None])
        teleop = [r[a] for t, r in end if t - s > TELEOP_START + 5]
        marks = {k: _steady([tuple(x[k]) if x[k] else None for x in teleop]) for k in ("leave", "park")}
        scores = [(t - s, r[a]["score"]) for t, r in end if r[a]["score"] is not None]
        last = [v for t, v in scores if t > MATCH_END]
        out[a] = {
            "teams": [_steady([r[a]["teams"][i] for _, r in rows], 0.6) for i in (0, 1)],
            "tips": [{"t": round(x["t"], 1), "before": None if x["before"] is None else round(x["before"], 1)} for x in tips],
            "corrections": fixes,
            "leave": marks["leave"], "auto_park": marks["park"],
            "live_score": last[-1] if last else None,
        }
    return out


def hive_swings(pics: np.ndarray, t0: float, fps: int) -> list[float]:
    """Times a hive changed sides, seen in the picture itself: a check on the scorekeeper.

    pics: gray crops of ONE hive from a camera that does not move, first one at time t0. Every frame is sorted into
    one of two looks (cell A up, cell B up); a swing is a change that lasts 0.6 s. Only meaningful when the hive
    tipped at least once, nothing large passes in front of it, and there is no cut or zoom.
    """
    x = pics.reshape(len(pics), -1).astype(np.float32)
    a = np.median(x[:2 * fps], 0)
    d = np.abs(x - a).mean(1)
    b = np.median(x[np.argsort(d)[-len(x) // 5:]], 0)
    for _ in range(8):
        near = np.abs(x - a).mean(1) < np.abs(x - b).mean(1)
        if near.all() or not near.any():
            return []
        a, b = np.median(x[near], 0), np.median(x[~near], 0)
    moved = np.abs(a - b) > 20
    if not moved.any():
        return []
    look = np.abs(x - a)[:, moved].mean(1) > np.abs(x - b)[:, moved].mean(1)
    k, out, now = round(0.6 * fps), [], look[0]
    for i in range(len(look) - k + 1):
        if (look[i:i + k] != now).all():
            now = not now
            out.append(round(t0 + i / fps, 1))
    return out


def read_video(video: Path) -> dict:
    rows = [(t, r) for t, im in frames(video) if (r := read(im))]
    return summarize(rows) if rows else {"why": "no overlay found"}


if __name__ == "__main__":
    for f in sys.argv[1:]:
        print(json.dumps({"video": Path(f).stem, **read_video(Path(f))}), flush=True)

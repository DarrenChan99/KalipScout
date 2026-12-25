"""When the match starts in a video: from the field's own sounds, else from the clock on the scoreboard overlay.
    python -m kscout.start VIDEO [VIDEO ...]"""
import subprocess
import sys
from pathlib import Path

import numpy as np

from . import overlay

RATE, HOP, WIN = 16000, 320, 1024
BANDS = 50           # of 5 frequency bins each, about 150 Hz to 4 kHz
SOUNDS = Path(__file__).with_name("match_sounds.npz")  # loudness per band of the official match sounds, not the sounds
CLEAR = 1.5          # the best fit must beat the next one by this. Right ones: 1.7 to 2.2. Wrong ones: 1.3.

FLOOR = {"conf": 0.25, "begin": 0.5}  # all_by_sound reports nothing below these
APART = 5.0          # s: two matches never start this close together


def loudness(video, at: float = 0, seconds: float | None = None) -> np.ndarray:
    """Bands x time, each band against its own usual level. Empty if the video has no sound."""
    part = ["-ss", str(at)] if at else []
    part += ["-t", str(seconds)] if seconds else []
    raw = subprocess.run(["ffmpeg", "-v", "error", *part, "-i", str(video), "-vn", "-ac", "1", "-ar", str(RATE), "-f", "s16le", "-"],
                         capture_output=True).stdout
    x = np.frombuffer(raw, np.int16).astype(np.float32) / 32768
    if len(x) < RATE * 20:
        return np.zeros((BANDS, 0), np.float32)
    n = (len(x) - WIN) // HOP + 1
    w = np.hanning(WIN).astype(np.float32)
    out = []
    for a in range(0, n, 4096):  # in pieces: an hour of sound is 180,000 columns
        k = np.arange(a, min(n, a + 4096))[:, None] * HOP + np.arange(WIN)
        out.append(np.abs(np.fft.rfft(x[k] * w, axis=1))[:, 10:260].reshape(len(k), BANDS, 5).mean(2))
    s = np.log1p(np.concatenate(out).T * (400 / WIN))
    s -= s.mean(1, keepdims=True)
    return np.maximum(s - np.median(s, 0), 0).astype(np.float32)


def by_sound(video) -> tuple[float, float] | None:
    """(start in video seconds, how clearly it beats the next best), or None without sound."""
    v = loudness(video)
    if not v.shape[1]:
        return None
    ref = np.load(SOUNDS)
    t = ref["loud"].astype(np.float32) * float(ref["scale"])
    pad = 500  # the video may start up to 10 s into the sounds
    n = v.shape[1] + pad + t.shape[1]
    size = 1 << (n + t.shape[1]).bit_length()
    c = sum(np.fft.irfft(np.fft.rfft(np.pad(a, (pad, t.shape[1])), size) * np.conj(np.fft.rfft(b, size)), size)[:n - t.shape[1]]
            for a, b in zip(v, t))
    c = c - np.median(c)
    k = int(c.argmax())
    rest = c.copy()
    rest[max(0, k - 50):k + 50] = -np.inf
    return round((k - pad) * HOP / RATE + float(ref["start"]), 2), round(float(c[k] / max(rest.max(), 1e-9)), 2)


def likeness(v: np.ndarray, t: np.ndarray) -> np.ndarray:
    """How much v looks like t from each column on, 0 to 1. Only the moments when t sounds count, so talk between
    the match sounds does not lower it. Unlike the fit in by_sound, values from different recordings compare."""
    n = v.shape[1] - t.shape[1] + 1
    if n < 1:
        return np.zeros(0, np.float32)
    size = 1 << (v.shape[1] + t.shape[1]).bit_length()

    def slide(a, b):
        return np.fft.irfft(np.fft.rfft(a, size) * np.conj(np.fft.rfft(b, size)), size)[:n]
    c = sum(slide(a, b) for a, b in zip(v, t))
    on = (t ** 2).sum(0)
    heard = slide((v ** 2).sum(0), (on > 0.02 * on.max()).astype(np.float32))
    return (c / np.sqrt(np.maximum(heard, 1e-3 * max(heard.max(), 1e-9)) * on.sum())).astype(np.float32)


def all_by_sound(video, seconds: float, piece: float = 1200.0) -> list[dict]:
    """Every place in a long recording that sounds like a match, by time: start, conf (whole match, 0 to 1),
    begin (its first 5 s alone) and end (its last 25 s alone). A stopped match begins but does not end."""
    ref = np.load(SOUNDS)
    t = ref["loud"].astype(np.float32) * float(ref["scale"])
    zero, per_s = float(ref["start"]), RATE / HOP
    cut = {"conf": (0, t.shape[1]), "begin": (0, round((zero + 2) * per_s)), "end": (round((zero + 137) * per_s), t.shape[1])}
    long, found = t.shape[1] / per_s, []
    for at in np.arange(0, seconds, piece):  # hours of sound do not fit in memory at once
        v = loudness(video, at, piece + long + 1)
        if not v.shape[1]:
            continue
        pad = round(per_s * long)
        v = np.pad(v, ((0, 0), (pad if at == 0 else 0, pad)))  # matches cut off by either end of the recording
        off = at - (pad / per_s if at == 0 else 0)
        fit = {k: likeness(v, t[:, a:b]) for k, (a, b) in cut.items()}
        n = min(len(fit["conf"]), round((at + piece - off) * per_s))
        for k in ("conf", "begin"):
            c = fit[k][:n].copy()
            while c.size and c.max() > FLOOR[k]:
                i = int(c.argmax())
                found.append({"start": round(off + i / per_s + zero, 2), "by": k,
                              **{q: round(float(fit[q][min(i + cut[q][0], len(fit[q]) - 1)]), 3) for q in cut}})
                c[max(0, i - round(APART * per_s)):i + round(APART * per_s)] = 0
    found.sort(key=lambda x: -x["conf"])
    keep: list[dict] = []
    for x in found:  # a match on the seam of two pieces, or found by its whole and by its beginning
        if all(abs(x["start"] - y["start"]) > APART for y in keep):
            keep.append(x)
    return sorted(keep, key=lambda x: x["start"])


def find(video) -> tuple[float, str] | None:
    """(start, 'sound' | 'clock'), or None: ask someone."""
    s = by_sound(video)
    if s and s[1] >= CLEAR:
        return s[0], "sound"
    o = overlay.read_video(Path(video))
    return (o["start"], "clock") if "start" in o else None


if __name__ == "__main__":
    for f in sys.argv[1:]:
        print(Path(f).name, by_sound(f), flush=True)

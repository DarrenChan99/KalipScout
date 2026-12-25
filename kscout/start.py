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


def loudness(video) -> np.ndarray:
    """Bands x time, each band against its own usual level. Empty if the video has no sound."""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(video), "-vn", "-ac", "1", "-ar", str(RATE), "-f", "s16le", "-"],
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

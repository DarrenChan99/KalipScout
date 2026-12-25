"""Tips found by vision against what really happened, one row per hive.
    python bench/tips.py FIELD_DIR      (FIELD_DIR holds <match or video id>.npz from kscout.field_track)
Berkeley matches are checked against the official count, web videos against the scoreboard key, in time too."""
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parents[1]))
from kscout import scoring  # noqa: E402

HERE = Path(__file__).parent
NEAR = 3.0  # s: a tip this close to a true one is that tip


def match_up(got, true):
    """Pairs of (ours, theirs) within NEAR, closest first."""
    pairs, a, b = [], set(), set()
    for d, i, j in sorted((abs(g - t), i, j) for i, g in enumerate(got) for j, t in enumerate(true)):
        if d <= NEAR and i not in a and j not in b:
            a.add(i), b.add(j), pairs.append((got[i], true[j]))
    return pairs


if __name__ == "__main__":
    official = {f"Q{m['id']:02d}": m["scores"] for m in json.loads((HERE / "USCANOBEQ.json").read_text()) if m["tournamentLevel"] == "Quals"}
    videos = json.loads((HERE / "overlay_truth.json").read_text())["videos"]
    exact, hives, hit, ours, real, late = {}, {}, 0, 0, 0, []
    for f in sorted(Path(sys.argv[1]).glob("*.npz")):
        n = f.stem
        kind = "official" if n in official else "scoreboard" if n in videos else None
        if not kind:
            continue
        tips = scoring.Field(np.load(f, allow_pickle=True)).tips
        for side in ("red", "blue"):
            got = [round(float(t), 1) for t in tips[side]]
            if kind == "official":
                s = official[n][side]
                want = s["autoHiveTips"] + s["dcHiveTips"]
                note = f"official {s['autoHiveTips']} auto + {s['dcHiveTips']}"
            else:
                true = [t["hive_t"] for t in videos[n][side]["tips"]]
                want, pairs = len(true), match_up(got, true)
                hit, ours, real = hit + len(pairs), ours + len(got), real + want
                late += [g - t for g, t in pairs]
                note = f"scoreboard {true}"
            hives[kind] = hives.get(kind, 0) + 1
            exact[kind] = exact.get(kind, 0) + (len(got) == want)
            if len(got) != want:
                print(f"{n} {side}: ours {got}, {note}")
    for kind in hives:
        print(f"{kind}: {exact[kind]} of {hives[kind]} hives exact")
    if ours and real:
        print(f"scoreboard tips: found {hit} of {real}, {ours - hit} false, median offset {np.median(late):+.1f} s")

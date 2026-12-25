"""Leave and parking found by vision against the official results of the Berkeley matches.
    python bench/robots.py RESULT_DIR   (<match>.json from kscout.analyze, made with the schedule's teams)"""
import json
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).parent
KEYS = {"leave": "autoLeave", "auto_park": "autoParkPoints", "teleop_park": "dcParkPoints"}

if __name__ == "__main__":
    official = {f"Q{m['id']:02d}": m["scores"] for m in json.loads((HERE / "USCANOBEQ.json").read_text()) if m["tournamentLevel"] == "Quals"}
    tally, seen = {k: Counter() for k in KEYS}, []
    for f in sorted(Path(sys.argv[1]).glob("Q??.json")):
        for r in json.loads(f.read_text())["robots"]:
            s = official[f.stem][r["alliance"]]
            seen.append(r["tracked_pct"])
            for k, name in KEYS.items():
                want, got = bool(s[name + r["slot"][1]]), r[k]
                tally[k]["unseen" if got is None else "right" if got == want else "wrong"] += 1
                if got != want:
                    print(f"{f.stem} {r['slot']} {r['team']} {k}: ours {got}, official {want}")
    for k, c in tally.items():
        print(f"{k}: {c['right']} of {sum(c.values())} right, {c['wrong']} wrong, {c['unseen']} not seen")
    print(f"robots followed {sum(seen) / max(len(seen), 1):.0%} of the match on average, worst {min(seen, default=0):.0%}")

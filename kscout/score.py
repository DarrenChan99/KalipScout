"""score: compare a processed match with hand-counted ground truth.

GT JSON (count by watching the video at 0.25x):
{"tips": {"red": {"auto": 1, "teleop": 3}, "blue": {...}},
 "robots": {"12345": {"leave": true, "auto_park": false, "teleop_park": true,
                      "launched": {"pollen": 14, "nectar": 2}, "scored": {"pollen": 9, "nectar": 1}}, ...}}
"""
import json
from pathlib import Path


def compare(out: dict, gt: dict) -> dict:
    res = {"tips": {}, "robots": {}}
    for side, want in gt.get("tips", {}).items():
        got = {p: sum(1 for x in out["tips"][side] if x["period"] == p) for p in ("auto", "teleop")}
        res["tips"][side] = {p: (got[p], want.get(p, 0)) for p in ("auto", "teleop")}
    by_team = {str(r["team"]): r for r in out["robots"] if r.get("team")}
    for team, want in gt.get("robots", {}).items():
        r = by_team.get(team)
        if not r:
            res["robots"][team] = "not in output"
            continue
        row = {k: (r[k], want[k]) for k in ("leave", "auto_park", "teleop_park") if k in want}
        for k in ("launched", "scored"):
            for ball in ("pollen", "nectar"):
                if ball in want.get(k, {}):
                    row[f"{k}_{ball}"] = (r[k][ball], want[k][ball])
        res["robots"][team] = row
    return res


def report(out_path: Path, gt_path: Path) -> None:
    res = compare(json.loads(out_path.read_text()), json.loads(gt_path.read_text()))
    ok = total = 0
    for side, v in res["tips"].items():
        for p, (got, want) in v.items():
            total += 1
            ok += got == want
            print(f"tips {side:4} {p:6} got {got:3} want {want:3} {'ok' if got == want else 'MISS'}")
    for team, row in res["robots"].items():
        if isinstance(row, str):
            print(f"{team}: {row}")
            continue
        for k, (got, want) in row.items():
            total += 1
            ok += got == want
            print(f"{team:>6} {k:16} got {got!s:5} want {want!s:5} {'ok' if got == want else 'MISS'}")
    print(f"{ok}/{total} exact")

"""Score hive tips against official FTCScout results. Official data has counts per period, not times."""
import json
from pathlib import Path

from .game import TELEOP_START

HELD_BACK = {"Q17", "Q18", "P1"}
PLAYOFF = {21001: "P1", 22001: "P2", 23001: "P3", 23002: "P3tb", 24001: "P4", 25001: "P5", 26001: "P6"}


def official(path: Path) -> dict:
    """match name -> alliance -> {'auto': tips, 'teleop': tips}"""
    return {PLAYOFF.get(m["id"], f"Q{m['id']:02d}"): {
        a: {"auto": m["scores"][a]["autoHiveTips"], "teleop": m["scores"][a]["dcHiveTips"]} for a in ("red", "blue")}
        for m in json.loads(path.read_text()) if m.get("scores")}


def tip_report(got: list[dict], truth: dict) -> dict:
    """got: [{'n': match, 'red': [times], 'blue': [times]} or {'n', 'why'}]. A match that failed counts as wrong."""
    rows, tally = [], {"dev": [0, 0, 0, 0], "held_back": [0, 0, 0, 0]}  # total ok, period ok, alliances, failed
    for g in sorted((g for g in got if g.get("n") in truth), key=lambda g: g["n"]):
        c = tally["held_back" if g["n"] in HELD_BACK else "dev"]
        for a in ("red", "blue"):
            want = truth[g["n"]][a]
            c[2] += 1
            if "why" in g:
                c[3] += 1
                rows.append((g["n"], a, None, want))
                continue
            auto = sum(t < TELEOP_START for t in g[a])
            have = {"auto": auto, "teleop": len(g[a]) - auto}
            c[0] += sum(have.values()) == sum(want.values())
            c[1] += have == want
            rows.append((g["n"], a, have, want))
    return {"rows": rows, "tally": tally}


if __name__ == "__main__":
    import sys

    got = [json.loads(x) for x in Path(sys.argv[1]).read_text().splitlines()]
    r = tip_report(got, official(Path(sys.argv[2])))
    for n, a, have, want in r["rows"]:
        h = f"{have['auto']}+{have['teleop']}" if have else "failed"
        print(f"{n:5}{a:5} got {h:7} official {want['auto']}+{want['teleop']} {'' if have == want else 'MISS'}")
    for k, (tot, per, n, bad) in r["tally"].items():
        print(f"{k}: tip total right {tot}/{n}, auto and teleop both right {per}/{n}, alliances with no reading {bad}")

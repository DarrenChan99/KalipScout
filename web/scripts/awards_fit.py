# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy>=1.26", "scipy>=1.12"]
# ///
"""Fit the award predictor on NorCal history from FTCScout (specs/008-award-predictor). Run once a season, from the repo root:
    uv run --no-project web/scripts/awards_fit.py 2026
Writes web/scout/lib/awardHistory.json (past events, weights, backtest) and web/tests/fixtures/awards-parity.json.
The features must match web/scout/lib/awardModel.ts; tests/awards.test.ts checks that they do."""
import datetime, json, math, sys, urllib.request
from collections import Counter, defaultdict
from itertools import groupby
from pathlib import Path

import numpy as np
from scipy.optimize import minimize

WEB = Path(__file__).resolve().parent.parent
TYPES = ("Qualifier", "LeagueTournament", "Championship")
AWARDS = ["Inspire", "Think", "Connect", "Innovate", "Control", "Design", "Reach", "Sustain", "Motivate"]
PLACE = {1: 1.0, 2: 0.5, 3: 0.25}
DECAY, K = 0.5, 6
QUERY = "query($s:Int!){ eventsSearch(season:$s, region:USCANO, limit:200){ code type start teams{ teamNumber } awards{ type placement teamNumber } } }"


def download(season):
    req = urllib.request.Request("https://api.ftcscout.org/graphql", json.dumps({"query": QUERY, "variables": {"s": season}}).encode(),
                                 {"content-type": "application/json", "user-agent": "Mozilla/5.0"})
    d = json.load(urllib.request.urlopen(req, timeout=90))
    if d.get("errors"):
        raise SystemExit(f"FTCScout: {d['errors'][0]['message']}")
    out = []
    for e in d["data"]["eventsSearch"]:
        teams = {t["teamNumber"] for t in e["teams"]}
        if e["type"] not in TYPES or not e["awards"] or len(teams) < 8:
            continue
        aw = [[a["type"], a["placement"], a["teamNumber"]] for a in e["awards"] if a["type"] in AWARDS]
        out.append({"season": season, "code": e["code"], "start": e["start"], "type": e["type"], "teams": sorted(teams | {a[2] for a in aw}), "awards": sorted(aw)})
    return out


def build(events):
    """One row per award with a single 1st place: features of every team that could win it, from earlier dates only."""
    won, judged, seen, inspired, rows = defaultdict(list), defaultdict(list), defaultdict(list), set(), []
    total = lambda lst, s: sum(v * DECAY ** (s - y) for y, v in lst)
    for _, same_day in groupby(events, key=lambda e: e["start"]):
        same_day = list(same_day)
        for e in same_day:
            s = e["season"]
            for a in AWARDS:
                first = [t for k, p, t in e["awards"] if k == a and p == 1]
                if len(first) != 1:
                    continue
                teams = [t for t in e["teams"] if not (a == "Inspire" and e["type"] != "Championship" and (s, t) in inspired)]
                X = []
                for t in teams:
                    j = total(judged[t], s)
                    X.append([math.log1p(total(won[t, a], s)), math.log1p(j), math.log1p(total(won[t, "Inspire"], s)),
                              j / (total(seen[t], s) + 2), math.log1p(sum(v for y, v in judged[t] if y == s)), float(not seen[t])])
                if first[0] in teams:
                    rows.append({"season": s, "award": a, "X": np.array(X), "win": teams.index(first[0]), "teams": teams, "event": (s, e["code"])})
        for e in same_day:
            s = e["season"]
            for t in e["teams"]:
                seen[t].append((s, 1))
            for k, p, t in e["awards"]:
                won[t, k].append((s, PLACE.get(p, 0)))
                judged[t].append((s, PLACE.get(p, 0)))
                if k == "Inspire" and p == 1 and e["type"] != "Championship":
                    inspired.add((s, t))
    return rows


def odds(X, w):
    z = X @ w
    p = np.exp(z - z.max())
    return p / p.sum()


def fit(rows):
    def loss(th):
        b, dv = th[:K], th[K:].reshape(-1, K)
        l, gb, gd = 0.1 * b @ b + 2 * (dv ** 2).sum(), 0.2 * b, 4 * dv
        for r in rows:
            i = AWARDS.index(r["award"])
            p = odds(r["X"], b + dv[i])
            l -= math.log(p[r["win"]] + 1e-12)
            g = r["X"].T @ p - r["X"][r["win"]]
            gb = gb + g
            gd[i] += g
        return l, np.r_[gb, gd.ravel()]
    th = minimize(loss, np.zeros(K * (1 + len(AWARDS))), jac=True, method="L-BFGS-B").x
    return th[:K], th[K:].reshape(-1, K)


def backtest(rows, current):
    per, any_ = defaultdict(list), []
    rng = np.random.default_rng(1)
    for year in range(2023, current + 1):
        b, dv = fit([r for r in rows if r["season"] < year])
        events = defaultdict(list)
        for r in (r for r in rows if r["season"] == year):
            p = odds(r["X"], b + dv[AWARDS.index(r["award"])])
            rank = (p > p[r["win"]]).sum() + 0.5 * ((p == p[r["win"]]).sum() - 1)
            per[r["award"]].append((rank < 3, min(1, 3 / len(p))))
            events[r["event"]].append((r, p))
        for rs in events.values():  # chance of any award: draw them in order, one per team
            wins, n = Counter(), 400
            for _ in range(n):
                taken = set()
                for r, p in rs:
                    q = np.where([t in taken for t in r["teams"]], 0, p)
                    if q.sum() > 0:
                        t = r["teams"][rng.choice(len(q), p=q / q.sum())]
                        taken.add(t)
                        wins[t] += 1
            real = {r["teams"][r["win"]] for r, _ in rs}
            any_ += [(wins[t] / n, t in real) for t in {t for r, _ in rs for t in r["teams"]}]
    table = {a: {"n": len(v), "top3": round(float(np.mean([x for x, _ in v])), 3), "random3": round(float(np.mean([x for _, x in v])), 3)} for a, v in per.items()}
    A = np.array(any_, float)
    pos, neg = A[A[:, 1] == 1, 0], A[A[:, 1] == 0, 0]
    auc = float(np.mean([(x > neg).mean() + 0.5 * (x == neg).mean() for x in pos]))
    edges, bins = [0, .2, .3, .4, .5, .65, .8, 1.01], []
    for lo, hi in zip(edges, edges[1:]):
        k = (A[:, 0] >= lo) & (A[:, 0] < hi)
        if k.sum():
            bins.append((A[k, 0].mean(), A[k, 1].mean(), int(k.sum())))
    return table, auc, bins


def selfcheck(table, auc, bins):
    assert auc >= 0.75, auc
    assert table["Inspire"]["top3"] >= 0.55, table["Inspire"]
    for said, happened, n in bins:
        assert n < 40 or abs(said - happened) <= 0.10, (said, happened, n)
    assert "personName" not in QUERY


def main(current):
    events = sorted((e for s in range(2021, current + 1) for e in download(s)), key=lambda e: (e["start"], e["code"]))
    rows = build(events)
    table, auc, bins = backtest(rows, current)
    for a, r in table.items():
        print(f"{a:10} n={r['n']:3} top3={r['top3']:.2f} random={r['random3']:.2f}")
    print(f"any award AUC {auc:.3f}")
    for said, happened, n in bins:
        print(f"  said {said:.2f} happened {happened:.2f} n={n}")
    selfcheck(table, auc, bins)
    b, dv = fit(rows)
    r6 = lambda w: [round(float(x), 6) for x in w]
    past = [e for e in events if e["season"] < current]
    data = {"fitted": datetime.date.today().isoformat(), "weights": {"shared": r6(b), "dev": {a: r6(dv[i]) for i, a in enumerate(AWARDS)}}, "backtest": table, "events": past}
    last = past[-1]
    parity = {"season": last["season"], "code": last["code"], "odds": {
        r["award"]: {t: round(float(x), 6) for t, x in zip(r["teams"], odds(r["X"], b + dv[AWARDS.index(r["award"])]))}
        for r in rows if r["event"] == (last["season"], last["code"])}}
    for path, d in ((WEB / "scout/lib/awardHistory.json", data), (WEB / "tests/fixtures/awards-parity.json", parity)):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(d, separators=(",", ":")) + "\n")
        print(path, path.stat().st_size // 1024, "KB")
    print("selfcheck ok")


if __name__ == "__main__":
    main(int(sys.argv[1]))

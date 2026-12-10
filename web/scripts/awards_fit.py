# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy>=1.26", "scipy>=1.12"]
# ///
"""Fit the award predictor on NorCal history from FTCScout (specs/008-award-predictor, specs/009-award-joint-model).
Run once a season, from the repo root:
    uv run --no-project web/scripts/awards_fit.py 2026
Writes web/scout/lib/awardHistory.json (past events, weights, sigma0, backtest) and web/tests/fixtures/awards-parity.json.
The features must match web/scout/lib/awardModel.ts; tests/awards.test.ts checks that they do.

Model (009): awards are drawn in AWARDS order, each among teams that haven't won one yet, with odds proportional to
e^z. So each award is fitted only against the teams still eligible when it's drawn (a sequential logit), and the fit
matches the draw. Each simulated run adds one N(0, sigma(t)^2) draw to all of a team's scores,
sigma(t) = sigma0 / sqrt(1 + events seen); sigma0 is chosen by the backtest."""
import datetime, json, math, sys, urllib.request, zlib
from collections import defaultdict
from itertools import groupby
from pathlib import Path

import numpy as np
from scipy.optimize import minimize

WEB = Path(__file__).resolve().parent.parent
TYPES = ("Qualifier", "LeagueTournament", "Championship")
AWARDS = ["Inspire", "Think", "Connect", "Innovate", "Control", "Design", "Reach", "Sustain", "Motivate"]
PLACE = {1: 1.0, 2: 0.5, 3: 0.25}
DECAY, K, RUNS = 0.5, 6, 2000
SIGMAS, SIGMA_DEFAULT = (0, 0.25, 0.5, 0.75, 1, 1.5), 0.75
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
    """Per event, from earlier dates only: every team's features for every award, its decayed events seen, and the
    awards with a single 1st place. `fit` rows drop teams who won an award drawn earlier; scoring uses everyone."""
    won, judged, seen, inspired, out = defaultdict(list), defaultdict(list), defaultdict(list), set(), []
    total = lambda lst, s: sum(v * DECAY ** (s - y) for y, v in lst)
    for _, same_day in groupby(events, key=lambda e: e["start"]):
        same_day = list(same_day)
        for e in same_day:
            s, teams = e["season"], e["teams"]
            F = {}
            for a in AWARDS:
                F[a] = np.array([[math.log1p(total(won[t, a], s)), math.log1p(total(judged[t], s)), math.log1p(total(won[t, "Inspire"], s)),
                                  total(judged[t], s) / (total(seen[t], s) + 2), math.log1p(sum(v for y, v in judged[t] if y == s)), float(not seen[t])] for t in teams])
            barred = np.array([e["type"] != "Championship" and (s, t) in inspired for t in teams])
            firsts = {a: [t for k, p, t in e["awards"] if k == a and p == 1] for a in AWARDS}
            winners = {a: teams.index(f[0]) for a, f in firsts.items() if len(f) == 1 and f[0] in teams}
            out.append({"season": s, "code": e["code"], "teams": teams, "F": F, "barred": barred, "winners": winners,
                        "seen": np.array([total(seen[t], s) for t in teams])})
        for e in same_day:
            s = e["season"]
            for t in e["teams"]:
                seen[t].append((s, 1))
            for k, p, t in e["awards"]:
                won[t, k].append((s, PLACE.get(p, 0)))
                judged[t].append((s, PLACE.get(p, 0)))
                if k == "Inspire" and p == 1 and e["type"] != "Championship":
                    inspired.add((s, t))
    return out


def fit_rows(evs):
    """(award index, X of eligible teams, index of winner): eligible = not barred, not picked by an earlier award."""
    rows = []
    for e in evs:
        taken = set()
        for a in AWARDS:  # draw order
            if a not in e["winners"]:
                continue
            w = e["winners"][a]
            ok = [i for i in range(len(e["teams"])) if i not in taken and not (a == "Inspire" and e["barred"][i])]
            if w in ok:
                rows.append((AWARDS.index(a), e["F"][a][ok], ok.index(w)))
            taken.add(w)
    return rows


def odds(X, w):
    z = X @ w
    p = np.exp(z - z.max())
    return p / p.sum()


def fit(rows):
    def loss(th):
        b, dv = th[:K], th[K:].reshape(-1, K)
        l, gb, gd = 0.1 * b @ b + 2 * (dv ** 2).sum(), 0.2 * b, 4 * dv
        for i, X, win in rows:
            p = odds(X, b + dv[i])
            l -= math.log(p[win] + 1e-12)
            g = X.T @ p - X[win]
            gb = gb + g
            gd[i] += g
        return l, np.r_[gb, gd.ravel()]
    th = minimize(loss, np.zeros(K * (1 + len(AWARDS))), jac=True, method="L-BFGS-B").x
    return th[:K], th[K:].reshape(-1, K)


def simulate(e, b, dv, sigma0, rng):
    """Chance of each team winning each award given there, over RUNS runs. Returns (awards, P[team, award])."""
    given = [a for a in AWARDS if a in e["winners"]]
    n = len(e["teams"])
    Z = np.stack([e["F"][a] @ (b + dv[AWARDS.index(a)]) for a in given], 1)
    if "Inspire" in given:
        j = given.index("Inspire")
        Z[:, j] = np.where(e["barred"], -np.inf, Z[:, j])
    sig = sigma0 / np.sqrt(1 + e["seen"])
    top = np.where(np.isfinite(Z), Z, -1e300).max(0)
    W = np.exp(Z[None] - top[None] + (rng.standard_normal((RUNS, n)) * sig)[:, :, None])
    taken, P = np.zeros((RUNS, n), bool), np.zeros((n, len(given)))
    for j in range(len(given)):
        q = np.where(taken, 0, W[:, :, j])
        s = q.sum(1)
        live = s > 0
        pick = (np.cumsum(q, 1) > (rng.random(RUNS) * s)[:, None]).argmax(1)
        taken[np.arange(RUNS)[live], pick[live]] = True
        P[:, j] += (q[live] / s[live, None]).sum(0)  # Rao-Blackwell: add each team's chance at this draw, not just the pick
    return given, P / RUNS


def backtest(evs, current, sigma0, fits):
    per, any_, ll, contend = defaultdict(list), [], [], []
    for year in range(2023, current + 1):
        b, dv = fits[year]
        for e in (e for e in evs if e["season"] == year and e["winners"]):
            rng = np.random.default_rng(zlib.crc32(f"{e['season']}/{e['code']}".encode()))
            given, P = simulate(e, b, dv, sigma0, rng)
            for j, a in enumerate(given):
                p, w = P[:, j], e["winners"][a]
                rank = (p > p[w]).sum() + 0.5 * ((p == p[w]).sum() - 1)
                per[a].append((rank < 3, min(1, 3 / len(p))))
                ll.append(math.log(max(p[w], 1e-4)))
            real = set(e["winners"].values())
            any_ += [(P[i].sum(), i in real) for i in range(len(e["teams"]))]
            if "Inspire" in given:
                j, iw = given.index("Inspire"), e["winners"]["Inspire"]
                contend += [(P[i, j], i == iw, P[i].sum() - P[i, j], i in real and i != iw) for i in range(len(e["teams"])) if P[i, j] >= 0.2]
    table = {a: {"n": len(v), "top3": round(float(np.mean([x for x, _ in v])), 3), "random3": round(float(np.mean([x for _, x in v])), 3)} for a, v in per.items()}
    A = np.array(any_, float)
    pos, neg = A[A[:, 1] == 1, 0], A[A[:, 1] == 0, 0]
    auc = float(np.mean([(x > neg).mean() + 0.5 * (x == neg).mean() for x in pos]))
    edges, bins = [0, .2, .3, .4, .5, .65, .8, 1.01], []
    for lo, hi in zip(edges, edges[1:]):
        k = (A[:, 0] >= lo) & (A[:, 0] < hi)
        if k.sum():
            bins.append((A[k, 0].mean(), A[k, 1].mean(), int(k.sum())))
    return {"table": table, "auc": auc, "bins": bins, "logloss": -float(np.mean(ll)), "contend": np.array(contend, float)}


def selfcheck(r):
    assert r["auc"] >= 0.75, r["auc"]
    assert r["table"]["Inspire"]["top3"] >= 0.55, r["table"]["Inspire"]
    for said, happened, n in r["bins"]:
        assert n < 40 or abs(said - happened) <= 0.10, (said, happened, n)
    assert "personName" not in QUERY


def main(current):
    events = sorted((e for s in range(2021, current + 1) for e in download(s)), key=lambda e: (e["start"], e["code"]))
    evs = build(events)
    fits = {y: fit(fit_rows([e for e in evs if e["season"] < y])) for y in range(2023, current + 1)}
    runs = {s: backtest(evs, current, s, fits) for s in SIGMAS}
    for s, r in runs.items():
        print(f"sigma0 {s:<4} log loss {r['logloss']:.4f}")
    best = min(runs, key=lambda s: runs[s]["logloss"])
    # The curve is nearly flat, so keep the default unless another value beats it by more than simulation noise.
    sigma0 = best if runs[best]["logloss"] < runs[SIGMA_DEFAULT]["logloss"] - 0.003 else SIGMA_DEFAULT
    r = runs[sigma0]
    print(f"chosen sigma0 {sigma0} (best {best}; the default {SIGMA_DEFAULT} is kept unless beaten by 0.003)")
    for a, x in r["table"].items():
        print(f"{a:10} n={x['n']:3} top3={x['top3']:.2f} random={x['random3']:.2f}")
    print(f"any award AUC {r['auc']:.3f}")
    for said, happened, n in r["bins"]:
        print(f"  said {said:.2f} happened {happened:.2f} n={n}")
    C = r["contend"]
    print(f"contenders (>=20% Inspire, n={len(C)}): Inspire said {C[:, 0].mean():.2f} got {C[:, 1].mean():.2f}; other award said {C[:, 2].mean():.2f} got {C[:, 3].mean():.2f}")
    selfcheck(r)
    b, dv = fit(fit_rows(evs))
    r6 = lambda w: [round(float(x), 6) for x in w]
    past = [e for e in events if e["season"] < current]
    data = {"fitted": datetime.date.today().isoformat(), "weights": {"shared": r6(b), "dev": {a: r6(dv[i]) for i, a in enumerate(AWARDS)}},
            "sigma0": sigma0, "backtest": r["table"], "events": past}
    last = next(e for e in reversed(evs) if e["season"] < current and e["winners"])
    season_awards = [a for a in AWARDS if any(a in e["winners"] for e in evs if e["season"] == last["season"])]
    w = lambda a: b + dv[AWARDS.index(a)]
    parity = {"season": last["season"], "code": last["code"],
              "odds": {a: {int(t): round(float(x), 6) for t, x in zip(np.array(last["teams"])[~last["barred"] if a == "Inspire" else slice(None)], odds(last["F"][a][~last["barred"] if a == "Inspire" else slice(None)], w(a)))}
                       for a in last["winners"]},
              "jsr": {t: round(float(np.mean([last["F"][a][i] @ w(a) for a in season_awards])), 6) for i, t in enumerate(last["teams"])}}
    for path, d in ((WEB / "scout/lib/awardHistory.json", data), (WEB / "tests/fixtures/awards-parity.json", parity)):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(d, separators=(",", ":")) + "\n")
        print(path, path.stat().st_size // 1024, "KB")
    print("selfcheck ok")


if __name__ == "__main__":
    main(int(sys.argv[1]))

# Corrected comparison for research.md: 008 model (full-field fit) vs 009 (fit matches draw), exact scoring.
# Run from the repo root: uv run --no-project --with numpy --with scipy python specs/009-award-joint-model/compare.py
import sys; from pathlib import Path; sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "web/scripts"))
import awards_fit as F, numpy as np
def full_rows(evs):
    rows=[]
    for e in evs:
        for a,w in e["winners"].items():
            ok=[i for i in range(len(e["teams"])) if not (a=="Inspire" and e["barred"][i])]
            if w in ok: rows.append((F.AWARDS.index(a), e["F"][a][ok], ok.index(w)))
    return rows
events = sorted((e for s in range(2021, 2027) for e in F.download(s)), key=lambda e: (e["start"], e["code"]))
evs = F.build(events)
for name, rf in (("A today (full-field fit)", full_rows), ("E (fit matches draw)", F.fit_rows)):
    fits = {y: F.fit(rf([e for e in evs if e["season"] < y])) for y in range(2023, 2027)}
    for s in (0, .75):
        r = F.backtest(evs, 2026, s, fits); C = r["contend"]
        print(f"{name} sigma0 {s}: log loss {r['logloss']:.4f} AUC {r['auc']:.3f} | contenders n={len(C)} Inspire {C[:,0].mean():.2f}/{C[:,1].mean():.2f} other {C[:,2].mean():.2f}/{C[:,3].mean():.2f}")

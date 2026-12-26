"""Saved detections + tracked field -> the match file the app reads. CPU only and takes seconds, so a rule change
or a correction never needs the video again.
    python -m kscout.analyze DET.npz FIELD.npz OUT.json [--video URL_OR_PATH]"""
import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from . import camera as C
from . import cuts, events, game, patterns, scoring, tracks
from .shots import box_dist

SLOT = {"red1": "R1", "red2": "R2", "blue1": "B1", "blue2": "B2"}
NEAR = 0.6           # a path that passes this close to a robot (in robot heights) started there
TIE = 0.05           # two robots this equally close (in robot heights): nobody can say which
MAX_BACK_S = 0.9     # longest flight that can go unseen
HIDDEN_S = 1.0       # a robot unseen for longer than this has no known place
LATE = 0.3           # robot heights per second: prefer the robot the path meets first
G_IN = 386.0         # in/s^2
SURE_CONF = 0.6      # below this an event goes on the "check these" list
UNSEEN_CONF = 0.7    # a ball worked out from the tip, not seen


def shooter(track, boxes_at, side, fall):
    """(slot, confidence). Runs the ball's path backwards until it meets a robot. How fast things fall in the picture
    is known from the camera (`fall`, px/s^2), so a few points are enough to fix the path. Only the hive's own
    alliance scores in it, so only its robots are candidates."""
    own = lambda t: {s: b for s, b in boxes_at(t).items() if game.slot_alliance(s) == side}
    t = np.array([b.t for b in track]) - track[0].t
    xy = np.array([(b.x, b.y) for b in track])
    if len(track) >= 2:
        A = np.c_[np.ones(len(t)), t]
        drop = np.c_[np.zeros(len(t)), 0.5 * fall * t ** 2]
        (p0, v), *_ = np.linalg.lstsq(A, xy - drop, rcond=None)
    else:
        p0, v = xy[0], np.zeros(2)
    miss = {}
    for back in np.arange(0, MAX_BACK_S if len(track) >= 2 else 0.01, 1 / 60):
        x, y = p0 - v * back + (0, 0.5 * fall * back ** 2)
        for s, bx in own(track[0].t - back).items():
            d = box_dist(x, y, bx) / (bx[3] - bx[1]) + back * LATE
            miss[s] = min(miss.get(s, 9.0), d)
    if not miss:
        return None, 0.3
    order = sorted(miss, key=miss.get)
    lead = (miss[order[1]] if len(order) > 1 else 2.0) - miss[order[0]]
    if miss[order[0]] > NEAR or lead < TIE:
        return None, 0.3
    return order[0], float(np.clip(0.5 + lead, 0.5, 0.95))


def robots_at(groups, fps):
    """boxes_at(t) -> {slot: box}, also while a robot is hidden for a moment."""
    index = {s: {round(t * fps): np.asarray(b, float) for x in g for t, b in zip(x["t"], x["box"])} for s, g in groups.items()}

    seen = {s: np.array(sorted(by)) for s, by in index.items()}

    def at(t):
        f, out = round(t * fps), {}
        for s, by in index.items():
            i = int(np.searchsorted(seen[s], f))
            a, b = seen[s][max(i - 1, 0)], seen[s][min(i, len(seen[s]) - 1)]
            if min(abs(a - f), abs(b - f)) > HIDDEN_S * fps:
                continue
            # Hidden for a moment: it is on the way from where it was to where it comes back.
            if a < f < b and b - a <= 2 * HIDDEN_S * fps:
                out[s] = by[a] + (by[b] - by[a]) * (f - a) / (b - a)
            else:
                out[s] = by[a] if abs(a - f) <= abs(b - f) else by[b]
        return out
    return at


def run(det: dict, ft: dict, video: str = "", event: str = "", match: str = "", teams: dict | None = None, plates: dict | None = None) -> dict:
    """teams: {"R1": "6165", ...} if the schedule is known. plates: numbers read off the robots and the
    scoreboard (kscout.plates)."""
    if not teams and plates is not None and "board" in plates:
        teams = json.loads(str(plates["board"]))
    det, ft, teams = dict(det), dict(ft), {k: str(v) for k, v in (teams or {}).items()}
    fps, start = float(det["fps"]), float(det["start"])
    names = json.loads(str(det["names"]))
    w, h = (int(x) for x in det["size"]) if "size" in det else (1920, 1080)
    field = scoring.Field(ft, (w, h))
    views = cuts.views(ft)  # None: one camera all the way
    if views:
        det["det"] = cuts.hide(det["det"], det["det"][:, 0] / fps - start, ft)
    known = {k: teams[v] for k, v in SLOT.items() if v in teams}
    short = tracks.short_tracks(det, int(next(k for k, v in names.items() if v == "robot")), field, plates)
    poor = cuts.poor(ft, short) if views else ()
    found = tracks.name(tracks.group(short, teams=known or None), known or None)
    if not known:
        teams = {SLOT[k]: v for k, v in tracks.teams_of(found).items()}
    groups = {SLOT[k]: g for k, g in found.items()}
    tracks.lift_hidden(groups.values(), field)
    at = robots_at(groups, fps)
    balls = {f: b for f, b in scoring.balls_by_frame(det["det"], fps, start).items() if -1 < b[0].t < game.MATCH_END + 4}

    shots, moments, flags = [], [], []
    for e in scoring.arrivals(balls, field):
        P = field.pose(e["t"])
        x = C.HIVE_X[e["hive"]]
        a, b = C.project(P, np.array([[x, 72, 40.0], [x, 72, 50.0]]))
        slot, sure = shooter(e["track"], at, e["hive"], G_IN * abs(a[1] - b[1]) / 10)
        k = len(shots)
        shots.append({"id": k, "t": round(e["track"][0].t, 2), "slot": slot, "team": teams.get(slot), "kind": e["kind"],
                      "ball": "pollen" if e["kind"] == "pollen" else "nectar", "scored": True, "hive": e["hive"],
                      "period": game.period(e["t"]), "conf": round(min(e["conf"] + 0.2, 1) * sure ** 0.5, 2),
                      "pts": [[round(b.t, 3), round(b.x), round(b.y)] for b in e["track"]]})
        moments.append({"id": f"shot-{k}", "shot_id": str(k), "t": round(e["t"], 2), "kind": "score", "alliance": e["hive"],
                        "slot": slot, "conf": shots[-1]["conf"], "review": sure < SURE_CONF, "pts": shots[-1]["pts"]})

    tips = {s: [{"t": round(t, 2), "period": game.period(t), "conf": 0.95} for t in field.tips[s]] for s in ("red", "blue")}
    for s, v in tips.items() if views else ():
        for x, t in zip(v, field.tips[s]):
            if (since := cuts.unsure_since(ft, s, t)) is not None:  # it tipped while nobody watched: no exact time
                x |= {"after": round(max(since, 0.0), 2), "conf": 0.8}
    for s, v in tips.items():
        moments += [{"id": f"tip-{s}-{x['t']}", "t": x["t"], "kind": "tip", "alliance": s, "slot": None, "conf": x["conf"]} for x in v]

    # Balls nobody saw go in, because the hive, a robot or a spectator was in the way. The tip proves they were there.
    for i, f in enumerate(scoring.fills(balls, field)):
        for k in range(f["balls"] - f["in"]):
            moments.append({"id": f"unseen-{f['hive']}-{i}-{k}", "t": round(f["to"] - 0.3, 2), "kind": "score", "alliance": f["hive"],
                            "slot": None, "tip": f"tip-{f['hive']}-{round(f['to'], 2)}" if f["tipped"] else None, "conf": UNSEEN_CONF, "review": False, "inferred": True})

    robots = []
    for slot, g in groups.items():
        side = game.slot_alliance(slot)
        seq = [(float(t), b, xy) for x in g for t, b, xy in zip(x["t"], x["box"], x["xy"]) if 0 <= t <= game.MATCH_END + 4]
        samples = events.resample([(t, *np.clip(xy, 0, game.FIELD)) for t, _, xy in seq])
        mine = [s for s in shots if s["slot"] == slot]
        n = lambda ball: sum(s["ball"] == ball for s in mine)
        early = sum(s["period"] == "auto" for s in mine)
        seen = len({round(s[0] * 5) for s in samples if s[0] <= game.MATCH_END}) / (game.MATCH_END * 5 + 1)
        boxes, last = [], -1.0
        for t, b, _ in seq:
            if t - last >= 0.1:
                boxes.append([round(t, 2), *(round(float(v)) for v in b)])
                last = t
        # Parking takes a move: a robot that starts in its loading zone and never leaves the wall gets nothing.
        saw = lambda t: cuts.saw(ft, t, t + game.REST_S, poor)
        left = events.leave(samples) if saw(game.AUTO_END) else None
        in_zone = events.parked(samples, side, game.AUTO_END) if saw(game.AUTO_END) else None
        r = {"slot": slot, "team": teams.get(slot), "alliance": side, "leave": left,
             "auto_park": in_zone and left is not False, "teleop_park": events.parked(samples, side, game.MATCH_END) if saw(game.MATCH_END) else None,
             "tracked_pct": round(seen, 3), "launched": {"pollen": n("pollen"), "nectar": n("nectar")},
             "scored": {"pollen": n("pollen"), "nectar": n("nectar")}, "auto_launched": early, "auto_scored": early,
             "patterns": patterns.summary(samples, [s["t"] for s in mine], events.at), "samples": samples, "auto_path": events.auto_path(samples, side), "boxes": boxes}
        robots.append(r)
        for kind, t in (("leave", game.AUTO_END), ("teleop_park", game.MATCH_END)):
            if r[kind]:
                moments.append({"id": f"{kind}-{slot}", "t": t, "kind": kind.split("_")[-1], "alliance": side, "slot": slot, "conf": 0.8})
        if seen < 0.7:
            flags.append({"t": 0, "kind": "low_tracking", "slot": slot, "msg": f"{slot} was followed for {seen:.0%} of the match."})

    seen_to = (float(det["f0"]) + float(det["n"])) / fps - start if "n" in det else game.MATCH_END
    if seen_to < game.MATCH_END - 1:
        flags.append({"t": round(seen_to, 1), "kind": "short_video", "msg": f"The video stops {seen_to:.0f} s into the match."})

    frames = []
    for t in np.arange(field.t[0], field.t[-1], 0.5):
        if views and not cuts.saw(ft, t, t + 0.5):
            frames.append({"t": round(float(t), 2)})  # nothing to draw on this camera's picture
            continue
        P = field.pose(t)
        px = lambda X: [[round(float(u)), round(float(v))] for u, v in C.project(P, X)]
        frames.append({"t": round(float(t), 2), "field": px(np.array([[0, 0, 0], [144, 0, 0], [144, 144, 0], [0, 144, 0.]])),
                       "hives": {s: field.hull(s, t).reshape(-1, 2).round().astype(int).tolist() for s in ("red", "blue")}})
    more = {"views": views | {"robots": round(sum(r["tracked_pct"] for r in robots) / 4, 2)}} if views else {}
    if "board" in ft and (board := json.loads(str(ft["board"]))):
        more["scoreboard"] = cuts.missed(board, tips)
        if msg := cuts.doubt(board, tips, views):
            flags.append({"t": 0, "kind": "check_field", "msg": msg})
    return {"schema": 1, "event": event, "match": match, "camera": "auto", "video": video, "video_offset_s": start, "fps": fps,
            "width": w, "height": h, "processed_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "model": "vision-v2",
            "teams": {s: teams.get(s, "") for s in SLOT.values()}, "tips": tips, "shots": shots, "robots": robots, "flags": flags,
            "events": sorted(moments, key=lambda m: m["t"]), "frames": frames, **more}


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("det"), a.add_argument("field"), a.add_argument("out"), a.add_argument("--video", default=""), a.add_argument("--plates")
    a = a.parse_args()
    r = run(np.load(a.det), np.load(a.field, allow_pickle=True), a.video, plates=np.load(a.plates) if a.plates else None)
    Path(a.out).write_text(json.dumps(r))
    print(f"{len(r['shots'])} balls seen going in, tips red {len(r['tips']['red'])} blue {len(r['tips']['blue'])}")

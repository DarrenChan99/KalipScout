"""process: one match video -> out/<event>/<match>.json (robots, shots, tips, overlay data)."""
import bisect
import json
import os
from datetime import datetime, timezone
from pathlib import Path

import cv2
import numpy as np

from . import balls, calib, events, game, robots, shots, tips

ASSIGN_T = 2.0       # robots are spread out and still at t≈2 s
ASSIGN_WINDOW = (0.0, 8.0)  # ...but take the frame in this window that shows the most robots (weak detectors miss some)
HINT_EVERY_S = 0.5
PARTIAL_VIEW = 0.9  # field_visible below this: a robot out of shot is the camera's framing, not a tracker failure
MAX_PLAUSIBLE_SHOTS = 400  # 4 robots x ~100 launches is already generous
OUT = Path("out")
DEFAULT_MODEL = Path("models/kscout.pt")


def _load_model(path: Path):
    os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")
    from ultralytics import YOLO, YOLOWorld

    if path.exists():
        return YOLO(str(path))
    print(f"no {path}: falling back to YOLO-World 'robot' (balls from color+motion only)")
    m = YOLOWorld("yolov8s-worldv2.pt")
    m.set_classes(["robot"])
    return m


def _device():
    import torch

    return "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"


class _BoxIndex:
    """Slot box nearest to t (within max_gap) for attribution and the overlay."""

    def __init__(self, slot_tracks: dict, max_gap: float = 0.25):
        self.d = {s: ([p[0] for p in v], [p[1] for p in v]) for s, v in slot_tracks.items() if v}
        self.max_gap = max_gap

    def at(self, t: float) -> dict:
        out = {}
        for s, (ts, bs) in self.d.items():
            i = bisect.bisect_left(ts, t)
            best = min((j for j in (i - 1, i) if 0 <= j < len(ts)), key=lambda j: abs(ts[j] - t))
            if abs(ts[best] - t) <= self.max_gap:
                out[s] = bs[best]
        return out


def run(video: Path, camera: str, teams: list[str], event: str, match: str, model_path: Path = DEFAULT_MODEL,
        imgsz: int = 1280, conf: float = 0.15, reassign: bool = False, debug: bool = False,
        offset: float | None = None, auto: bool = False, taps: list | None = None, on_progress=None) -> Path:
    sidecar = video.with_suffix(".json")
    meta = json.loads(sidecar.read_text()) if sidecar.exists() else {}
    offset = offset if offset is not None else meta.get("video_offset_s", 0.0)
    cal = calib.load(camera)
    H = cal["H"]
    team_of = dict(zip(game.SLOTS, teams))

    model = _load_model(model_path)
    names = model.names
    robot_cls = [k for k, v in names.items() if v == "robot"]
    has_balls = any(v in balls.HSV for v in names.values())
    color = balls.ColorMotion()
    arcs = shots.ArcTracker()

    cap = cv2.VideoCapture(str(video))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    W, Hh = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    stride = max(1, round(fps / 30))  # 30 Hz is plenty for arcs and keeps a match at a few minutes
    if (cal.get("width"), cal.get("height")) not in ((W, Hh), (None, None)):
        raise SystemExit(f"calibration {camera} is {cal['width']}x{cal['height']} but video is {W}x{Hh}")
    mask = calib.FieldMask(H, W, Hh)
    field_visible = calib.field_visible(H, W, Hh)

    tracks: dict[int, list] = {}
    hint_votes: dict[int, list] = {}
    hint_last: dict[int, float] = {}
    hive_t: list[float] = []
    hive_crops = {s: [] for s in ("red", "blue")}
    assign_frame = assign_boxes = None
    writer = None
    if debug:
        dbg = OUT / event / f"{match}.debug.mp4"
        dbg.parent.mkdir(parents=True, exist_ok=True)
        writer = cv2.VideoWriter(str(dbg), cv2.VideoWriter_fourcc(*"mp4v"), fps / stride, (W, Hh))

    i = -1
    dev = _device()
    import time
    t_wall = last_print = last_cb = time.monotonic()
    while True:
        ok, frame = cap.read()
        i += 1
        if not ok:
            break
        t = i / fps - offset
        if i % stride or t < -0.5:
            continue
        if t > game.MATCH_END + 1:
            break
        if on_progress and time.monotonic() - last_cb >= 2:
            last_cb = time.monotonic()
            on_progress(min(1.0, max(t, 0.0) / (game.MATCH_END + 1)))
        if time.monotonic() - last_print >= 10:
            last_print = time.monotonic()
            el = last_print - t_wall
            done = max(t, 0.01) / (game.MATCH_END + 1)
            print(f"  match t={t:5.1f}s ({done:.0%}), {el:.0f}s elapsed, ~{el / done - el:.0f}s left", flush=True)
        r = model.track(frame, persist=True, tracker="bytetrack.yaml", imgsz=imgsz, conf=conf, device=dev,
                        verbose=False)[0]
        boxes = {}
        if r.boxes.id is not None:
            for b, c, tid in zip(r.boxes.xyxy.tolist(), r.boxes.cls.tolist(), r.boxes.id.int().tolist()):
                if int(c) in robot_cls and mask.robot_ok(b):
                    boxes[tid] = tuple(b)
                    tracks.setdefault(tid, []).append((t, tuple(b)))
                    if t - hint_last.get(tid, -1e9) >= HINT_EVERY_S:
                        hint_last[tid] = t
                        x1, y1, x2, y2 = (max(0, int(v)) for v in b)
                        h = robots.alliance_hint(frame[y1:y2, x1:x2])
                        if h:
                            hint_votes.setdefault(tid, []).append(h)
        if ASSIGN_WINDOW[0] <= t <= ASSIGN_WINDOW[1] and len(assign_boxes or {}) < min(4, len(boxes)) or (
                assign_frame is None and t >= ASSIGN_T):
            assign_frame, assign_boxes = frame.copy(), dict(boxes)

        found = balls.merge(color(t, frame), balls.from_yolo(t, r.boxes, names) if has_balls else [])
        found = [b for b in found if mask.ball_ok(b.x, b.y)]
        arcs.step(t, found, boxes)

        hive_t.append(t)
        for side in hive_crops:
            hive_crops[side].append(tips.feature(frame, cal["hives"][side]["crop"]))

        if writer:
            cv2.polylines(frame, [mask.poly], True, (0, 200, 0), 2)
            for tid, (x1, y1, x2, y2) in boxes.items():
                cv2.rectangle(frame, (int(x1), int(y1)), (int(x2), int(y2)), (255, 255, 255), 2)
                cv2.putText(frame, f"#{tid}", (int(x1), int(y1) - 6), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2)
            for b in found:
                col = {"pollen": (0, 220, 255), "red_nectar": (80, 80, 255), "blue_nectar": (255, 160, 60)}[b.kind]
                cv2.circle(frame, (int(b.x), int(b.y)), int(b.r) + 4, col, 2)
            writer.write(frame)
    cap.release()
    if writer:
        writer.release()
    if not tracks:
        raise SystemExit("no robots detected: check the model and that the video shows the field")

    hints = {tid: max(set(v), key=v.count) for tid, v in hint_votes.items()}
    assign_path = OUT / event / f"{match}.assign.json"
    tap_missed = []
    if taps is not None:  # web job: the member's taps always win over any earlier assign.json
        initial, tap_missed = robots.assign_taps(tracks, taps)
        was_auto = False
        assign_path.parent.mkdir(parents=True, exist_ok=True)
        assign_path.write_text(json.dumps(initial))
    elif assign_path.exists() and not reassign:
        saved = json.loads(assign_path.read_text())
        was_auto = saved.pop("_auto", False)
        initial = {int(k): v for k, v in saved.items()}
    else:
        was_auto = auto
        if auto:
            initial = robots.auto_assign(assign_boxes or {}, hints)
        else:
            initial = robots.assign_ui(assign_frame, assign_boxes or {}, hints, team_of)
        assign_path.parent.mkdir(parents=True, exist_ok=True)
        assign_path.write_text(json.dumps({**initial, **({"_auto": True} if auto else {})}))
    slot_tracks, flags = robots.bind_tracks(tracks, initial, hints,
                                           fill={t["slot"] for t in taps} if taps is not None else None)
    for slot in tap_missed:
        flags.append({"t": 0, "kind": "tap_unmatched", "slot": slot,
                      "msg": f"The {slot} tap wasn't on a detected robot at the start; {slot} may be missing or "
                             "late-filled. Check in review."})
    if was_auto:
        flags.append({"t": 0, "kind": "auto_assigned", "msg": "Robots were assigned by bumper colour and "
                      "left-to-right order. Check R1/R2 and B1/B2 in review; fix with `kscout swap`."})

    tip_list = {s: tips.detect(hive_t, hive_crops[s]) for s in hive_crops}
    idx = _BoxIndex(slot_tracks)

    shot_list = [s for s in shots.find(arcs.finish(), idx.at, cal["hives"]) if 0 <= s.t <= game.MATCH_END + 1]

    robots_out = []
    for slot in game.SLOTS:
        seq = slot_tracks.get(slot, [])
        alliance = game.slot_alliance(slot)
        raw = []
        for t, (x1, y1, x2, y2) in seq:
            fx, fy = calib.image_to_field(H, np.array([[(x1 + x2) / 2, y2]]))[0]
            raw.append((t, float(np.clip(fx, 0, game.FIELD)), float(np.clip(fy, 0, game.FIELD))))
        samples = events.resample(raw)
        mine = [s for s in shot_list if s.slot == slot]
        tracked = len({round(s[0] * 5) for s in samples if 0 <= s[0] <= game.MATCH_END}) / (game.MATCH_END * 5 + 1)
        if seq and tracked < 0.7 and field_visible >= PARTIAL_VIEW:
            flags.append({"t": 0, "kind": "low_tracking", "slot": slot,
                          "msg": f"{slot} tracked only {tracked:.0%} of the match; check paths and shots in review."})
        elif seq and tracked < 0.7:
            flags.append({"t": 0, "kind": "out_of_shot", "slot": slot,
                          "msg": f"{slot} was in shot {tracked:.0%} of the match. The camera sees {field_visible:.0%} "
                                 "of the field, so stats only cover what it saw."})
        robots_out.append({
            "slot": slot, "team": team_of.get(slot), "alliance": alliance,
            "leave": events.leave(samples),
            "auto_park": events.parked(samples, alliance, game.AUTO_END),
            "teleop_park": events.parked(samples, alliance, game.MATCH_END),
            "tracked_pct": round(tracked, 3),
            "launched": _counts(mine), "scored": _counts([s for s in mine if s.scored]),
            "auto_launched": sum(1 for s in mine if s.t < game.TELEOP_START),
            "auto_scored": sum(1 for s in mine if s.t < game.TELEOP_START and s.scored),
            "est_points": game.est_points(_counts([s for s in mine if s.scored])),
            "samples": samples, "auto_path": events.auto_path(samples, alliance),
            "boxes": [[round(t, 2), *(round(v) for v in b)] for t, b in _every(seq, 0.2)],
        })
    if len(shot_list) > MAX_PLAUSIBLE_SHOTS:
        flags.append({"t": 0, "kind": "shot_flood", "msg": f"{len(shot_list)} shots is not a real match "
                      f"(> {MAX_PLAUSIBLE_SHOTS}). Usually a moving camera or bad HSV ranges; don't trust ball counts."})
    unattributed = sum(1 for s in shot_list if s.slot is None)
    if unattributed:
        flags.append({"t": 0, "kind": "unattributed_shots", "msg":
                      f"{unattributed} shots had no robot nearby at launch; they count for nobody. Check in review."})

    out = {
        "schema": 1, "event": event, "match": match, "camera": camera,
        "video": str(video), "video_offset_s": offset, "fps": fps / stride, "width": W, "height": Hh,
        "processed_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "model": str(model_path) if model_path.exists() else "yolo-world",
        "teams": team_of, "field_visible": field_visible,
        "tips": {s: [{"t": round(x.t, 2), "period": game.period(x.t), "conf": x.conf} for x in v]
                 for s, v in tip_list.items()},
        "shots": [{"id": k, "t": s.t, "slot": s.slot, "team": team_of.get(s.slot), "kind": s.kind,
                   "ball": s.ball, "scored": s.scored, "hive": s.hive, "period": game.period(s.t),
                   "conf": s.conf, "pts": s.pts} for k, s in enumerate(shot_list)],
        "robots": robots_out, "flags": flags,
    }
    path = OUT / event / f"{match}.json"
    path.write_text(json.dumps(out))
    print(f"{path}: {len(shot_list)} shots ({sum(s.scored for s in shot_list)} scored), "
          f"tips red {len(tip_list['red'])} blue {len(tip_list['blue'])}, {len(flags)} flags")
    return path


def swap(event: str, match: str, a: str, b: str) -> Path:
    """Swap which team sits in slots a and b (same alliance) in out/<event>/<match>.json and assign.json.

    Robot data stays with the slot (it's the same physical robot track); only the team label moves.
    Cross-alliance mistakes change park zones, so they need `process --reassign` instead.
    """
    if a not in game.SLOTS or b not in game.SLOTS or a == b:
        raise SystemExit(f"slots must be two of {', '.join(game.SLOTS)}")
    if game.slot_alliance(a) != game.slot_alliance(b):
        raise SystemExit("cross-alliance swap changes park zones: re-run `kscout process --reassign`")
    path = OUT / event / f"{match}.json"
    m = json.loads(path.read_text())
    ta, tb = m["teams"].get(a), m["teams"].get(b)
    m["teams"][a], m["teams"][b] = tb, ta
    new = {a: tb, b: ta}
    for r in m["robots"]:
        if r["slot"] in new:
            r["team"] = new[r["slot"]]
    for s in m["shots"]:
        if s["slot"] in new:
            s["team"] = new[s["slot"]]
    m["flags"] = [f for f in m["flags"] if f["kind"] != "auto_assigned"]
    path.write_text(json.dumps(m))
    ap = OUT / event / f"{match}.assign.json"
    if ap.exists():  # keep a re-run consistent with the fix
        saved = json.loads(ap.read_text())
        saved.pop("_auto", None)
        ap.write_text(json.dumps({k: {a: b, b: a}.get(v, v) for k, v in saved.items()}))
    print(f"{path}: {a}={tb} {b}={ta}")
    return path


def _counts(sl) -> dict:
    return {"pollen": sum(1 for s in sl if s.ball == "pollen"), "nectar": sum(1 for s in sl if s.ball == "nectar")}


def _every(seq, dt):
    last = -1e9
    for t, b in seq:
        if t - last >= dt:
            last = t
            yield t, b

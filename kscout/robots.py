"""Robot identity: click-to-assign at the start, then keep <= 4 identities through track losses."""
import cv2
import numpy as np

from .game import SLOTS, slot_alliance

MIN_TRACK_S = 0.4  # shorter tracks are detector noise, never rebound


def _center(box):
    x1, y1, x2, y2 = box
    return (x1 + x2) / 2, (y1 + y2) / 2


def bind_tracks(tracks: dict, initial: dict, hints: dict):
    """tracks {id: [(t, box)]}, initial {id: slot}, hints {id: 'red'|'blue'}.

    A track that starts after a slot's track was lost is bound to the nearest lost slot of the
    same alliance (if the hint knows it). Returns ({slot: [(t, box)]}, flags).
    """
    # ponytail: nearest-same-alliance re-association; a Swap button in Match Review fixes misses
    bound = {tid: s for tid, s in initial.items() if tid in tracks}
    last = {}  # slot -> (t_end, box)
    for tid, s in bound.items():
        t, b = tracks[tid][-1]
        if s not in last or t > last[s][0]:
            last[s] = (t, b)
    flags = []
    for tid in sorted(tracks, key=lambda k: tracks[k][0][0]):
        if tid in bound:
            continue
        seq = tracks[tid]
        t0, b0 = seq[0]
        if seq[-1][0] - t0 < MIN_TRACK_S:
            continue
        lost = [s for s, (te, _) in last.items() if te < t0]
        if hints.get(tid):
            lost = [s for s in lost if slot_alliance(s) == hints[tid]] or lost
        if not lost:
            continue
        cx, cy = _center(b0)
        s = min(lost, key=lambda k: np.hypot(*np.subtract(_center(last[k][1]), (cx, cy))))
        flags.append({"t": round(t0, 2), "kind": "rebind", "slot": s, "track": tid,
                      "gap_s": round(t0 - last[s][0], 2),
                      "msg": f"{s} lost for {t0 - last[s][0]:.1f} s; re-attached by position. Check in review."})
        bound[tid] = s
        last[s] = seq[-1]
    out = {s: [] for s in SLOTS}
    for tid, s in bound.items():
        out[s] += tracks[tid]
    return {s: sorted(v, key=lambda p: p[0]) for s, v in out.items()}, flags


def alliance_hint(crop: np.ndarray) -> str | None:
    """Red/blue from the robot sign / bumper pixels in the box."""
    if crop.size == 0:
        return None
    hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    sat = (s > 120) & (v > 80)
    red = (((h < 10) | (h > 170)) & sat).mean()
    blue = ((h > 100) & (h < 130) & sat).mean()
    if max(red, blue) < 0.02:
        return None
    if red > 2 * blue:
        return "red"
    if blue > 2 * red:
        return "blue"
    return None


def assign_ui(frame: np.ndarray, boxes: dict, hints: dict, teams: dict) -> dict:
    """Click a box, press 1-4 for R1 R2 B1 B2. u = undo, Enter/q = done. Returns {track_id: slot}."""
    sel = {"id": None}
    mapping: dict = {}
    win = "assign: click robot, press 1-4 (R1 R2 B1 B2), u undo, Enter done"

    def on_mouse(ev, x, y, *_):
        if ev == cv2.EVENT_LBUTTONDOWN and boxes:
            sel["id"] = min(boxes, key=lambda k: np.hypot(*np.subtract(_center(boxes[k]), (x, y))))

    cv2.namedWindow(win, cv2.WINDOW_NORMAL)
    cv2.setMouseCallback(win, on_mouse)
    while True:
        img = frame.copy()
        for tid, (x1, y1, x2, y2) in boxes.items():
            slot = mapping.get(tid)
            col = (90, 85, 242) if (slot or "").startswith("R") else (255, 158, 59) if slot else (200, 200, 200)
            cv2.rectangle(img, (int(x1), int(y1)), (int(x2), int(y2)), col, 3 if tid == sel["id"] else 2)
            label = f"{slot} {teams.get(slot, '')}" if slot else f"#{tid} {hints.get(tid) or '?'}"
            cv2.putText(img, label, (int(x1), int(y1) - 8), cv2.FONT_HERSHEY_SIMPLEX, 0.8, col, 2)
        cv2.imshow(win, img)
        k = cv2.waitKey(30) & 0xFF
        if k in (13, ord("q")):
            break
        if k == ord("u") and mapping:
            mapping.popitem()
        if sel["id"] is not None and chr(k) in "1234":
            slot = SLOTS[int(chr(k)) - 1]
            mapping = {t: s for t, s in mapping.items() if s != slot}
            mapping[sel["id"]] = slot
    cv2.destroyWindow(win)
    return mapping

"""Robot identity: click-to-assign at the start, then keep <= 4 identities through track losses."""
import cv2
import numpy as np

from .game import SLOTS, slot_alliance

MIN_TRACK_S = 0.4  # shorter tracks are detector noise, never rebound
MIN_FILL_S = 2.0   # a slot nobody was assigned at the start takes the first track at least this long


def _center(box):
    x1, y1, x2, y2 = box
    return (x1 + x2) / 2, (y1 + y2) / 2


def bind_tracks(tracks: dict, initial: dict, hints: dict, fill=None):
    """tracks {id: [(t, box)]}, initial {id: slot}, hints {id: 'red'|'blue'}.

    A track that starts after a slot's track was lost is bound to the nearest lost slot of the
    same alliance (if the hint knows it). Returns ({slot: [(t, box)]}, flags).
    fill: slots allowed to late-fill (None = all); web jobs pass the tapped slots so an untapped slot stays empty.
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
        h = hints.get(tid)
        lost = [s for s, (te, _) in last.items() if te < t0]
        same = [s for s in lost if slot_alliance(s) == h] if h else lost
        empty = [s for s in SLOTS if s not in last and (fill is None or s in fill) and (not h or slot_alliance(s) == h)]
        lost = same or ([] if empty else lost)  # wrong-alliance rebind only if no same-alliance slot is free
        if not lost:  # nobody to re-attach to: maybe a robot that was never assigned at the start
            if empty and seq[-1][0] - t0 >= MIN_FILL_S:
                s = empty[0]
                flags.append({"t": round(t0, 2), "kind": "late_fill", "slot": s, "track": tid,
                              "msg": f"{s} wasn't assigned at the start; took a robot first seen at {t0:.1f} s. "
                                     "Check in review."})
                bound[tid] = s
                last[s] = seq[-1]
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


TAP_START_S = 1.0  # a tap targets a track seen within this long after AUTO start (robots are still)
TAP_GROW_PX = 40   # a tap this far outside a box still counts (fingers on a phone)


def assign_taps(tracks: dict, taps: list) -> tuple[dict, list]:
    """Web job taps [{slot, x, y}] on the t=0 frame -> ({track_id: slot}, [unmatched slots]).
    Each tap takes the nearest-centred free track whose earliest box (t <= TAP_START_S) contains it, grown by TAP_GROW_PX."""
    start = {}
    for tid, seq in tracks.items():
        early = [(abs(t), b) for t, b in seq if t <= TAP_START_S]
        if early:
            start[tid] = min(early)[1]
    initial, unmatched = {}, []
    for tap in taps:
        x, y, g = tap["x"], tap["y"], TAP_GROW_PX
        hits = [tid for tid, (x1, y1, x2, y2) in start.items()
                if tid not in initial and x1 - g <= x <= x2 + g and y1 - g <= y <= y2 + g]
        if hits:
            initial[min(hits, key=lambda k: np.hypot(*np.subtract(_center(start[k]), (x, y))))] = tap["slot"]
        else:
            unmatched.append(tap["slot"])
    return initial, unmatched


def auto_assign(boxes: dict, hints: dict) -> dict:
    """Headless stand-in for assign_ui: {track_id: slot} from the t≈2 s boxes.

    Bumper-colour hint picks the alliance (max 2 each); within an alliance, left-to-right image order
    gives slot 1 then 2. Unhinted boxes fill the remaining slots, leftmost -> red first (audience view).
    """
    # ponytail: R1/R2 order within an alliance is a guess; `kscout swap` fixes it in seconds
    order = sorted(boxes, key=lambda k: _center(boxes[k])[0])
    free = {"red": ["R1", "R2"], "blue": ["B1", "B2"]}
    out, rest = {}, []
    for tid in order:
        h = hints.get(tid)
        if h in free and free[h]:
            out[tid] = free[h].pop(0)
        else:
            rest.append(tid)
    left = free["red"] + free["blue"]
    for tid, slot in zip(rest, left):
        out[tid] = slot
    return out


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

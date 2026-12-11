"""Camera calibration: 4 field corners -> floor homography, plus hive crops and cell boxes.

Calibration JSON (written by the web Calibration screen, stored in Neon `camera.calib`,
cached at calib/<camera>.json):
{
  "camera": "phone1", "width": 1920, "height": 1080,
  "corners": [[x,y] x4],   # audience-left, audience-right, far-right, far-left (field 0,0 / 144,0 / 144,144 / 0,144)
  "hives": {"red":  {"crop": [x1,y1,x2,y2], "cells": [[x1,y1,x2,y2] up at t=0, [..] down at t=0]},
            "blue": {...}}
}
The homography is valid on the floor plane only: use it for robot box bottoms, never for balls in the air.
"""
import json
from pathlib import Path

import cv2
import numpy as np

from . import game

CALIB_DIR = Path("calib")
FIELD_CORNERS = np.array([[0, 0], [game.FIELD, 0], [game.FIELD, game.FIELD], [0, game.FIELD]], np.float32)


def homography(corners) -> np.ndarray:
    return cv2.getPerspectiveTransform(np.asarray(corners, np.float32), FIELD_CORNERS)


def image_to_field(H: np.ndarray, pts: np.ndarray) -> np.ndarray:
    return cv2.perspectiveTransform(np.asarray(pts, np.float64).reshape(-1, 1, 2), H).reshape(-1, 2)


def field_to_image(H: np.ndarray, pts: np.ndarray) -> np.ndarray:
    return image_to_field(np.linalg.inv(H), pts)


def validate(c: dict) -> dict:
    if len(c.get("corners", [])) != 4:
        raise SystemExit(f"calibration {c.get('camera')}: need 4 corners")
    for side in ("red", "blue"):
        h = c.get("hives", {}).get(side)
        if not h or len(h.get("crop", [])) != 4 or len(h.get("cells", [])) != 2:
            raise SystemExit(f"calibration {c.get('camera')}: {side} hive needs a crop and 2 cell boxes")
    return c


def load(camera: str) -> dict:
    """Neon first (the web screen writes there), local cache as fallback for no-Wi-Fi."""
    from . import db

    path = CALIB_DIR / f"{camera}.json"
    c = db.get_calib(camera)
    if c:
        CALIB_DIR.mkdir(exist_ok=True)
        path.write_text(json.dumps(c, indent=2))
    elif path.exists():
        c = json.loads(path.read_text())
    else:
        raise SystemExit(f"no calibration for camera '{camera}': run `kscout frame`, then calibrate in the web app")
    c = validate(c)
    c["H"] = homography(c["corners"])
    return c


def frame(video: Path, camera: str, t: float = 5.0) -> Path:
    """Grab a still for the web Calibration screen; uploads it when DATABASE_URL is set."""
    from . import db, video as vid

    img = vid.grab_frame(video, t)
    CALIB_DIR.mkdir(exist_ok=True)
    out = CALIB_DIR / f"{camera}.jpg"
    cv2.imwrite(str(out), img, [cv2.IMWRITE_JPEG_QUALITY, 88])
    h, w = img.shape[:2]
    if db.put_frame(camera, out.read_bytes(), w, h):
        print(f"uploaded {camera} frame ({w}x{h}); open /calibrate/{camera} in the web app")
    else:
        print(f"saved {out}; set DATABASE_URL to upload it for the web Calibration screen")
    return out


# --- Field mask: drop detections that can't be on the field (spec 011) ---
ROBOT_GROW = 6.0     # in: a robot's box bottom may sit just past the wall line (bumpers, box slop)
BALL_MARGIN_PX = 10  # a ball resting on the near wall line still counts


class FieldMask:
    """`poly`: the field grown by `grow_in`, in image px (may run past the frame).
    `floor_bottom[x]`: lowest image row with field in column x, -1 if none. A flying ball's floor projection
    means nothing, but anything over the field has field somewhere below it in the same column."""

    def __init__(self, H: np.ndarray, w: int, h: int, grow_in: float = ROBOT_GROW):
        g = grow_in
        corners = np.array([[-g, -g], [game.FIELD + g, -g], [game.FIELD + g, game.FIELD + g], [-g, game.FIELD + g]])
        self.H = H
        self.poly = np.round(field_to_image(H, corners)).astype(np.int32)
        m = np.zeros((h, w), np.uint8)
        cv2.fillPoly(m, [self.poly], 1)
        rows = np.arange(h)[:, None]
        self.floor_bottom = np.where(m.any(0), (m * rows).max(0), -1).astype(np.int32)

    def robot_ok(self, box) -> bool:
        x1, _, x2, y2 = box
        fx, fy = image_to_field(self.H, np.array([[(x1 + x2) / 2, y2]]))[0]
        return -ROBOT_GROW <= fx <= game.FIELD + ROBOT_GROW and -ROBOT_GROW <= fy <= game.FIELD + ROBOT_GROW

    def ball_ok(self, x: float, y: float) -> bool:
        xi = int(x)
        return 0 <= xi < len(self.floor_bottom) and y <= self.floor_bottom[xi] + BALL_MARGIN_PX


def field_visible(H: np.ndarray, w: int, h: int) -> float:
    """Share of the field floor (1-inch grid) that lands inside the frame, in front of the camera."""
    g = np.arange(0.5, game.FIELD, 1.0)
    pts = np.stack(np.meshgrid(g, g), -1).reshape(-1, 2)
    Hi = np.linalg.inv(H)
    p = np.c_[pts, np.ones(len(pts))] @ Hi.T
    front = np.sign(p[:, 2]) == np.sign(Hi[2, 2])  # same side as the (0,0) corner, which was clicked so is in view
    xy = p[:, :2] / p[:, 2:3]
    inside = front & (xy[:, 0] >= 0) & (xy[:, 0] < w) & (xy[:, 1] >= 0) & (xy[:, 1] < h)
    return round(float(inside.mean()), 3)

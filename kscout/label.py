"""prelabel / dataset / train: get a 4-class detector (robot, pollen, red_nectar, blue_nectar)."""
import json
import random
import shutil
from pathlib import Path

from . import game

# YOLO-World prompt per class (index = class id).
# "robot" finds ~0 FTC robots in YOLO-World; "toy car" boxes most of them (tested on Berkeley QT footage).
PROMPTS = ["toy car", "yellow ball", "red ball", "blue ball"]


def prelabel(frames: Path = Path("data/frames"), out: Path = Path("data/prelabel.json"),
             model: Path | None = None, conf: float | None = None) -> None:
    """Boxes -> Label Studio import JSON (predictions the labeler just fixes).
    No `model`: YOLO-World with PROMPTS. With `model` (e.g. models/round3.pt): its classes, matched to ours by name."""
    from ultralytics import YOLO, YOLOWorld

    data_root = frames.resolve().parent
    while data_root.name != "data":  # Label Studio local-files storage is rooted at the repo's data/ dir
        if data_root == data_root.parent:
            raise SystemExit(f"{frames} must be inside data/ so Label Studio can serve it")
        data_root = data_root.parent
    if model is None:
        m, version, conf = YOLOWorld("yolov8s-worldv2.pt"), "yolo-world", 0.05 if conf is None else conf
        m.set_classes(PROMPTS)
        cls = {i: c for i, c in enumerate(game.CLASSES)}
    else:
        m, version, conf = YOLO(str(model)), model.stem, 0.25 if conf is None else conf
        cls = {i: n for i, n in m.names.items() if n in game.CLASSES}
    tasks = []
    imgs = sorted(frames.glob("*.jpg"))
    for img in imgs:
        r = m.predict(str(img), conf=conf, imgsz=1280, verbose=False)[0]
        h, w = r.orig_shape
        results = []
        for (x1, y1, x2, y2), c, s in zip(r.boxes.xyxy.tolist(), r.boxes.cls.tolist(), r.boxes.conf.tolist()):
            if int(c) not in cls:
                continue
            results.append({
                "from_name": "label", "to_name": "image", "type": "rectanglelabels", "score": s,
                "original_width": w, "original_height": h,
                "value": {"x": 100 * x1 / w, "y": 100 * y1 / h, "width": 100 * (x2 - x1) / w,
                          "height": 100 * (y2 - y1) / h, "rectanglelabels": [cls[int(c)]]},
            })
        tasks.append({"data": {"image": f"/data/local-files/?d={img.resolve().relative_to(data_root)}"},
                      "predictions": [{"model_version": version, "result": results}]})
    out.write_text(json.dumps(tasks))
    print(f"{len(tasks)} tasks ({sum(len(t['predictions'][0]['result']) for t in tasks)} boxes, {version}) -> {out}")


def add_dataset(src: Path, mapping: dict[str, str], dst: Path = Path("data/dataset"),
                val_frac: float = 0.15, seed: int = 0) -> None:
    """Merge a YOLO-format export (Label Studio, Roboflow) into data/dataset with class remap.

    `mapping` maps source class names -> ours; unmapped source classes are dropped.
    Source layout: either images/ + labels/ (+ classes.txt) or Roboflow train|valid|test/{images,labels} + data.yaml.
    """
    names = _source_names(src)
    remap = {i: game.CLASSES.index(mapping[n]) for i, n in enumerate(names) if n in mapping}
    if not remap:
        raise SystemExit(f"no source classes mapped; source has {names}")
    rng = random.Random(seed)
    n = 0
    for img in sorted(p for p in src.rglob("*") if p.suffix.lower() in (".jpg", ".jpeg", ".png")):
        lbl = Path(str(img.parent).replace("images", "labels")) / (img.stem + ".txt")
        lines = []
        if lbl.exists():
            for line in lbl.read_text().splitlines():
                parts = line.split()
                if parts and int(parts[0]) in remap:
                    lines.append(" ".join([str(remap[int(parts[0])])] + parts[1:5]))
        split = "val" if rng.random() < val_frac else "train"
        name = f"{src.name}_{img.parent.parent.name}_{img.stem}{img.suffix}"
        for sub in ("images", "labels"):
            (dst / sub / split).mkdir(parents=True, exist_ok=True)
        shutil.copy(img, dst / "images" / split / name)
        (dst / "labels" / split / (Path(name).stem + ".txt")).write_text("\n".join(lines))
        n += 1
    (dst / "data.yaml").write_text(
        f"path: {dst.resolve()}\ntrain: images/train\nval: images/val\nnames:\n"
        + "".join(f"  {i}: {c}\n" for i, c in enumerate(game.CLASSES)))
    print(f"added {n} images from {src} -> {dst}")


def _source_names(src: Path) -> list[str]:
    if (src / "classes.txt").exists():
        return (src / "classes.txt").read_text().split()
    import yaml  # ultralytics dependency

    y = yaml.safe_load((src / "data.yaml").read_text())
    names = y["names"]
    return list(names.values()) if isinstance(names, dict) else list(names)


def train(data: Path = Path("data/dataset/data.yaml"), base: str = "yolo11s.pt", epochs: int = 80,
          imgsz: int = 1280, out: Path = Path("models/kscout.pt"), batch: int = 8, workers: int = 8) -> None:
    import os

    os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")
    from ultralytics import YOLO

    # amp=False: MPS AMP is flaky. imgsz 1280: balls are ~5-15 px in a full-field view.
    r = YOLO(base).train(data=str(data), epochs=epochs, imgsz=imgsz, batch=batch, workers=workers, device="mps",
                         amp=False, project="runs", name="kscout", exist_ok=True, patience=20)
    out.parent.mkdir(exist_ok=True)
    shutil.copy(Path(r.save_dir) / "weights" / "best.pt", out)
    print(out)


# --- Label Studio round-trip (model-assisted labeling) ---
LS_URL = "http://localhost:8080"


def _ls():
    """Session-auth client (LS 1.23 disables legacy tokens). Creds: LS_EMAIL / LS_PASSWORD env."""
    import os
    import re

    import requests

    s = requests.Session()
    page = s.get(f"{LS_URL}/user/login/").text
    tok = re.search(r'name="csrfmiddlewaretoken" value="([^"]+)"', page).group(1)
    s.post(f"{LS_URL}/user/login/", data={"csrfmiddlewaretoken": tok,
           "email": os.environ.get("LS_EMAIL", "scout@kalipscout.local"),
           "password": os.environ.get("LS_PASSWORD", "kscout-label")}, headers={"Referer": f"{LS_URL}/user/login/"})
    s.headers.update({"X-CSRFToken": s.cookies["csrftoken"], "Referer": LS_URL})
    return s


def _ls_tasks(s, project: int) -> list[dict]:
    r = s.get(f"{LS_URL}/api/tasks", params={"project": project, "page_size": 100000, "fields": "all"})
    r.raise_for_status()
    return r.json()["tasks"]


def _ls_img(task: dict, root: Path = Path("data")) -> Path:
    return root / task["data"]["image"].split("?d=", 1)[1]


def ls_pull(project: int = 1, out: Path = Path("data/ls")) -> None:
    """Submitted annotations only -> YOLO layout at `out` (feed to `kscout dataset`). Unlabeled frames are skipped
    so they can't teach the model that robots/balls are background."""
    shutil.rmtree(out, ignore_errors=True)
    (out / "images").mkdir(parents=True)
    (out / "labels").mkdir()
    (out / "classes.txt").write_text("\n".join(game.CLASSES))
    n = 0
    for t in _ls_tasks(_ls(), project):
        anns = [a for a in t.get("annotations", []) if not a.get("was_cancelled")]
        if not anns:
            continue
        img = _ls_img(t)
        lines = []
        for r in anns[-1]["result"]:
            v = r.get("value", {})
            if r.get("type") != "rectanglelabels" or v["rectanglelabels"][0] not in game.CLASSES:
                continue
            x, y, w, h = (max(0.0, min(100.0, v[k])) / 100 for k in ("x", "y", "width", "height"))
            w, h = min(w, 1 - x), min(h, 1 - y)  # clip boxes dragged past the frame edge
            lines.append(f"{game.CLASSES.index(v['rectanglelabels'][0])} {x + w / 2:.6f} {y + h / 2:.6f} {w:.6f} {h:.6f}")
        shutil.copy(img, out / "images" / img.name)
        (out / "labels" / (img.stem + ".txt")).write_text("\n".join(lines))
        n += 1
    print(f"{n} labeled frames -> {out}")


def ls_push(model: Path = Path("models/kscout.pt"), project: int = 1, conf: float = 0.25) -> None:
    """Predict with our fine-tuned model on still-unlabeled tasks and attach as predictions (version = model stem).
    Submitted annotations are never touched."""
    from ultralytics import YOLO

    s, m, ver = _ls(), YOLO(str(model)), model.stem
    todo = [t for t in _ls_tasks(s, project) if not t.get("annotations")
            and ver not in {p.get("model_version") for p in t.get("predictions", [])}]  # re-runnable
    for t in todo:
        r = m.predict(str(_ls_img(t)), conf=conf, imgsz=1280, device="mps", verbose=False)[0]
        h, w = r.orig_shape
        res = [{"from_name": "label", "to_name": "image", "type": "rectanglelabels", "score": sc,
                "original_width": w, "original_height": h,
                "value": {"x": 100 * x1 / w, "y": 100 * y1 / h, "width": 100 * (x2 - x1) / w,
                          "height": 100 * (y2 - y1) / h, "rectanglelabels": [m.names[int(c)]]}}
               for (x1, y1, x2, y2), c, sc in zip(r.boxes.xyxy.tolist(), r.boxes.cls.tolist(), r.boxes.conf.tolist())]
        s.post(f"{LS_URL}/api/predictions/", json={"task": t["id"], "result": res, "model_version": ver}).raise_for_status()
    # Make the labeling UI pre-load this version instead of the YOLO-World one.
    s.patch(f"{LS_URL}/api/projects/{project}/", json={"model_version": ver}).raise_for_status()
    print(f"{len(todo)} unlabeled tasks got '{ver}' predictions")

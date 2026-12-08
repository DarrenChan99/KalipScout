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
             conf: float = 0.05) -> None:
    """YOLO-World boxes -> Label Studio import JSON (predictions the labeler just fixes)."""
    from ultralytics import YOLOWorld

    model = YOLOWorld("yolov8s-worldv2.pt")
    model.set_classes(PROMPTS)
    tasks = []
    imgs = sorted(frames.glob("*.jpg"))
    for img in imgs:
        r = model.predict(str(img), conf=conf, imgsz=1280, verbose=False)[0]
        h, w = r.orig_shape
        results = []
        for (x1, y1, x2, y2), c, s in zip(r.boxes.xyxy.tolist(), r.boxes.cls.tolist(), r.boxes.conf.tolist()):
            results.append({
                "from_name": "label", "to_name": "image", "type": "rectanglelabels", "score": s,
                "original_width": w, "original_height": h,
                "value": {"x": 100 * x1 / w, "y": 100 * y1 / h, "width": 100 * (x2 - x1) / w,
                          "height": 100 * (y2 - y1) / h, "rectanglelabels": [game.CLASSES[int(c)]]},
            })
        # Served by Label Studio local-files storage rooted at the repo's data/ dir.
        tasks.append({"data": {"image": f"/data/local-files/?d={img.relative_to(frames.parent)}"},
                      "predictions": [{"model_version": "yolo-world", "result": results}]})
    out.write_text(json.dumps(tasks))
    print(f"{len(tasks)} tasks -> {out}")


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
          imgsz: int = 1280, out: Path = Path("models/kscout.pt")) -> None:
    import os

    os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")
    from ultralytics import YOLO

    # amp=False: MPS AMP is flaky. imgsz 1280: balls are ~5-15 px in a full-field view.
    r = YOLO(base).train(data=str(data), epochs=epochs, imgsz=imgsz, batch=8, device="mps", amp=False,
                         project="runs", name="kscout", exist_ok=True, patience=20)
    out.parent.mkdir(exist_ok=True)
    shutil.copy(Path(r.save_dir) / "weights" / "best.pt", out)
    print(out)

"""kscout <command>. See README.md for the event-day workflow."""
import argparse
import json
from pathlib import Path


def main(argv=None):
    p = argparse.ArgumentParser(prog="kscout")
    sub = p.add_subparsers(dest="cmd", required=True)

    a = sub.add_parser("fetch", help="download a YouTube video to data/videos")
    a.add_argument("url")

    a = sub.add_parser("cut", help="cut one match (re-encoded, constant fps) to data/matches/<event>/<match>.mp4")
    a.add_argument("video", type=Path)
    a.add_argument("--start", required=True, help="AUTO start in the source video, HH:MM:SS(.s)")
    a.add_argument("--event", required=True)
    a.add_argument("--match", required=True, help="e.g. Q12")
    a.add_argument("--fps", type=int, default=60)

    a = sub.add_parser("sample", help="evenly spaced frames for labeling -> data/frames")
    a.add_argument("videos", type=Path, nargs="+")
    a.add_argument("--n", type=int, default=400)
    a.add_argument("--out", type=Path, default=Path("data/frames"))
    a.add_argument("--shots", action="store_true", help="frames around ball flights (launch, mid-air, arrival)")
    a.add_argument("--model", type=Path, default=Path("models/round3.pt"), help="detector for --shots")

    a = sub.add_parser("prelabel", help="boxes for a frames dir -> Label Studio import JSON (YOLO-World unless --model)")
    a.add_argument("--model", type=Path, help="e.g. models/round3.pt; default: YOLO-World prompts")
    a.add_argument("--frames", type=Path, default=Path("data/frames"))
    a.add_argument("--out", type=Path, default=Path("data/prelabel.json"))
    a.add_argument("--conf", type=float, help="default 0.05 YOLO-World, 0.25 with --model")

    a = sub.add_parser("dataset", help="merge a YOLO export (Label Studio / Roboflow) into data/dataset")
    a.add_argument("src", type=Path)
    a.add_argument("--map", required=True,
                   help="source=ours pairs, e.g. 'Pollen=pollen,Red=red_nectar,Blue=blue_nectar,robot=robot'")

    a = sub.add_parser("train", help="fine-tune the 4-class detector -> models/kscout.pt")
    a.add_argument("--epochs", type=int, default=80)
    a.add_argument("--base", default="yolo11s.pt")
    a.add_argument("--imgsz", type=int, default=1280)
    a.add_argument("--batch", type=int, default=8, help="4 on a 16GB Mac")
    a.add_argument("--workers", type=int, default=8, help="2 keeps the machine usable")
    a.add_argument("--out", type=Path, default=Path("models/kscout.pt"))

    a = sub.add_parser("ls-pull", help="submitted Label Studio annotations -> data/ls (YOLO layout)")
    a.add_argument("--project", type=int, default=1)

    a = sub.add_parser("ls-push", help="fine-tuned model predictions -> unlabeled Label Studio tasks")
    a.add_argument("--model", type=Path, default=Path("models/kscout.pt"))
    a.add_argument("--project", type=int, default=1)

    a = sub.add_parser("frame", help="grab a still for the web Calibration screen (uploads if DATABASE_URL)")
    a.add_argument("video", type=Path)
    a.add_argument("--camera", required=True)
    a.add_argument("--t", type=float, default=5.0)

    a = sub.add_parser("process", help="track robots, balls, tips -> out/<event>/<match>.json")
    a.add_argument("video", type=Path)
    a.add_argument("--camera", required=True)
    a.add_argument("--teams", required=True, help="R1,R2,B1,B2 team numbers")
    a.add_argument("--event", help="default: parent dir of the video")
    a.add_argument("--match", help="default: video file name")
    a.add_argument("--model", type=Path, default=Path("models/kscout.pt"))
    a.add_argument("--offset", type=float, help="seconds into the video where AUTO starts (default: sidecar)")
    a.add_argument("--reassign", action="store_true", help="redo click-to-assign")
    a.add_argument("--debug", action="store_true", help="also write out/<event>/<match>.debug.mp4 with detections")
    a.add_argument("--auto", action="store_true", help="assign robots by bumper colour + left-to-right (no window)")
    a.add_argument("--taps", help='JSON [{"slot":"R1","x":..,"y":..}] on the t=0 frame (what the web job sends)')

    a = sub.add_parser("swap", help="swap the teams in two same-alliance slots of a processed match, then sync")
    a.add_argument("event")
    a.add_argument("match")
    a.add_argument("a", help="slot, e.g. R1")
    a.add_argument("b", help="slot, e.g. R2")

    a = sub.add_parser("worker", help="run Record-page jobs from the web (download, cut, process, sync, video)")
    a.add_argument("--once", action="store_true", help="handle at most one job, then exit")
    a.add_argument("--poll", type=float, default=5.0)
    a.add_argument("--idle-poll", type=float, default=600, help="poll interval after 20 min with no job (Neon can sleep)")
    a.add_argument("--model", type=Path, help="default: models/kscout.pt, else the newest models/*.pt")

    sub.add_parser("migrate", help="apply db/schema.sql to DATABASE_URL")
    sub.add_parser("sync", help="upsert out/**.json to DATABASE_URL")

    a = sub.add_parser("score", help="compare a processed match with hand ground truth")
    a.add_argument("out", type=Path)
    a.add_argument("gt", type=Path)

    x = p.parse_args(argv)
    if x.cmd == "fetch":
        from .video import fetch
        fetch(x.url)
    elif x.cmd == "cut":
        from .video import cut
        cut(x.video, x.start, x.event, x.match, x.fps)
    elif x.cmd == "sample":
        if x.shots:
            from .label import sample_shots
            sample_shots(x.videos, x.model, x.out, x.n)
        else:
            from .video import sample
            sample(x.videos, x.n, x.out)
    elif x.cmd == "prelabel":
        from .label import prelabel
        prelabel(x.frames, x.out, x.model, x.conf)
    elif x.cmd == "dataset":
        from .label import add_dataset
        add_dataset(x.src, dict(kv.split("=", 1) for kv in x.map.split(",")))
    elif x.cmd == "train":
        from .label import train
        train(base=x.base, epochs=x.epochs, imgsz=x.imgsz, out=x.out, batch=x.batch, workers=x.workers)
    elif x.cmd == "ls-pull":
        from .label import ls_pull
        ls_pull(x.project)
    elif x.cmd == "ls-push":
        from .label import ls_push
        ls_push(x.model, x.project)
    elif x.cmd == "frame":
        from .calib import frame
        frame(x.video, x.camera, x.t)
    elif x.cmd == "process":
        from .process import run
        teams = x.teams.split(",")
        if len(teams) != 4:
            raise SystemExit("--teams needs 4 numbers: R1,R2,B1,B2")
        run(x.video, x.camera, teams, x.event or x.video.parent.name, x.match or x.video.stem, x.model,
            reassign=x.reassign, debug=x.debug, offset=x.offset, auto=x.auto,
            taps=json.loads(x.taps) if x.taps else None)
    elif x.cmd == "swap":
        from .db import _url, sync
        from .process import swap
        swap(x.event, x.match, x.a, x.b)
        if _url():
            sync()
    elif x.cmd == "worker":
        from .worker import run
        run(once=x.once, poll=x.poll, model=x.model, idle_poll=x.idle_poll)
    elif x.cmd == "migrate":
        from .db import migrate
        migrate()
    elif x.cmd == "sync":
        from .db import sync
        sync()
    elif x.cmd == "score":
        from .score import report
        report(x.out, x.gt)


if __name__ == "__main__":
    main()

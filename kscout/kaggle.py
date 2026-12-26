"""The heavy stages of many matches at once on Kaggle's free GPUs (two T4, 30 hours a week), with Colab as the backup.
Needs the `kaggle` command and a token: uv tool install kaggle, then ~/.kaggle/access_token.

Kaggle runs batches: videos go up as a private dataset, a private script works them off, and the files come back when it
ends. What was sent is on disk, so after a restart the running or finished batch is picked up, not sent again."""
import base64
import fcntl
import io
import json
import os
import re
import shutil
import subprocess
import tarfile
import time
from pathlib import Path

import numpy as np

from . import cloud
from .detect import weights

HOME = Path.home() / ".kalipscout-work" / "kaggle" / "batches"
HERE = Path(__file__).resolve().parent
MOST = 12            # matches in one batch: far inside Kaggle's 12 hours, and one lost batch is not a lost day
TRIES = 2            # batches that may lose a match before Colab gets it
HOURS = 0.1          # GPU hours to have left per match before sending; six took 0.3 together
STAGE_S = 2400       # one stage of one match may take this long
WAIT_S = 120.0       # between looks at a batch
QUEUE_S = 2 * 3600   # a batch that has not started by then is taken back
AWAY_S = 6 * 3600    # with the hours used up, everything goes to Colab for this long
FILES = ("boxes", "field", "numbers")


class Sent(cloud.Busy):
    """This match waits for its batch. The others in the queue can go on."""


def available() -> bool:
    return shutil.which("kaggle") is not None


def _kaggle(*args, wait=300) -> str:
    try:
        r = subprocess.run(["kaggle", *map(str, args)], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=wait)
    except subprocess.TimeoutExpired as e:
        raise cloud.Lost(f"kaggle {args[0]} {args[1]} took over {wait} s") from e
    if r.returncode:
        raise cloud.Lost((r.stdout + r.stderr).strip()[-800:])
    return r.stdout


def _user() -> str:
    return re.search(r"username: (\S+)", _kaggle("config", "view")).group(1)


_lock = None
_colab_helped = False


def _load() -> dict:
    """{"batch": what is there now, "jobs": {boxes file: job}, "away": no Kaggle until}. One process at a time."""
    global _lock
    HOME.mkdir(parents=True, exist_ok=True)
    if _lock is None:
        f = open(HOME / "lock", "w")  # held until this process ends
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as e:
            raise cloud.Busy("Another run is using Kaggle.") from e
        _lock = f
    f = HOME / "state.json"
    return json.loads(f.read_text()) if f.exists() else {"batch": None, "jobs": {}, "away": 0}


def _save(s):
    tmp = HOME / "state.tmp"
    tmp.write_text(json.dumps(s, indent=1))
    tmp.replace(HOME / "state.json")


def run(video, start, det, num, model, say=lambda stage, share: None, fld=None, corners=None):
    """Same call as cloud.run, but only puts the match on the list: raises Sent until step() has brought its files."""
    s = _load()
    old = s["jobs"].get(str(det), {})
    if old.get("error"):  # told once; asking again tries again
        del s["jobs"][str(det)]
        _save(s)
        raise RuntimeError(old["error"])
    why = "Kaggle’s free hours are used up" if time.time() < s["away"] else "Kaggle lost it twice" if old.get("tries", 0) >= TRIES else None
    if why:
        if not cloud.available():
            raise cloud.Busy(f"{why}, and Colab is not set up.")
        global _colab_helped
        _colab_helped = True
        cloud.run(video, start, det, num, model, lambda stage, share: say(f"{stage} (on Colab: {why})", share), fld=fld, corners=corners)
        s["jobs"].pop(str(det), None)
        return _save(s)
    if not old.get("sent"):
        s["jobs"][str(det)] = {"video": str(video), "start": float(start), "model": weights(model), "corners": corners, "tries": old.get("tries", 0),
                               "boxes": str(det), "numbers": str(num), "field": fld and str(fld), "sent": False}
        _save(s)
    raise Sent("Waiting for Kaggle")


def holds(folder) -> bool:
    """Is this match on Kaggle right now? Then there is nothing to do for it here."""
    return any(j["sent"] and Path(folder) in Path(k).parents for k, j in _load()["jobs"].items())


def stop():
    """Kaggle stops by itself when a batch ends; only a Colab computer that had to help is given back."""
    if _colab_helped:
        cloud.stop()


def step() -> str:
    """Sends what waits, or looks after the batch that is there. Returns how it stands, for people; "" = nothing there."""
    s = _load()
    try:
        if s["batch"] and not s["batch"]["pushed"]:
            return _push(s)
        if s["batch"]:
            at, n, age = _status(s["batch"]), len(s["batch"]["jobs"]), time.time() - s["batch"]["at"]
            if at == "gone" and age < 600:  # just sent: Kaggle may not list it yet
                at = "queued"
            if at == "queued" and age > QUEUE_S:
                at = "gone"
            if at in ("queued", "running"):
                return f"{'Waiting for a free Kaggle computer' if at == 'queued' else 'Running on Kaggle'} ({n} in this batch, sent {age / 60:.0f} min ago)"
            _collect(s, at)
        todo = [k for k, j in s["jobs"].items() if not j["sent"] and not j.get("error") and j["tries"] < TRIES][:MOST]
        return _send(s, todo) if todo else ""
    except cloud.Lost as e:  # no network, or Kaggle is down: the next step tries again
        print("Kaggle:", e, flush=True)
        return "Kaggle does not answer, trying again"


def _status(b) -> str:
    """queued, running, complete, error or gone."""
    try:
        text = _kaggle("kernels", "status", b["ref"])
    except cloud.Lost as e:
        if re.search(r"40[34]|not found|cannot access", str(e), re.I):
            return "gone"
        raise
    at = re.search(r'status "(?:KernelWorkerStatus\.)?(\w+)"', text).group(1).lower()
    return {"new_script": "queued"}.get(at, at if at in ("queued", "running", "complete") else "error")


def _hours() -> float:
    rows = json.loads(_kaggle("quota", "--format", "json"))
    return next((float(r["remaining"].rstrip("h")) for r in rows if r["resource"] == "GPU"), 0.0)


def _send(s, todo) -> str:
    if _hours() < HOURS * len(todo):
        s["away"] = time.time() + AWAY_S
        s["jobs"] = {k: j for k, j in s["jobs"].items() if k not in todo}
        _save(s)
        print("Kaggle’s free GPU hours for this week are used up. The matches go to Colab.", flush=True)
        return ""
    if s.get("loose"):  # we were stopped in the middle of an upload
        _clean(None, s.pop("loose"))
    name, user = f"kscout-{int(time.time())}", _user()
    ref, data, up = f"{user}/{name}-run", f"{user}/{name}", HOME / name  # one name for both is refused (409)
    shutil.rmtree(up, ignore_errors=True)
    (up / "data").mkdir(parents=True), (up / "code").mkdir()
    there, jobs = {}, {}
    for i, k in enumerate(todo):
        j = s["jobs"][k]
        for f in (j["video"], *weights(j["model"])):  # links, not copies; the same file goes up once
            if f not in there:
                there[f] = f"{'v' if f == j['video'] else 'm'}{len(there)}{Path(f).suffix or '.mp4'}"
                (up / "data" / there[f]).symlink_to(Path(f).resolve())
        jobs[f"j{i}"] = {"video": there[j["video"]], "models": [there[f] for f in weights(j["model"])], "start": j["start"], "corners": j["corners"],
                         "field": bool(j["field"]) and not Path(j["field"]).exists(), "boxes": not Path(k).exists()}
    (up / "data" / "dataset-metadata.json").write_text(json.dumps({"title": name, "id": data, "licenses": [{"name": "other"}], "isPrivate": True}))
    code = io.BytesIO()
    with tarfile.open(fileobj=code, mode="w:xz") as t:
        for f in sorted([*HERE.glob("*.py"), *HERE.glob("*.npz")]):
            t.add(f, f"kscout/{f.name}")
    (up / "code" / "work.py").write_text(WORK.replace("JOBS_HERE", repr(json.dumps(jobs))).replace("CODE_HERE", repr(base64.b85encode(code.getvalue()).decode()))
                                         .replace("STAGE_S", str(STAGE_S)))
    (up / "code" / "kernel-metadata.json").write_text(json.dumps({
        "id": ref, "title": f"{name}-run", "code_file": "work.py", "language": "python", "kernel_type": "script", "is_private": True, "enable_gpu": True,
        "enable_internet": True, "dataset_sources": [data], "competition_sources": [], "kernel_sources": []}))
    s["loose"] = data
    _save(s)
    try:
        size = sum(Path(f).stat().st_size for f in there)
        _kaggle("datasets", "create", "-p", up / "data", "-q", "-t", wait=600 + size // 200_000)  # private unless told otherwise
        t0 = time.monotonic()
        while "ready" not in _dataset_state(data):
            if time.monotonic() - t0 > 1200:
                raise cloud.Lost("the videos never became ready there")
            time.sleep(5)
        # On disk before the push: whatever stops us now, the next start goes on from here.
        for k in todo:
            s["jobs"][k] |= {"sent": True, "tries": s["jobs"][k]["tries"] + 1}
        s["batch"] = {"ref": ref, "data": data, "at": time.time(), "jobs": dict(zip(jobs, todo)), "pushed": False}
        del s["loose"]
        _save(s)
    except cloud.Lost:
        _clean(None, data)
        shutil.rmtree(up, ignore_errors=True)
        raise
    return _push(s)


def _push(s) -> str:
    """Starts the batch whose videos are there, once no other KalipScout run is on: Kaggle allows two GPU runs at a time, and
    the second is for the account's other projects. With both taken, it is asked again later."""
    b = s["batch"]
    up = HOME / b["data"].split("/")[1]
    if _status(b) == "gone":
        if _busy():
            return "Waiting for another KalipScout run on Kaggle to end"
        try:
            text = _kaggle("kernels", "push", "-p", up / "code", "--accelerator", "NvidiaTeslaT4")
            if "successfully pushed" not in text or "not valid dataset" in text:
                raise cloud.Lost(text.strip()[-300:])
        except cloud.Lost as e:
            if "session count" in str(e) and time.time() - b["at"] < QUEUE_S:
                return "Waiting for another Kaggle run of this account to end"
            print("Kaggle did not start the batch:", e, flush=True)
            _collect(s, "gone")
            return ""
    b |= {"pushed": True, "at": time.time()}
    _save(s)
    shutil.rmtree(up, ignore_errors=True)
    print(f"Kaggle: sent {len(b['jobs'])} matches as {b['ref']}", flush=True)
    return f"Waiting for a free Kaggle computer ({len(b['jobs'])} in this batch)"


def _busy() -> bool:
    refs = re.findall(r"^\S+?/kscout-[^,\s]+", _kaggle("kernels", "list", "--mine", "--sort-by", "dateRun", "-v"), re.M)
    return any(_status({"ref": ref}) in ("queued", "running") for ref in refs)


def _dataset_state(ref) -> str:
    try:
        return _kaggle("datasets", "status", ref)
    except cloud.Lost:  # not listed yet
        return ""


def _whole(path) -> bool:
    try:
        with np.load(path, allow_pickle=True) as z:  # reads every array, so a cut-off file shows here
            return bool([z[k] for k in z.files])
    except Exception:  # noqa: BLE001 - whatever is wrong with it, it is no result
        return False


def _collect(s, at):
    """Brings home every good file. A match without its files keeps its place, or gets its error; the rest are done."""
    b = s["batch"]
    down = HOME / b["ref"].split("/")[1]
    if at != "gone":
        down.mkdir(exist_ok=True)
        _kaggle("kernels", "output", b["ref"], "-p", down, "-o", "-q", "--page-size", 200, wait=1800)
    report = json.loads((down / "report.json").read_text()) if (down / "report.json").exists() else {}
    for n, k in b["jobs"].items():
        j, told = s["jobs"].get(k), report.get(n, {})
        if j is None:
            continue
        for what in FILES:
            f = down / f"{n}.{what}.npz"
            if j[what] and f.exists() and _whole(f):
                os.makedirs(Path(j[what]).parent, exist_ok=True)
                shutil.copy(f, j[what] + ".part")
                os.replace(j[what] + ".part", j[what])
        if Path(k).exists() and (not j["field"] or Path(j["field"]).exists()):
            del s["jobs"][k]
        elif told.get("error"):  # the match itself fails there, so sending it again would not help
            j |= {"sent": False, "error": told["error"]}
        else:
            j["sent"] = False
    if report:
        with open(HOME / "times.jsonl", "a") as f:
            f.write(json.dumps({"ref": b["ref"], "sent": b["at"], "back": time.time(), "report": report}) + "\n")
    print(f"Kaggle: {b['ref']} is back ({at})", flush=True)
    s["batch"] = None
    _save(s)
    shutil.rmtree(down, ignore_errors=True)
    shutil.rmtree(HOME / b["data"].split("/")[1], ignore_errors=True)
    _clean(b["ref"], b["data"])


def _clean(ref, data):
    """The videos must not pile up there."""
    for what, name in (("kernels", ref), ("datasets", data)):
        try:
            if name:
                _kaggle(what, "delete", name, "-y")
        except cloud.Lost as e:  # a batch that never started has left nothing, or an empty kernel
            print(f"Kaggle: could not delete {what} {name}: {e}", flush=True)


WORK = r'''
import base64, glob, io, json, os, queue, subprocess, sys, tarfile, threading, time
T0 = time.time()
JOBS, OUT, APP = json.loads(JOBS_HERE), "/kaggle/working", "/tmp/app"
tarfile.open(fileobj=io.BytesIO(base64.b85decode(CODE_HERE))).extractall(APP, filter="data")
IN = os.path.dirname(glob.glob("/kaggle/input/**/m*.pt", recursive=True)[0])
report, lock = {n: {"times": {}} for n in JOBS}, threading.Lock()
def note(n, **k):
    with lock:
        report[n].update(k)
        with open(OUT + "/report.tmp", "w") as f: json.dump(report, f)
        os.replace(OUT + "/report.tmp", OUT + "/report.json")
def stage(n, what, gpu, *args):
    """One stage in a process of its own. Its file appears in OUT only when it is whole."""
    t, part = time.time(), f"/tmp/{n}.{what}.npz"
    try:
        r = subprocess.run([sys.executable, "-m", *[part if a == "OUT" else str(a) for a in args]], cwd=APP, capture_output=True, text=True, timeout=STAGE_S,
                           env=os.environ | {"CUDA_VISIBLE_DEVICES": str(gpu)})
        bad = f"stopped with {r.returncode}: {r.stderr[-600:]}" if r.returncode else ""
    except subprocess.TimeoutExpired: bad = "took too long"
    if not bad: subprocess.run(["mv", part, f"{OUT}/{n}.{what}.npz"], check=True)
    report[n]["times"][what] = [round(t - T0), round(time.time() - T0)]
    note(n, **({("note" if what == "numbers" else "error"): f"{what}: {bad}"} if bad else {}))
    print(f"{time.time() - T0:6.0f} s  {n} {what} {time.time() - t:.0f} s {bad or 'ok'}", flush=True)
    return not bad
r = subprocess.run([sys.executable, "-m", "pip", "-q", "install", "ultralytics", "easyocr"], capture_output=True, text=True)
print(r.stderr[-300:])
# The 4 cores are the bottleneck, not the GPUs: about 620 s of processor time per match. One thread per process was no faster.
# Once, before several processes want the same downloads.
subprocess.run([sys.executable, "-c", "import torch, easyocr, ultralytics; torch.hub.load('facebookresearch/dinov2', 'dinov2_vits14', verbose=False); easyocr.Reader(['en'], verbose=False)"])
gpus = int(subprocess.run("nvidia-smi -L | wc -l", shell=True, capture_output=True, text=True).stdout)
print(f"{time.time() - T0:6.0f} s  ready: {gpus} GPUs, {os.cpu_count()} cores", flush=True)
boxes, fields = queue.Queue(), queue.Queue()
for n, j in JOBS.items():
    if j["boxes"]: boxes.put(n)
    if j["field"]: fields.put(n)
def work(q, gpu, do):
    while True:
        try: n = q.get_nowait()
        except queue.Empty: return
        j = JOBS[n]
        try: do(n, j, gpu, f"{IN}/{j['video']}")
        except Exception as e: note(n, error=repr(e))
def see(n, j, gpu, video):
    if stage(n, "boxes", gpu, "kscout.detect", video, "OUT", "--start", j["start"], "--model", *[f"{IN}/{m}" for m in j["models"]]):
        stage(n, "numbers", gpu, "kscout.plates", video, f"{OUT}/{n}.boxes.npz", "OUT")
def field(n, j, gpu, video):
    stage(n, "field", gpu, "kscout.cloud", video, j["start"], "OUT", json.dumps(j["corners"]))
threads = [threading.Thread(target=work, args=a) for g in range(max(gpus, 1)) for a in ((boxes, g, see), (fields, g, field))]
[t.start() for t in threads]
done = False
def watch():
    while not done:
        a = subprocess.run("nvidia-smi --query-gpu=utilization.gpu,memory.used --format=csv,noheader,nounits | tr '\n' ' '; cut -d' ' -f1 /proc/loadavg; free -m | awk 'NR==2{print $3}'", shell=True, capture_output=True, text=True).stdout.split()
        print(f"{time.time() - T0:6.0f} s  gpu/mem, load, ram: {' '.join(a)}", flush=True)
        time.sleep(30)
threading.Thread(target=watch, daemon=True).start()
[t.join() for t in threads]
done = True
print(f"{time.time() - T0:6.0f} s  all done", flush=True)
'''

"""The two GPU stages (robots and balls, team numbers) on a free Google Colab computer, so this one stays cool.
Needs the `colab` command, signed in once: uv tool install google-colab-cli && colab new && colab stop

Google may take the computer back at any time. Then a new one is started, and the match begins its GPU stages again."""
import fcntl
import glob
import hashlib
import json
import os
import shutil
import subprocess
import tarfile
import tempfile
import time
from pathlib import Path

import numpy as np

NAME = "kscout"
HERE = Path(__file__).resolve().parent
PIECE = 50_000_000   # bytes per upload
POLL_S = 6.0
TRIES = 3
QUIET_S = 300.0      # no progress for this long = the computer is gone or stuck. Time this Mac sleeps does not count.


class Busy(Exception):
    """No free GPU right now. Worth trying again later."""


class Lost(Exception):
    """The computer stopped answering."""


def available() -> bool:
    return shutil.which("colab") is not None


def _colab(*args, wait=120):
    env = dict(os.environ)
    if "SSL_CERT_FILE" not in env:  # the tool's own Python may not know this Mac's certificates
        found = glob.glob(str(Path.home() / ".local/share/uv/tools/google-colab-cli/lib/python*/site-packages/certifi/cacert.pem"))
        env |= {"SSL_CERT_FILE": found[0]} if found else {}
    try:
        r = subprocess.run(["colab", *map(str, args)], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=wait, env=env)
    except subprocess.TimeoutExpired as e:
        raise Lost(f"colab {args[0]} took over {wait} s") from e
    if r.returncode and args[0] in ("upload", "download"):
        raise Lost((r.stdout + r.stderr).strip()[-300:])
    return r.stdout + r.stderr


def _python(code):
    """Run code there; it must print one line of JSON, which comes back."""
    with tempfile.NamedTemporaryFile("w", suffix=".py") as f:
        f.write(code), f.flush()
        text = _colab("exec", "-s", NAME, "-f", f.name)
    for line in reversed(text.splitlines()):
        if line.startswith("KSCOUT "):
            return json.loads(line[7:])
    raise Lost(text.strip()[-300:])


def _send(path, there):
    size = os.path.getsize(path)
    with open(path, "rb") as f, tempfile.TemporaryDirectory() as tmp:
        for i in range(0, max(size, 1), PIECE):
            part = Path(tmp) / "part"
            part.write_bytes(f.read(PIECE))
            _colab("upload", "-s", NAME, part, "/content/part", wait=300)
            now = _python(f"""
import os, json
with open({there!r}, {'wb' if i == 0 else 'ab'!r}) as f: f.write(open('/content/part', 'rb').read())
os.remove('/content/part'); print('KSCOUT', json.dumps(os.path.getsize({there!r})))""")
            if now != min(i + PIECE, size):
                raise Lost(f"{there}: {now} of {size} bytes arrived")


def _fetch(there, path):
    part = Path(path).with_suffix(".part")
    part.unlink(missing_ok=True)
    text = _colab("download", "-s", NAME, there, part, wait=300)
    try:
        with np.load(part) as z:  # reads every array, so a cut-off file shows here and not in the next run
            [z[k] for k in z.files]
    except Exception as e:
        part.unlink(missing_ok=True)
        raise Lost(f"{there} did not arrive whole: {text.strip()[-200:]}") from e
    part.replace(path)


def _ready(model, gpu, say):
    """A computer with this version of the code and the model on it."""
    files = sorted([*HERE.glob("*.py"), *HERE.glob("*.npz"), Path(model)])
    version = hashlib.sha256(b"".join(f.read_bytes() for f in files)).hexdigest()[:16]
    look = "import os, json; print('KSCOUT', json.dumps(open('/content/version').read() if os.path.exists('/content/version') else ''))"
    if f"[{NAME}]" in _colab("sessions"):
        try:
            if _python(look) == version:
                return
        except Lost:
            stop()
    if f"[{NAME}]" not in _colab("sessions"):
        say("Starting a cloud computer", 0.2)
        text = _colab("new", "-s", NAME, *(("--gpu", gpu) if gpu else ()), wait=300)
        if "READY" not in text:
            raise Busy("No free cloud GPU right now.")
    say("Setting up the cloud computer", 0.22)
    with tempfile.TemporaryDirectory() as tmp:
        with tarfile.open(Path(tmp) / "code.tar", "w", dereference=True) as t:  # the model may be a link
            for f in files:
                t.add(f, "model.pt" if f == Path(model) else f"kscout/{f.name}")
        _send(Path(tmp) / "code.tar", "/content/code.tar")
    _python(f"""
import subprocess, json
subprocess.run('mkdir -p /content/app && tar xf /content/code.tar -C /content/app', shell=True, check=True)
subprocess.Popen('pip -q install ultralytics easyocr && echo {version} | tr -d "\\n" > /content/version', shell=True, start_new_session=True)
print('KSCOUT 0')""")
    t0 = time.monotonic()
    while _python(look) != version:
        if time.monotonic() - t0 > 600:
            raise Lost("setup did not finish")
        time.sleep(POLL_S)


WORK = """
import json, os, subprocess, sys, traceback
sys.path.insert(0, '/content/app')
def say(**k):
    with open('/content/now.tmp', 'w') as f: json.dump(k, f)
    os.replace('/content/now.tmp', '/content/now')
try:
    from kscout import detect
    detect.run('/content/video.mp4', '/content/boxes.npz', START, '/content/app/model.pt', SECONDS, progress=lambda s: say(share=s))
    say(share=1.0, reading=True)
    r = subprocess.run([sys.executable, '-m', 'kscout.plates', '/content/video.mp4', '/content/boxes.npz', '/content/numbers.npz'],
                       cwd='/content/app', capture_output=True, text=True)
    say(done=True, numbers=r.returncode == 0, note=r.stderr[-300:] if r.returncode else '')
except Exception:
    say(error=traceback.format_exc()[-600:])
"""


def _once(video, start, det, num, model, say, gpu, seconds):
    _ready(model, gpu, say)
    say("Sending the video", 0.25)
    _python("import os, json\nfor f in ('now', 'boxes.npz', 'numbers.npz', 'video.mp4'):\n"
            "    if os.path.exists('/content/' + f): os.remove('/content/' + f)\nprint('KSCOUT 0')")
    _send(video, "/content/video.mp4")
    work = WORK.replace("START", repr(float(start))).replace("SECONDS", repr(float(seconds)))
    _python(f"""
import subprocess, sys
open('/content/work.py', 'w').write({work!r})
subprocess.Popen([sys.executable, '/content/work.py'], stdout=open('/content/work.log', 'w'), stderr=subprocess.STDOUT, start_new_session=True)
print('KSCOUT 0')""")
    last, moved = None, time.monotonic()
    while True:
        time.sleep(POLL_S)
        try:
            now = _python("import os, json; print('KSCOUT', open('/content/now').read() if os.path.exists('/content/now') else '{}')")
        except Lost:  # a busy computer answers late; only a long silence means it is gone
            if time.monotonic() - moved > QUIET_S:
                raise
            continue
        if now != last:
            last, moved = now, time.monotonic()
        if now.get("error"):
            raise RuntimeError(now["error"])
        if now.get("done"):
            break
        if time.monotonic() - moved > QUIET_S:
            raise Lost("no progress")
        say("Reading team numbers" if now.get("reading") else "Finding robots and balls", 0.85 if now.get("reading") else 0.3 + 0.5 * now.get("share", 0))
    if now["numbers"]:
        _fetch("/content/numbers.npz", num)
    _fetch("/content/boxes.npz", det)


def run(video, start, det, num, model, say=lambda stage, share: None, gpu="T4", seconds=None):
    """Fills det (robots and balls) and num (team numbers)."""
    from .detect import MATCH_S
    with open(Path(tempfile.gettempdir()) / f"{NAME}-cloud.lock", "w") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as e:
            raise Busy("Another run is using the cloud computer.") from e
        for _ in range(TRIES):
            try:
                return _once(video, start, det, num, model, say, gpu, seconds or MATCH_S)
            except Lost as e:
                print("cloud computer lost:", e, flush=True)
                stop()
    raise Busy("The cloud computer kept disappearing.")


def stop():
    _colab("stop", "-s", NAME)

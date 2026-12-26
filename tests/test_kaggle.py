"""A batch on Kaggle: what was sent is found again, and one bad match costs only itself."""
import ast
import json

import numpy as np
import pytest

from kscout import cloud, kaggle


@pytest.fixture
def there(tmp_path, monkeypatch):
    """A Kaggle of our own: t["says"] is its answer about the batch, t["files"] what it gives back."""
    t = {"calls": [], "says": "KernelWorkerStatus.QUEUED", "files": {}, "hours": "30.00h", "full": False, "other": False, "there": False}

    def kaggle_(*args, wait=0):
        t["calls"].append(" ".join(map(str, args[:2])))
        if args[:2] == ("config", "view"):
            return "- username: someone"
        if args[0] == "quota":
            return json.dumps([{"resource": "GPU", "remaining": t["hours"]}])
        if args[:2] == ("datasets", "status"):
            return "ready"
        if args[:2] == ("kernels", "push"):
            if t["full"]:
                raise cloud.Lost("Kernel push error: Maximum batch GPU session count of 2 reached.")
            t["there"] = True
            return "Kernel version 1 successfully pushed."
        if args[:2] == ("kernels", "delete"):
            t["there"] = False
        if args[:2] == ("kernels", "list"):
            return "ref,title\nsomeone/other,x\n" + ("someone/kscout-cuts,x\n" if t["other"] else "")
        if args[2:] == ("someone/kscout-cuts",):
            return 'x has status "KernelWorkerStatus.RUNNING"'
        if args[:2] == ("kernels", "status"):
            if not t["there"]:
                raise cloud.Lost("404 Client Error: Not Found")
            return f'x has status "{t["says"]}"'
        if args[:2] == ("kernels", "output"):
            for name, data in t["files"].items():
                (args[4] / name).write_bytes(data)
        return ""
    monkeypatch.setattr(kaggle, "_kaggle", kaggle_)
    monkeypatch.setattr(kaggle, "HOME", tmp_path / "home")
    monkeypatch.setattr(kaggle, "_lock", object())
    (tmp_path / "m.pt").write_bytes(b"weights")
    return t


def ask(tmp_path, name, *models):
    (tmp_path / f"{name}.mp4").write_bytes(b"video")
    kaggle.run(tmp_path / f"{name}.mp4", 1.0, tmp_path / name / "boxes.npz", tmp_path / name / "numbers.npz", [tmp_path / "m.pt", *models], fld=tmp_path / name / "field.npz")


def npz(tmp_path):
    np.savez(tmp_path / "x.npz", a=[1])
    return (tmp_path / "x.npz").read_bytes()


def test_a_restart_finds_the_batch_and_one_bad_match_costs_only_itself(tmp_path, there):
    for n in "abc":
        with pytest.raises(kaggle.Sent):
            ask(tmp_path, n)
    kaggle.step()
    assert kaggle.holds(tmp_path / "a")
    with pytest.raises(kaggle.Sent):  # a restarted worker asks again
        ask(tmp_path, "a")
    assert kaggle.step().startswith("Waiting")
    there["says"] = "KernelWorkerStatus.RUNNING"
    assert kaggle.step().startswith("Running")
    assert there["calls"].count("kernels push") == 1

    good = npz(tmp_path)
    there |= {"says": "KernelWorkerStatus.COMPLETE", "files": {
        "j0.boxes.npz": good, "j0.field.npz": good, "j2.boxes.npz": good, "j2.field.npz": good[:40],
        "report.json": json.dumps({"j1": {"times": {}, "error": "boxes: broken video"}}).encode()}}
    kaggle.step()
    assert (tmp_path / "a/boxes.npz").exists() and (tmp_path / "a/field.npz").exists()
    with pytest.raises(RuntimeError, match="broken video"):
        ask(tmp_path, "b")
    assert not (tmp_path / "c/field.npz").exists() and kaggle.holds(tmp_path / "c")  # cut off: goes again
    assert there["calls"].count("kernels push") == 2 and there["calls"].count("datasets delete") == 1


def test_one_run_at_a_time_and_the_videos_go_up_once(tmp_path, there):
    there["full"] = True
    with pytest.raises(kaggle.Sent):
        ask(tmp_path, "a")
    assert [kaggle.step().split(" Kaggle")[0] for _ in range(2)] == ["Waiting for another"] * 2
    there |= {"full": False, "other": True}
    assert kaggle.step() == "Waiting for another KalipScout run on Kaggle to end"
    there["other"] = False
    assert kaggle.step().startswith("Waiting for a free")
    assert kaggle.holds(tmp_path / "a") and there["calls"].count("datasets create") == 1 and "datasets delete" not in there["calls"]


def test_without_hours_colab_does_it(tmp_path, there, monkeypatch):
    there["hours"], asked = "0.05h", []
    monkeypatch.setattr(cloud, "available", lambda: True)
    monkeypatch.setattr(cloud, "run", lambda *a, **k: asked.append(a[0]))
    with pytest.raises(kaggle.Sent):
        ask(tmp_path, "a")
    kaggle.step()
    ask(tmp_path, "a")
    assert len(asked) == 1 and "datasets create" not in there["calls"]


def test_two_models_go_up_and_are_named_in_order(tmp_path, there, monkeypatch):
    (tmp_path / "balls.pt").write_bytes(b"other weights")
    up, real = {}, kaggle._kaggle

    def look(*args, wait=0):
        if args[:2] == ("datasets", "create"):
            up.update({f.name: f.read_bytes() for f in args[3].iterdir()}, code=(args[3].parent / "code/work.py").read_text())
        return real(*args, wait=wait)
    monkeypatch.setattr(kaggle, "_kaggle", look)
    for n in "ab":
        with pytest.raises(kaggle.Sent):
            ask(tmp_path, n, tmp_path / "balls.pt")
    kaggle.step()
    line = next(x for x in up["code"].splitlines() if x.startswith("JOBS, OUT, APP"))
    jobs = json.loads(ast.literal_eval(line.split("json.loads(")[1].split("), \"/kaggle")[0]))
    assert [[up[m] for m in j["models"]] for j in jobs.values()] == [[b"weights", b"other weights"]] * 2
    assert sum(f.endswith(".pt") for f in up) == 2  # each file once, however many matches

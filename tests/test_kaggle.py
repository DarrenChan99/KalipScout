"""A batch on Kaggle: what was sent is found again, and one bad match costs only itself."""
import json

import numpy as np
import pytest

from kscout import cloud, kaggle


@pytest.fixture
def there(tmp_path, monkeypatch):
    """A Kaggle of our own: t["says"] is its answer about the batch, t["files"] what it gives back."""
    t = {"calls": [], "says": "KernelWorkerStatus.QUEUED", "files": {}, "hours": "30.00h"}

    def kaggle_(*args, wait=0):
        t["calls"].append(" ".join(map(str, args[:2])))
        if args[:2] == ("config", "view"):
            return "- username: someone"
        if args[0] == "quota":
            return json.dumps([{"resource": "GPU", "remaining": t["hours"]}])
        if args[:2] == ("datasets", "status"):
            return "ready"
        if args[:2] == ("kernels", "push"):
            return "Kernel version 1 successfully pushed."
        if args[:2] == ("kernels", "status"):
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


def ask(tmp_path, name):
    (tmp_path / f"{name}.mp4").write_bytes(b"video")
    kaggle.run(tmp_path / f"{name}.mp4", 1.0, tmp_path / name / "boxes.npz", tmp_path / name / "numbers.npz", tmp_path / "m.pt", fld=tmp_path / name / "field.npz")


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


def test_without_hours_colab_does_it(tmp_path, there, monkeypatch):
    there["hours"], asked = "0.10h", []
    monkeypatch.setattr(cloud, "available", lambda: True)
    monkeypatch.setattr(cloud, "run", lambda *a, **k: asked.append(a[0]))
    with pytest.raises(kaggle.Sent):
        ask(tmp_path, "a")
    kaggle.step()
    ask(tmp_path, "a")
    assert len(asked) == 1 and "datasets create" not in there["calls"]

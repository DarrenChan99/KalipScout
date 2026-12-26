"""What reaches the cloud computer must be usable there."""
import tarfile

import numpy as np
import pytest

from kscout import cloud, run


@pytest.fixture
def ready(monkeypatch):
    """ready(models) sets up a computer that stays on between calls. Returns the weights sent, or None if it was left as it is."""
    at = {"on": False, "version": "", "sent": None}

    def send(path, there):
        with tarfile.open(path) as t:
            at["sent"] = [t.extractfile(n).read() for n in sorted(t.getnames()) if n.endswith(".pt")]

    def python(code):  # says no version until the setup has run, then the one it was given
        if "pip -q install" in code:
            at["version"] = code.split("echo ")[1].split(" |")[0]
        return at["version"]

    def colab(*a, **k):
        at["on"] |= a[0] == "new"
        return "READY" if a[0] == "new" else f"[{cloud.NAME}]" if at["on"] else ""

    def run(models):
        at["sent"] = None
        cloud._ready(models, "T4", lambda *a: None)
        return at["sent"]
    monkeypatch.setattr(cloud, "_send", send)
    monkeypatch.setattr(cloud, "_python", python)
    monkeypatch.setattr(cloud, "_colab", colab)
    return run


def test_a_linked_model_is_sent_as_a_file(tmp_path, ready):
    (tmp_path / "real.pt").write_bytes(b"weights")
    (tmp_path / "round3.pt").symlink_to(tmp_path / "real.pt")
    assert ready(tmp_path / "round3.pt") == [b"weights"]


def test_both_models_are_sent_and_a_change_in_either_is_noticed(tmp_path, ready):
    robots, balls = tmp_path / "z.pt", tmp_path / "a.pt"
    robots.write_bytes(b"robots"), balls.write_bytes(b"balls")
    assert ready([robots, balls]) == [b"robots", b"balls"]
    assert ready([robots, balls]) is None  # still there
    assert ready([balls, robots]) == [b"balls", b"robots"]  # who does what counts too
    assert ready([robots]) == [b"robots"]
    ready([robots, balls])
    balls.write_bytes(b"better")
    assert ready([robots, balls]) == [b"robots", b"better"]


def fake(monkeypatch, answers, python=lambda code: 0):
    """A computer that answers these in turn when asked how far it is; an exception is raised. Returns what was sent and its orders."""
    sent, orders = [], []

    def ask(code):
        python(code)
        if "work.py" in code:
            orders.append(code)
        if "json.load(open('/content/now'))" not in code:
            return 0
        a = answers.pop(0)
        if isinstance(a, Exception):
            raise a
        return {"field": False} | a
    monkeypatch.setattr(cloud, "_ready", lambda *a: None)
    monkeypatch.setattr(cloud, "_send", lambda path, there: sent.append(there))
    monkeypatch.setattr(cloud, "_python", ask)
    monkeypatch.setattr(cloud, "_fetch", lambda there, path: path.write_text(there))
    monkeypatch.setattr(cloud, "stop", lambda: None)
    monkeypatch.setattr(cloud, "POLL_S", 0)
    return sent, orders


def test_a_nap_of_this_mac_is_not_a_lost_computer(tmp_path, monkeypatch):
    """Clocks: time.time jumps an hour while the Mac sleeps, time.monotonic does not."""
    wall = [0.0]
    answers = [{"boxes": True}] * 3 + [{"boxes": True, "numbers": False, "done": True}]
    fake(monkeypatch, answers, lambda code: wall.__setitem__(0, wall[0] + 3600))
    monkeypatch.setattr(cloud.time, "time", lambda: wall[0])
    cloud._once("v", 0, tmp_path / "det.npz", tmp_path / "num.npz", None, None, "m", lambda *a: None, "T4", 163)
    assert not answers and (tmp_path / "det.npz").exists()


def test_a_new_computer_does_only_what_is_missing(tmp_path, monkeypatch):
    det, num, fld = (tmp_path / f"{n}.npz" for n in ("boxes", "numbers", "field"))
    sent, orders = fake(monkeypatch, [{"field": True, "boxes": True}, cloud.Gone("taken back"),
                                      {"boxes": True, "numbers": True, "done": True}])
    cloud.run("v", 0, det, num, "m", fld=fld)
    assert sent == ["/content/video.mp4", "/content/video.mp4", "/content/boxes.npz"]
    assert "if True else None" in orders[0] and "if False else None" in orders[1]  # the field was already here
    assert det.exists() and num.exists() and fld.exists()


def test_on_the_cloud_nothing_heavy_runs_here(tmp_path, monkeypatch):
    def here(*a, **k):
        raise AssertionError("ran on this computer")

    def there(video, start, det, num, model, say, fld, corners):
        np.savez(fld, ok=False, why="field not found")
        np.savez(det, det=[])
    monkeypatch.setattr(run.field_track, "track", here)
    monkeypatch.setattr(run.detect, "run", here)
    monkeypatch.setattr(cloud, "run", there)
    with pytest.raises(run.NeedsFix):
        run.match("v", tmp_path, 1.0, on_cloud=cloud)
    assert (tmp_path / "boxes.npz").exists() and not (tmp_path / "field.npz").exists()  # a tapped answer tracks it again

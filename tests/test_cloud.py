"""What reaches the cloud computer must be usable there."""
import tarfile

from kscout import cloud


def test_a_linked_model_is_sent_as_a_file(tmp_path, monkeypatch):
    (tmp_path / "real.pt").write_bytes(b"weights")
    (tmp_path / "round3.pt").symlink_to(tmp_path / "real.pt")
    sent, version = {}, []

    def send(path, there):
        with tarfile.open(path) as t:
            sent["model"] = t.extractfile("model.pt").read()

    def python(code):  # says no version until the setup has run, then the one it was given
        if "pip -q install" in code:
            version.append(code.split("echo ")[1].split(" |")[0])
        return version[0] if version else ""
    monkeypatch.setattr(cloud, "_send", send)
    monkeypatch.setattr(cloud, "_python", python)
    monkeypatch.setattr(cloud, "_colab", lambda *a, **k: "READY" if a[0] == "new" else "")
    cloud._ready(tmp_path / "round3.pt", "T4", lambda *a: None)
    assert sent["model"] == b"weights"


def test_a_nap_of_this_mac_is_not_a_lost_computer(tmp_path, monkeypatch):
    """Clocks: time.time jumps an hour while the Mac sleeps, time.monotonic does not."""
    said, wall = [{"share": 1.0, "reading": True}] * 3 + [{"done": True, "numbers": False}], [0.0]

    def python(code):
        wall[0] += 3600
        return said.pop(0) if "/content/now').read" in code else 0
    monkeypatch.setattr(cloud, "_ready", lambda *a: None)
    monkeypatch.setattr(cloud, "_send", lambda *a: None)
    monkeypatch.setattr(cloud, "_python", python)
    monkeypatch.setattr(cloud, "_fetch", lambda there, path: None)
    monkeypatch.setattr(cloud.time, "time", lambda: wall[0])
    monkeypatch.setattr(cloud, "POLL_S", 0)
    cloud._once("v", 0, tmp_path / "det", tmp_path / "num", "m", lambda *a: None, "T4", 163)
    assert not said

"""Postgres (Neon) I/O. Every function is a no-op returning None/False without DATABASE_URL, so the
pipeline keeps working offline on venue Wi-Fi; `sync` catches up later."""
import json
import os
from pathlib import Path

from . import game

SCHEMA = Path(__file__).resolve().parent.parent / "db" / "schema.sql"


def _url() -> str | None:
    if "DATABASE_URL" not in os.environ and Path(".env").exists():
        for line in Path(".env").read_text().splitlines():
            k, _, v = line.partition("=")
            if k.strip() == "DATABASE_URL":
                os.environ["DATABASE_URL"] = v.strip().strip('"').strip("'")
    return os.environ.get("DATABASE_URL")


def _conn():
    import psycopg

    url = _url()
    return psycopg.connect(url, connect_timeout=8) if url else None


def migrate() -> None:
    with _conn() or _need() as c:
        c.execute(SCHEMA.read_text())
    print("schema applied")


def _need():
    raise SystemExit("DATABASE_URL not set (env or .env)")


def get_calib(camera: str) -> dict | None:
    try:
        c = _conn()
    except Exception as e:  # offline: fall back to the local cache
        print(f"db unreachable ({e.__class__.__name__}); using local calibration cache")
        return None
    if not c:
        return None
    with c:
        row = c.execute("select calib from camera where id = %s", (camera,)).fetchone()
    return row[0] if row and row[0] else None


def put_frame(camera: str, jpeg: bytes, w: int, h: int) -> bool:
    c = _conn()
    if not c:
        return False
    with c:
        c.execute("""insert into camera (id, frame_jpeg, width, height) values (%s, %s, %s, %s)
                     on conflict (id) do update set frame_jpeg = excluded.frame_jpeg, width = excluded.width,
                     height = excluded.height, updated_at = now()""", (camera, jpeg, w, h))
    return True


def robot_rows(m: dict) -> list[tuple]:
    if m["event"] == game.PRACTICE:  # home practice never feeds a team's event stats
        return []
    tips = {s: {p: sum(1 for x in m["tips"][s] if x["period"] == p) for p in ("auto", "teleop")} for s in m["tips"]}
    rows = []
    for r in m["robots"]:
        if not r.get("team") or not r.get("samples"):  # never seen: no data, not zeros
            continue
        tp = tips[r["alliance"]]
        rows.append((m["event"], m["match"], int(r["team"]), r["alliance"], r["slot"], r["leave"], r["auto_park"],
                     r["teleop_park"], r["launched"]["pollen"], r["launched"]["nectar"], r["scored"]["pollen"],
                     r["scored"]["nectar"], r["auto_launched"], r["auto_scored"], tp["auto"], tp["teleop"],
                     r["tracked_pct"], json.dumps(r["auto_path"]), game.est_points(r["scored"])))
    return rows


def sync(out_dir: Path = Path("out"), only: Path | None = None) -> None:
    """Upsert match JSON to the DB: every out/**.json, or just `only` (the web worker's one match).
    Each output is a run (vision_run, keyed by processed_at). A new run becomes the session's current one. A run
    already there (re-sync, or `swap` edited it in place) has its data refreshed, and the session follows only if
    that run is current, so a bulk re-sync never undoes "Make current" in Match Review.
    Never writes vision_match.video_url / pinned: the worker owns those."""
    from psycopg.types.json import Jsonb

    files = [only] if only else [p for p in sorted(out_dir.rglob("*.json")) if not p.name.endswith(".assign.json")]
    shown = 0
    with _conn() or _need() as c:
        for p in files:
            m = json.loads(p.read_text())
            key = m.get("processed_at") or p.stat().st_mtime_ns  # every process.run output has processed_at
            run_id, new = c.execute("""insert into vision_run (event, match, processed_at, model, data) values (%s, %s, %s, %s, %s)
                         on conflict (event, match, processed_at) do update set data = excluded.data, model = excluded.model
                         returning id, xmax = 0""", (m["event"], m["match"], str(key), m.get("model"), Jsonb(m))).fetchone()
            cur = c.execute("select run_id from vision_match where event = %s and match = %s", (m["event"], m["match"])).fetchone()
            if not new and cur and cur[0] != run_id:
                continue  # an older run re-synced: keep the run the session shows
            shown += 1
            c.execute("""insert into vision_match (event, match, camera, data, run_id) values (%s, %s, %s, %s, %s)
                         on conflict (event, match) do update set camera = excluded.camera, data = excluded.data,
                         run_id = excluded.run_id, updated_at = now()""",
                      (m["event"], m["match"], m.get("camera"), Jsonb(m), run_id))
            c.execute("delete from vision_robot_match where event = %s and match = %s", (m["event"], m["match"]))
            for row in robot_rows(m):
                c.execute("""insert into vision_robot_match (event, match, team, alliance, slot, leave, auto_park,
                             teleop_park, launched_pollen, launched_nectar, scored_pollen, scored_nectar,
                             auto_launched, auto_scored, tips_alliance_auto, tips_alliance_teleop, tracked_pct,
                             auto_path, est_points) values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s::jsonb,%s)""", row)
    print(f"synced {len(files)} outputs, {shown} shown in Match Review")

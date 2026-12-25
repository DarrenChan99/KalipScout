import { test } from "node:test";
import assert from "node:assert/strict";
import { isBlobUrl, isOffline, isYoutube, parseFix, parseJob, parsePicks, parseTaps, practiceSlug, workerState } from "../lib/jobs.ts";

const m = (over = {}) => ({ match: "Q12", start_s: 61.5, teams: [1, 2, 3, 4], ...over });

test("youtube hosts only", () => {
  assert.ok(isYoutube("https://www.youtube.com/watch?v=R7aMMV7TSXI"));
  assert.ok(isYoutube("https://youtu.be/R7aMMV7TSXI"));
  assert.ok(isYoutube("https://m.youtube.com/live/abc"));
  assert.ok(!isYoutube("https://youtube.com.evil.io/watch?v=x"));
  assert.ok(!isYoutube("javascript:alert(1)"));
});

test("blob urls only from Vercel Blob storage", () => {
  assert.ok(isBlobUrl("https://abc123.public.blob.vercel-storage.com/uploads/x-AbC.mp4"));
  assert.ok(!isBlobUrl("https://evil.com/x.blob.vercel-storage.com/a.mp4"));
  assert.ok(!isBlobUrl("http://abc.public.blob.vercel-storage.com/a.mp4"));
});

test("parseJob validates source, matches, teams", () => {
  const ok = parseJob({ source: "youtube", url: "https://youtu.be/x", event: "usCanOBEQ", matches: [m()] });
  assert.ok(ok.ok && ok.job.event === "USCANOBEQ" && ok.job.matches[0].teams.length === 4);
  assert.ok(parseJob({ source: "upload", event: "E", matches: [m()] }).ok); // url comes after upload
  assert.ok(!parseJob({ source: "youtube", url: "https://vimeo.com/1", event: "E", matches: [m()] }).ok);
  assert.ok(!parseJob({ source: "ftp", event: "E", matches: [m()] }).ok);
  assert.ok(!parseJob({ source: "upload", event: "E", matches: [] }).ok);
  assert.ok(!parseJob({ source: "upload", event: "E", matches: Array.from({ length: 21 }, (_, i) => m({ match: `Q${i}` })) }).ok);
  assert.ok(!parseJob({ source: "upload", event: "E", matches: [m(), m()] }).ok, "duplicate match");
  assert.ok(!parseJob({ source: "upload", event: "E", matches: [m({ match: "../x" })] }).ok, "path chars");
  assert.ok(!parseJob({ source: "upload", event: "E", matches: [m({ start_s: -1 })] }).ok);
  assert.ok(!parseJob({ source: "upload", event: "E", matches: [m({ teams: [1, 2, 3] })] }).ok);
  assert.ok(!parseJob({ source: "upload", event: "E", matches: [m({ teams: [1, 2, 3, -4] })] }).ok);
  assert.ok(!parseJob({ source: "upload", event: "../E", matches: [m()] }).ok);
});

test("parseTaps: distinct slots inside the frame", () => {
  assert.deepEqual(parseTaps([{ slot: "R1", x: 10.4, y: 20 }], 1920, 1080), [{ slot: "R1", x: 10, y: 20 }]);
  assert.deepEqual(parseTaps([], 1920, 1080), []);
  assert.equal(parseTaps([{ slot: "R1", x: 1, y: 1 }, { slot: "R1", x: 2, y: 2 }], 1920, 1080), null);
  assert.equal(parseTaps([{ slot: "X1", x: 1, y: 1 }], 1920, 1080), null);
  assert.equal(parseTaps([{ slot: "B2", x: 1920, y: 1 }], 1920, 1080), null);
  assert.equal(parseTaps("nope", 1920, 1080), null);
});

test("offline = active job with no heartbeat or status change for 2 min", () => {
  const now = Date.parse("2026-12-09T12:00:00Z");
  const old = "2026-12-09T11:57:00Z", fresh = "2026-12-09T11:59:30Z";
  assert.ok(isOffline("fetching", old, old, now));
  assert.ok(!isOffline("fetching", fresh, old, now));
  assert.ok(isOffline("queued", null, old, now), "queued 3 min, nobody claimed");
  assert.ok(!isOffline("queued", null, fresh, now));
  assert.ok(!isOffline("processing", null, fresh, now), "just pressed Start");
  assert.ok(isOffline("processing", null, old, now));
  assert.ok(!isOffline("needs-input", null, old, now), "waiting on the member, not the worker");
  assert.ok(!isOffline("done", null, old, now));
});

test("workerState: offline / busy elsewhere / on this job / idle", () => {
  const now = Date.parse("2026-12-10T00:00:00Z"), ago = (s: number) => new Date(now - s * 1000).toISOString();
  assert.equal(workerState(null, "a", now), "offline", "never seen");
  assert.equal(workerState({ seen_at: ago(46), job_id: null }, "a", now), "offline");
  assert.equal(workerState({ seen_at: ago(46), job_id: "a" }, "a", now), "offline", "stale even if it was on this job");
  assert.equal(workerState({ seen_at: ago(44), job_id: null }, "a", now), "idle", "connected, about to claim");
  assert.equal(workerState({ seen_at: ago(5), job_id: "b" }, "a", now), "busy");
  assert.equal(workerState({ seen_at: ago(5), job_id: "a" }, "a", now), "this");
  assert.equal(workerState({ seen_at: ago(500), job_id: null, poll_s: 600 }, "a", now), "idle", "idle backoff isn't offline");
  assert.equal(workerState({ seen_at: ago(631), job_id: null, poll_s: 600 }, "a", now), "offline", "missed its idle poll");
});

test("jobs delete unless the worker is on them", async () => {
  const { canDeleteJob } = await import("../lib/jobs.ts");
  const now = Date.parse("2026-12-09T12:00:00Z"), fresh = "2026-12-09T11:59:30Z", stale = "2026-12-09T11:50:00Z";
  for (const s of ["uploading", "queued", "needs-input", "done", "failed"] as const) assert.ok(canDeleteJob(s, null, fresh, now), s);
  assert.ok(!canDeleteJob("processing", fresh, stale, now), "worker heartbeat is fresh");
  assert.ok(!canDeleteJob("fetching", null, fresh, now), "just claimed");
  assert.ok(canDeleteJob("processing", stale, stale, now), "worker went away");
});

test("practice: -1 = robot without a team number, 1-4 robots, PRACTICE event", () => {
  const p = parseJob({ source: "upload", event: "practice", matches: [m({ match: "p1210-1532", teams: [-1, 12808, 0, 0] })] });
  assert.ok(p.ok && p.job.event === "PRACTICE" && p.job.matches[0].teams[0] === -1);
  assert.ok(!parseJob({ source: "upload", event: "PRACTICE", matches: [m({ teams: [0, 0, 0, 0] })] }).ok);
  assert.ok(!parseJob({ source: "upload", event: "PRACTICE", matches: [m({ teams: [-2, 0, 0, 0] })] }).ok);
  assert.match(practiceSlug(new Date(2026, 11, 10, 9, 5)), /^p1210-0905$/);
});

test("an answer to a vision question is complete or refused", () => {
  const corners = [[1, 2], [3, 4], [5, 6], [7, 8]];
  assert.ok(parseFix({ kind: "start", video_s: 12.5, t: 0, points: [] }));
  assert.ok(parseFix({ kind: "field", video_s: 45, t: 10, points: corners, message: "x" }));
  for (const bad of [null, {}, { kind: "field" }, { kind: "field", video_s: 45, t: 10, points: corners.slice(1) },
    { kind: "field", video_s: 45, t: 10, points: [...corners.slice(1), [1, -5]] }, { kind: "start", video_s: NaN, t: 0, points: [] }, { kind: "robot", video_s: 1, t: 0, points: [] }])
    assert.equal(parseFix(bad), null);
});

test("a livestream's event answer is a clean code or a plain no", () => {
  assert.deepEqual(parseFix({ kind: "event", event: " usutsaq " }), { kind: "event", event: "USUTSAQ" });
  assert.deepEqual(parseFix({ kind: "event", event: null }), { kind: "event", event: null });
  for (const event of ["", undefined, 7, "../teams/1", "A".repeat(17)]) assert.equal(parseFix({ kind: "event", event }), null);
});

test("picked matches are places in the list, each once, in playing order", () => {
  assert.deepEqual(parsePicks([5, 0, 5], 6), [0, 5]);
  for (const bad of [null, [], [6], [-1], [1.5], ["1"], { 0: 1 }]) assert.equal(parsePicks(bad, 6), null);
});

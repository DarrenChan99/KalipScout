import { test } from "node:test";
import assert from "node:assert/strict";
import { isPublicView } from "../lib/authcore.ts";
import { isDemoEvent, isDemoKey, sampleEvent } from "../scout/lib/sample.ts";

test("demo scouting page is open without an account; the real Scout page is not", () => {
  assert.equal(isPublicView("/scout/demo", "GET"), true);
  assert.equal(isPublicView("/scout/demo", "POST"), false);
  assert.equal(isPublicView("/scout", "GET"), false);
});

test("demo data never syncs: sample event entries, board and picklist keys", () => {
  assert.equal(isDemoEvent("SAMPLE"), true);
  assert.equal(isDemoEvent("USCANOBEQ"), false);
  assert.equal(isDemoKey("2026_SAMPLE"), true);
  assert.equal(isDemoKey("2026:SAMPLE"), true);
  assert.equal(isDemoKey("2026_USCANOBEQ"), false);
});

test("sample event: same schedule however many rounds are played", () => {
  const sched = (n: number) => sampleEvent(n).matches.map((m) => m.teams.map((t) => t.teamNumber).join(","));
  assert.deepEqual(sched(1), sched(5));
  assert.equal(sampleEvent(1).matches.filter((m) => m.hasBeenPlayed).length, 6);
  assert.equal(sampleEvent().matches.filter((m) => m.hasBeenPlayed).length, 30);
});

test("auto align: on every season's match form, no points, counted on the team summary", async () => {
  const { gameFor, fieldPoints, AUTO_ALIGN } = await import("../scout/lib/games.ts");
  for (const s of [2026, 2025, 2024, 2019]) assert.ok(gameFor(s).fields.some((f) => f.id === "align"), `season ${s}`);
  assert.deepEqual(AUTO_ALIGN.choices!.map((c) => fieldPoints(AUTO_ALIGN, AUTO_ALIGN.choices!.indexOf(c))), [0, 0, 0]);
});

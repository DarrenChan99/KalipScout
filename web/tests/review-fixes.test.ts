import { test } from "node:test";
import assert from "node:assert/strict";
import { isPublicFile } from "../lib/authcore.ts";
import { pendingKey, resolveTeam } from "../scout/lib/syncKeys.ts";

test("proxy: only real public files skip sign-in, not dotted route segments", () => {
  for (const p of ["/logo.svg", "/icon.png", "/site.webmanifest", "/robots.txt"]) assert.equal(isPublicFile(p), true, p);
  for (const p of ["/t/1234.0", "/m/USCANOCMP/Q12.x", "/calibrate/abc.json5", "/events/2025/X.Y"]) assert.equal(isPublicFile(p), false, p);
});

test("offline queue is keyed per team; sign-in off keeps the device-wide key", () => {
  assert.equal(pendingKey("t1"), "kalipscout:pending:t1");
  assert.notEqual(pendingKey("t1"), pendingKey("t2"));
  assert.equal(pendingKey(null), "kalipscout:pending");
});

test("offline page load keeps the last known role instead of promoting to lead", () => {
  const online = resolveTeam({ status: 200, team: { id: "t1", name: "BIOBUZZ" }, me: { name: "Max", role: "member" } }, null);
  assert.deepEqual(online.cache, { teamId: "t1", team: "BIOBUZZ", role: "scout", me: "Max" });
  assert.equal(online.role, "scout");
  const off = resolveTeam({ status: 0, team: null, me: null }, online.cache);
  assert.deepEqual([off.teamId, off.role, off.me], ["t1", "scout", "Max"]);
  assert.equal(resolveTeam({ status: 0, team: null, me: null }, null).role, "scout"); // unknown: least privilege
  assert.equal(resolveTeam({ status: 200, team: null, me: null }, null).role, "lead"); // sign-in off: laptop
});

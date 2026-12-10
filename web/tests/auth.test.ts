import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CODE_ALPHABET, canKick, canSetRole, checkClaims, formatCode, hashToken, isCreator, newJoinCode, newToken,
  isAdmin, isLeadScout, isPublicView, normalizeCode, sessionExpiry, SESSION_DAYS, toSyncRole,
} from "../lib/authcore.ts";

test("session token: random, hashed, 90-day expiry", () => {
  const a = newToken(), b = newToken();
  assert.notEqual(a, b);
  assert.match(a, /^[A-Za-z0-9_-]{43}$/); // 32 bytes base64url
  const h = hashToken(a);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(hashToken(a), h);
  assert.notEqual(hashToken(b), h);
  const now = new Date("2026-12-09T00:00:00Z");
  assert.equal(SESSION_DAYS, 90);
  assert.equal(sessionExpiry(now).toISOString(), "2027-03-09T00:00:00.000Z");
});

test("join codes: unambiguous alphabet, formatted, normalized", () => {
  for (const c of "0O1IL") assert.ok(!CODE_ALPHABET.includes(c));
  const c = newJoinCode();
  assert.equal(c.length, 8);
  for (const ch of c) assert.ok(CODE_ALPHABET.includes(ch));
  assert.equal(formatCode("ABCD2345"), "ABCD-2345");
  assert.equal(normalizeCode(" abcd-2345 "), "ABCD2345");
  assert.equal(normalizeCode("ab cd 23 45"), "ABCD2345");
  assert.equal(normalizeCode("abc"), null);
  assert.equal(normalizeCode("ABCD-234O"), null); // O is not in the alphabet
});

test("role rules: who can kick and promote", () => {
  assert.equal(canKick("member", "member"), false);
  assert.equal(canKick("admin", "member"), true);
  assert.equal(canKick("admin", "admin"), false);
  assert.equal(canKick("owner", "admin"), true);
  assert.equal(canKick("owner", "owner"), false);
  assert.equal(canKick("admin", "owner"), false);
  assert.equal(canSetRole("owner", "member"), true);
  assert.equal(canSetRole("owner", "owner"), false);
  // lead scouts: the owner and admins appoint them; admins can't make admins; lead scouts can't change roles
  assert.equal(canSetRole("owner", "member", "lead"), true);
  assert.equal(canSetRole("owner", "lead", "admin"), true);
  assert.equal(canSetRole("admin", "member", "lead"), true);
  assert.equal(canSetRole("admin", "lead", "member"), true);
  assert.equal(canSetRole("admin", "member", "admin"), false);
  assert.equal(canSetRole("admin", "admin", "member"), false);
  assert.equal(canSetRole("lead", "member", "lead"), false);
  assert.equal(canSetRole("owner", "member", "owner"), false);
  assert.equal(canKick("admin", "lead"), true);
  assert.equal(canKick("lead", "member"), false);
  assert.equal(toSyncRole("lead"), "lead");
  assert.equal(toSyncRole("member"), "scout");
  assert.ok(isLeadScout("lead") && isLeadScout("admin") && !isLeadScout("member"));
  assert.ok(isAdmin("owner") && isAdmin("admin") && !isAdmin("lead"));
  assert.equal(canSetRole("admin", "lead", "admin"), false); // admins appoint lead scouts, not admins
  assert.equal(toSyncRole("owner"), "lead");
  assert.equal(toSyncRole("admin"), "lead");
  assert.equal(toSyncRole("member"), "scout");
});

test("id_token claims and team creators", () => {
  const ok = { aud: "cid", iss: "https://accounts.google.com", exp: 2000, email_verified: true, sub: "1", email: "a@b.c" };
  assert.equal(checkClaims(ok, "cid", 1000), null);
  assert.equal(checkClaims({ ...ok, iss: "accounts.google.com" }, "cid", 1000), null);
  assert.equal(checkClaims({ ...ok, aud: "other" }, "cid", 1000), "aud");
  assert.equal(checkClaims({ ...ok, iss: "evil" }, "cid", 1000), "iss");
  assert.equal(checkClaims(ok, "cid", 3000), "exp");
  assert.equal(checkClaims({ ...ok, email_verified: false }, "cid", 1000), "email");
  assert.equal(isCreator("A@B.c", " x@y.z, a@b.c "), true);
  assert.equal(isCreator("q@b.c", "a@b.c"), false);
  assert.equal(isCreator("a@b.c", undefined), false);
});

test("public views: events and matches open, scouting and writes need sign-in", () => {
  for (const p of ["/", "/events", "/events/2026", "/events/2026/USCANOSAQ", "/events/2026/USCANOSAQ/matches",
    "/events/2026/USCANOSAQ/match/Q12", "/events/2026/USCANOSAQ/team/23346", "/events/2026/USCANOSAQ/rankings", "/teams/23346", "/teams/6165"])
    assert.ok(isPublicView(p, "GET"), p);
  for (const p of ["/events/2026/USCANOSAQ/scout", "/events/2026/USCANOSAQ/picklist", "/events/2026/USCANOSAQ/data",
    "/events/2026/USCANOSAQ/sync", "/events/2026/X/Scout", "/events/2026/X/%73cout", "/events/2026/X/%E0%A4%A",
    "/events/../space", "/space", "/teams", "/record", "/api/scout/sync", "/api/team", "/eventsx", "/scout", "/teams/abc", "/teams/23346/x", "/teams/../space", "/teams/"])
    assert.ok(!isPublicView(p, "GET"), p);
  assert.ok(isPublicView("/api/first", "GET"));
  assert.ok(isPublicView("/api/norcal", "GET"));
  assert.ok(!isPublicView("/api/first", "POST"));
  assert.ok(!isPublicView("/events/2026/USCANOSAQ", "POST")); // server actions stay gated
  assert.ok(!isPublicView("/", "POST"));
  assert.ok(!isPublicView("/teams/23346", "POST"));
});

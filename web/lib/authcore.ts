// Pure auth rules, no Next or DB imports, so node --test can load it directly (tests/auth.test.ts).
import { createHash, randomBytes, randomInt } from "node:crypto";

export { canKick, canSetRole, isAdmin, isLeadScout, ROLE_LABEL, toSyncRole, type Role } from "./roles.ts";
export const SESSION_COOKIE = "ks_session";
export const OAUTH_COOKIE = "ks_oauth";
export const SESSION_DAYS = 90;

export const newToken = () => randomBytes(32).toString("base64url");
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
export const sessionExpiry = (now = new Date()) => new Date(now.getTime() + SESSION_DAYS * 86_400_000);

/** PKCE S256 challenge for a verifier. */
export const pkceChallenge = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

// No 0/O, 1/I/L: codes get read aloud across a pit.
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const newJoinCode = () => Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
export const formatCode = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;
export function normalizeCode(input: string): string | null {
  const c = input.toUpperCase().replace(/[\s-]/g, "");
  return c.length === 8 && [...c].every((ch) => CODE_ALPHABET.includes(ch)) ? c : null;
}

export type Claims = { aud?: string; iss?: string; exp?: number; email_verified?: boolean; sub?: string; email?: string; name?: string; given_name?: string; picture?: string };
/**
 * The id_token comes straight from Google's token endpoint over TLS for our client secret (OIDC Core 3.1.3.7),
 * so no signature check; the claims still have to be for us, from Google, unexpired, with a verified email.
 * Returns the failing check's name, or null.
 */
export function checkClaims(c: Claims, clientId: string, nowSec = Date.now() / 1000): string | null {
  if (c.aud !== clientId) return "aud";
  if (c.iss !== "https://accounts.google.com" && c.iss !== "accounts.google.com") return "iss";
  if (!c.exp || c.exp < nowSec) return "exp";
  if (c.email_verified !== true || !c.email || !c.sub) return "email";
  return null;
}
export const decodeJwt = (jwt: string): Claims => JSON.parse(Buffer.from(jwt.split(".")[1] ?? "", "base64url").toString("utf8"));

export const isCreator = (email: string, list: string | undefined) =>
  !!list && list.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean).includes(email.toLowerCase());

/** Static files in public/ that skip sign-in. An explicit list: dynamic route segments can contain dots (/t/1234.0). */
export const isPublicFile = (p: string) => /\.(svg|png|jpe?g|gif|webp|ico|webmanifest|txt|xml|woff2?)$/i.test(p);

// Anyone can use the home search and look at team histories, events, rankings, matches and team pages without an account. Scouting data
// (Scout, Picklist, Data check, Team tabs) and every write stay behind sign-in.
const MEMBER_TABS = new Set(["scout", "picklist", "data", "sync"]);
export function isPublicView(path: string, method: string): boolean {
  let p: string;
  try { p = decodeURIComponent(path).toLowerCase(); } catch { return false; }
  if (p === "/api/first" || p === "/api/norcal") return method === "GET"; // read-only, cached event data
  if (method !== "GET" && method !== "HEAD") return false;
  if (p === "/") return true; // home: search teams and events
  if (/^\/teams\/\d+$/.test(p)) return true; // a team's public history page
  if (p === "/scout/demo") return true; // practice scouting on a made-up event; nothing is saved to a team
  if (p !== "/events" && !p.startsWith("/events/")) return false;
  const seg = p.split("/").filter(Boolean); // events / season / code / tab / …
  if (seg.some((s) => s === "." || s === "..")) return false;
  return !seg[3] || !MEMBER_TABS.has(seg[3]);
}

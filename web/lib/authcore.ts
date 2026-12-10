// Pure auth rules, no Next or DB imports, so node --test can load it directly (tests/auth.test.ts).
import { createHash, randomBytes, randomInt } from "node:crypto";

export type Role = "owner" | "admin" | "member";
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

/** Admins kick members; the owner kicks anyone but themselves; nobody kicks the owner. */
export function canKick(actor: Role, target: Role) {
  if (target === "owner") return false;
  if (actor === "owner") return true;
  return actor === "admin" && target === "member";
}
/** Only the owner promotes/demotes, and the owner's own role never changes here. */
export const canSetRole = (actor: Role, target: Role) => actor === "owner" && target !== "owner";
export const toSyncRole = (r: Role) => (r === "member" ? "scout" : "lead");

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

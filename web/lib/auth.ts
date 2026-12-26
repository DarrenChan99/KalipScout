import { cookies } from "next/headers";
import { sql } from "./db";
import { SESSION_COOKIE, hashToken, newToken, sessionExpiry, SESSION_DAYS, type Role } from "./authcore";

export const authOn = () => Boolean(process.env.GOOGLE_CLIENT_ID);

export type Session = {
  tokenHash: string;
  userId: string;
  email: string;
  userName: string | null;
  picture: string | null;
  teamId: string | null;
  role: Role | null; // null = signed in, not on (or kicked from) the session's team
  displayName: string | null;
};

/** The signed-in session, or null. One query; last_seen updates at most once a minute. */
export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const h = hashToken(token);
  const [row] = await sql<(Session & { stale: boolean })[]>`
    select s.token_hash as "tokenHash", u.id as "userId", u.email, u.name as "userName", u.picture,
      s.team_id as "teamId", m.role, m.display_name as "displayName",
      s.last_seen_at < now() - interval '1 minute' as stale
    from session s join app_user u on u.id = s.user_id
    left join membership m on m.team_id = s.team_id and m.user_id = s.user_id
    where s.token_hash = ${h} and s.expires_at > now()`;
  if (!row) return null;
  if (row.stale) {
    await sql`update session set last_seen_at = now() where token_hash = ${h}`;
    await sql`update app_user set last_seen_at = now() where id = ${row.userId}`;
  }
  const { stale: _s, ...s } = row;
  return s;
}

type Member = Session & { teamId: string; role: Role };
/**
 * For API routes. Auth off (no GOOGLE_CLIENT_ID): { open: true }, team null (the scouting laptop; proxy.ts keeps others out).
 * Otherwise a member of the session's team with at least `min`, or a Response to return (401/403).
 */
export async function requireMember(min: Role = "member"): Promise<{ open: true } | { open: false; s: Member } | Response> {
  if (!authOn()) return { open: true };
  const s = await getSession();
  if (!s) return Response.json({ error: "signed out" }, { status: 401 });
  if (!s.teamId) return Response.json({ error: "no team" }, { status: 403 });
  // Session's team, but no membership: kicked. Kick deletes sessions too; this covers a race.
  if (!s.role) return Response.json({ error: "signed out" }, { status: 401 });
  const rank = { member: 0, lead: 1, admin: 2, owner: 3 };
  if (rank[s.role] < rank[min]) return Response.json({ error: "not allowed" }, { status: 403 });
  return { open: false, s: s as Member };
}

export async function createSession(userId: string, teamId: string | null) {
  const token = newToken();
  await sql`insert into session (token_hash, user_id, team_id, expires_at)
            values (${hashToken(token)}, ${userId}, ${teamId}, ${sessionExpiry()})`;
  return token;
}

export const sessionCookie = (token: string, secure: boolean) => ({
  name: SESSION_COOKIE, value: token, httpOnly: true, sameSite: "lax" as const, secure, path: "/", maxAge: SESSION_DAYS * 86_400,
});

/** For server pages: admin or owner (deleting a match's results for every team). Auth off = yes. */
export async function isAdmin() {
  if (!authOn()) return true;
  const s = await getSession();
  return s?.role === "admin" || s?.role === "owner";
}

/** For server pages: may this viewer use admin-only deletes? Auth off (the scouting laptop) = yes. */
export async function isLead() {
  if (!authOn()) return true;
  const s = await getSession();
  return s?.role === "admin" || s?.role === "owner" || s?.role === "lead"; // lead scouts too: video and match calls are scouting work
}

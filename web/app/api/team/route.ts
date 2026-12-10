import { sql } from "@/lib/db";
import { authOn, getSession, requireMember } from "@/lib/auth";
import { canKick, canSetRole, formatCode, isAdmin, isCreator, newJoinCode, normalizeCode, type Role } from "@/lib/authcore";

// Team roster and admin actions (specs/004-login-onboarding/contracts/team.md).
const bad = (error: string, status = 400) => Response.json({ error }, { status });
const firstName = (n: string | null, email: string) => (n?.split(" ")[0] || email.split("@")[0]).slice(0, 40);
const cleanName = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 40) : "");

export async function GET() {
  if (!authOn()) return Response.json({ me: null, team: null, members: [] });
  const s = await getSession();
  if (!s) return bad("signed out", 401);
  const canCreate = isCreator(s.email, process.env.TEAM_CREATORS);
  if (!s.teamId || !s.role)
    return Response.json({ error: "no team", canCreate, suggestedName: firstName(s.userName, s.email) }, { status: 403 });
  const [team] = await sql<{ id: string; name: string; ftcNumber: number | null; joinCode: string }[]>`
    select id, name, ftc_number as "ftcNumber", join_code as "joinCode" from team where id = ${s.teamId}`;
  const members = await sql<{ userId: string; name: string; email: string; picture: string | null; role: Role; joinedAt: string; lastSeen: string; online: boolean }[]>`
    select u.id as "userId", m.display_name as name, u.email, u.picture, m.role, m.joined_at as "joinedAt",
      u.last_seen_at as "lastSeen", u.last_seen_at > now() - interval '5 minutes' as online
    from membership m join app_user u on u.id = m.user_id where m.team_id = ${s.teamId}
    order by (m.role = 'owner') desc, (m.role = 'admin') desc, (m.role = 'lead') desc, m.display_name`;
  const lead = isAdmin(s.role); // the join code is for the owner and admins
  return Response.json({
    me: { userId: s.userId, name: s.displayName, role: s.role, email: s.email, picture: s.picture },
    team: { id: team.id, name: team.name, ftcNumber: team.ftcNumber, joinCode: lead ? formatCode(team.joinCode) : undefined },
    members, canCreate,
  });
}

export async function POST(req: Request) {
  if (!authOn()) return bad("sign-in is off on this server");
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  // join / create need a signed-in user, not a membership.
  if (b.op === "join" || b.op === "create") {
    const s = await getSession();
    if (!s) return bad("signed out", 401);
    const name = cleanName(b.name) || firstName(s.userName, s.email);
    let teamId: string;
    if (b.op === "join") {
      const code = normalizeCode(String(b.code ?? ""));
      const [t] = code ? await sql<{ id: string }[]>`select id from team where join_code = ${code}` : [];
      if (!t) return bad("That code doesn't match a team. Check it with your lead.", 404);
      teamId = t.id;
      await sql`insert into membership (team_id, user_id, role, display_name) values (${teamId}, ${s.userId}, 'member', ${name})
                on conflict (team_id, user_id) do update set display_name = excluded.display_name`;
    } else {
      if (!isCreator(s.email, process.env.TEAM_CREATORS)) return bad("This account can't create teams.", 403);
      const teamName = cleanName(b.teamName);
      if (!teamName) return bad("Give the team a name.");
      const num = Number(b.ftcNumber) || null;
      const [t] = await sql<{ id: string }[]>`
        insert into team (name, ftc_number, join_code, created_by) values (${teamName}, ${num}, ${newJoinCode()}, ${s.userId}) returning id`;
      teamId = t.id;
      await sql`insert into membership (team_id, user_id, role, display_name) values (${teamId}, ${s.userId}, 'owner', ${name})`;
      // The first team on this server inherits the scouting synced before sign-in existed.
      await sql`update scout_doc set team_id = ${teamId} where team_id is null and (select count(*) from team) = 1`;
    }
    await sql`update session set team_id = ${teamId} where token_hash = ${s.tokenHash}`;
    return Response.json({ ok: true });
  }

  const g = await requireMember();
  if (g instanceof Response) return g;
  if (g.open) return bad("sign-in is off on this server");
  const { s } = g;

  if (b.op === "rename") {
    const name = cleanName(b.name);
    if (!name) return bad("Name can't be empty.");
    await sql`update membership set display_name = ${name} where team_id = ${s.teamId} and user_id = ${s.userId}`;
    return Response.json({ ok: true });
  }
  if (b.op === "rotate") {
    if (!isAdmin(s.role)) return bad("Only the owner and admins can change the code.", 403);
    await sql`update team set join_code = ${newJoinCode()} where id = ${s.teamId}`;
    return Response.json({ ok: true });
  }
  if (b.op === "kick" || b.op === "role") {
    const uid = String(b.userId ?? "");
    const [t] = /^[0-9a-f-]{36}$/.test(uid)
      ? await sql<{ role: Role }[]>`select role from membership where team_id = ${s.teamId} and user_id = ${uid}` : [];
    if (!t) return bad("Not on this team.", 404);
    if (b.op === "kick") {
      if (!canKick(s.role, t.role)) return bad("You can't remove this member.", 403);
      await sql.begin(async (tx) => {
        await tx`delete from membership where team_id = ${s.teamId} and user_id = ${uid}`;
        await tx`delete from session where team_id = ${s.teamId} and user_id = ${uid}`;
      });
      return Response.json({ ok: true });
    }
    const to = b.role as Role;
    if (to !== "admin" && to !== "lead" && to !== "member") return bad("Unknown role.");
    if (!canSetRole(s.role, t.role, to)) return bad(s.role === "admin" ? "Admins can only make or unmake lead scouts." : "Only the owner and admins can change roles.", 403);
    await sql`update membership set role = ${to} where team_id = ${s.teamId} and user_id = ${uid}`;
    return Response.json({ ok: true });
  }
  return bad("unknown op");
}

import postgres from "postgres";
import { hasDb, sql } from "@/lib/db";
import { requireMember } from "@/lib/auth";
import { isLeadScout } from "@/lib/authcore";

// Team scouting sync. Devices POST changed docs and GET everything after their cursor.
// Scoped to the signed-in member's team; with sign-in off (scouting laptop) to team null.
const teamOf = async () => {
  const g = await requireMember();
  return g instanceof Response ? g : g.open ? null : g.s.teamId;
};
/** Boards (assignments, video plan) are written by lead scouts, admins and the owner; sign-in off = everyone. */
const canWriteBoard = async () => {
  const g = await requireMember();
  return !(g instanceof Response) && (g.open || isLeadScout(g.s.role));
};
type Doc = { kind: "entry" | "board" | "pick"; id: string; at: number; data: Record<string, unknown> };
const KINDS = new Set(["entry", "board", "pick"]);

const valid = (d: unknown): d is Doc => {
  const x = d as Doc;
  return !!x && KINDS.has(x.kind) && typeof x.id === "string" && x.id.length > 0 && x.id.length <= 80 &&
    Number.isFinite(x.at) && !!x.data && typeof x.data === "object" && JSON.stringify(x.data).length <= 50_000;
};

export async function GET(req: Request) {
  if (!hasDb()) return Response.json({ error: "no database" }, { status: 503 });
  const team = await teamOf();
  if (team instanceof Response) return team;
  const since = Number(new URL(req.url).searchParams.get("since")) || 0;
  // ponytail: re-read 50 seqs behind the cursor so a slow concurrent commit isn't skipped; merges are idempotent.
  const rows = await sql<(Doc & { seq: string })[]>`
    select kind, id, at::float8 as at, data, seq from scout_doc
    where team_id is not distinct from ${team} and seq > ${Math.max(0, since - 50)} order by seq limit 2000`;
  const cursor = rows.reduce((m, r) => Math.max(m, Number(r.seq)), since);
  return Response.json({ docs: rows.map(({ seq: _seq, ...d }) => d), cursor });
}

export async function POST(req: Request) {
  if (!hasDb()) return Response.json({ error: "no database" }, { status: 503 });
  const team = await teamOf();
  if (team instanceof Response) return team;
  const body = (await req.json().catch(() => null)) as { docs?: unknown[] } | null;
  const all = Array.isArray(body?.docs) ? body.docs.slice(0, 500).filter(valid) : [];
  const board = all.some((d) => d.kind === "board") && (await canWriteBoard());
  const docs = all.filter((d) => d.kind !== "board" || board); // a scout's board edits are dropped, not an error: the rest still syncs
  for (const d of docs)
    await sql`
      insert into scout_doc (team_id, kind, id, at, data) values (${team}, ${d.kind}, ${d.id}, ${d.at}, ${sql.json(d.data as postgres.JSONValue)})
      on conflict (team_id, kind, id) do update set at = excluded.at, data = excluded.data, seq = nextval('scout_doc_seq_seq')
      where scout_doc.at < excluded.at`;
  return Response.json({ ok: docs.length, dropped: all.length - docs.length });
}

import postgres from "postgres";
import { hasDb, sql } from "@/lib/db";

// Team scouting sync. Devices POST changed docs and GET everything after their cursor.
// Auth: the site password gate (proxy.ts) covers this route like every other.
type Doc = { kind: "entry" | "board" | "pick"; id: string; at: number; data: Record<string, unknown> };
const KINDS = new Set(["entry", "board", "pick"]);

const valid = (d: unknown): d is Doc => {
  const x = d as Doc;
  return !!x && KINDS.has(x.kind) && typeof x.id === "string" && x.id.length > 0 && x.id.length <= 80 &&
    Number.isFinite(x.at) && !!x.data && typeof x.data === "object" && JSON.stringify(x.data).length <= 50_000;
};

export async function GET(req: Request) {
  if (!hasDb()) return Response.json({ error: "no database" }, { status: 503 });
  const since = Number(new URL(req.url).searchParams.get("since")) || 0;
  // ponytail: re-read 50 seqs behind the cursor so a slow concurrent commit isn't skipped; merges are idempotent.
  const rows = await sql<(Doc & { seq: string })[]>`
    select kind, id, at::float8 as at, data, seq from scout_doc where seq > ${Math.max(0, since - 50)} order by seq limit 2000`;
  const cursor = rows.reduce((m, r) => Math.max(m, Number(r.seq)), since);
  return Response.json({ docs: rows.map(({ seq: _seq, ...d }) => d), cursor });
}

export async function POST(req: Request) {
  if (!hasDb()) return Response.json({ error: "no database" }, { status: 503 });
  const body = (await req.json().catch(() => null)) as { docs?: unknown[] } | null;
  const docs = Array.isArray(body?.docs) ? body.docs.slice(0, 500).filter(valid) : [];
  for (const d of docs)
    await sql`
      insert into scout_doc (kind, id, at, data) values (${d.kind}, ${d.id}, ${d.at}, ${sql.json(d.data as postgres.JSONValue)})
      on conflict (kind, id) do update set at = excluded.at, data = excluded.data, seq = nextval('scout_doc_seq_seq')
      where scout_doc.at < excluded.at`;
  return Response.json({ ok: docs.length });
}

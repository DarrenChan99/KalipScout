import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { SESSION_COOKIE, hashToken } from "@/lib/authcore";

export async function POST() {
  const jar = await cookies();
  const t = jar.get(SESSION_COOKIE)?.value;
  if (t && process.env.DATABASE_URL) await sql`delete from session where token_hash = ${hashToken(t)}`;
  jar.delete(SESSION_COOKIE);
  return Response.json({ ok: true });
}

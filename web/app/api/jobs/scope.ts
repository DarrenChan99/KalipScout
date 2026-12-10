import { requireMember } from "@/lib/auth";

// Who is asking: { team, user } (team null = auth-off laptop) or a 401/403 Response.
export async function scope(): Promise<{ team: string | null; user: string | null } | Response> {
  const g = await requireMember();
  if (g instanceof Response) return g;
  return g.open ? { team: null, user: null } : { team: g.s.teamId, user: g.s.userId };
}
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

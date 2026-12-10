import { NextResponse, type NextRequest } from "next/server";
import { sql } from "@/lib/db";
import { SESSION_COOKIE, hashToken, isPublicFile, isPublicView } from "@/lib/authcore";

// Sign-in gate for every page and API route (proxy runs on Node, so it can ask the DB).
// GOOGLE_CLIENT_ID unset (the scouting laptop) = open. Routes read who it is with lib/auth.ts.
const OPEN = (p: string) => p === "/login" || p === "/privacy" || p.startsWith("/api/auth/");
const NO_TEAM_OK = (p: string) => p === "/join" || p === "/api/team";

export async function proxy(req: NextRequest) {
  if (!process.env.GOOGLE_CLIENT_ID) return NextResponse.next();
  const p = req.nextUrl.pathname;
  const api = p.startsWith("/api/");
  if (OPEN(p) || (!api && isPublicFile(p))) return NextResponse.next(); // public/ files (/logo.svg)
  if (isPublicView(p, req.method)) return NextResponse.next(); // events and matches: no account needed

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const [s] = token
    ? await sql<{ member: boolean }[]>`
        select m.user_id is not null as member from session s
        left join membership m on m.team_id = s.team_id and m.user_id = s.user_id
        where s.token_hash = ${hashToken(token)} and s.expires_at > now()`
    : [];
  if (!s) {
    if (api) return Response.json({ error: "signed out" }, { status: 401 });
    const r = NextResponse.redirect(new URL("/login", req.url));
    if (token) r.cookies.delete(SESSION_COOKIE);
    return r;
  }
  if (s.member || NO_TEAM_OK(p)) return NextResponse.next();
  return api ? Response.json({ error: "no team" }, { status: 403 }) : NextResponse.redirect(new URL("/join", req.url));
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };

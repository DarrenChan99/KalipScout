import { NextResponse, type NextRequest } from "next/server";
import { sql } from "@/lib/db";
import { createSession, sessionCookie } from "@/lib/auth";
import { OAUTH_COOKIE, checkClaims, decodeJwt } from "@/lib/authcore";

// Step 2: Google sends the browser back with ?code&state. Exchange, check, sign in.
export async function GET(req: NextRequest) {
  const fail = (why: string) => {
    const r = NextResponse.redirect(new URL(`/login?error=${why}`, req.url));
    r.cookies.delete({ name: OAUTH_COOKIE, path: "/api/auth" });
    return r;
  };
  const q = req.nextUrl.searchParams;
  const [state, verifier] = (req.cookies.get(OAUTH_COOKIE)?.value ?? "").split(".");
  if (q.get("error")) return fail("cancelled");
  if (!state || !verifier || q.get("state") !== state || !q.get("code")) return fail("expired");

  const id = process.env.GOOGLE_CLIENT_ID!;
  const tok = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: q.get("code")!, client_id: id, client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      redirect_uri: `${req.nextUrl.origin}/api/auth/callback`, grant_type: "authorization_code", code_verifier: verifier,
    }),
  }).then((r) => (r.ok ? r.json() : null), () => null) as { id_token?: string } | null;
  if (!tok?.id_token) return fail("google");
  const c = decodeJwt(tok.id_token);
  if (checkClaims(c, id)) return fail("google");

  const [user] = await sql<{ id: string }[]>`
    insert into app_user (google_sub, email, name, picture) values (${c.sub!}, ${c.email!}, ${c.name ?? null}, ${c.picture ?? null})
    on conflict (google_sub) do update set email = excluded.email, name = excluded.name, picture = excluded.picture, last_seen_at = now()
    returning id`;
  // ponytail: first team joined wins; a team switcher comes with a second team.
  const [m] = await sql<{ team_id: string }[]>`
    select team_id from membership where user_id = ${user.id} order by joined_at limit 1`;
  const token = await createSession(user.id, m?.team_id ?? null);
  const res = NextResponse.redirect(new URL(m ? "/join?step=dock" : "/join", req.url));
  res.cookies.set(sessionCookie(token, req.nextUrl.protocol === "https:"));
  res.cookies.delete({ name: OAUTH_COOKIE, path: "/api/auth" });
  return res;
}

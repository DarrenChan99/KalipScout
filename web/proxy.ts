import { NextResponse, type NextRequest } from "next/server";

// Sign-in gate. Only checks that a session cookie is present; lib/auth.ts validates it against the DB.
// GOOGLE_CLIENT_ID unset (the scouting laptop) = open.
export function proxy(req: NextRequest) {
  if (!process.env.GOOGLE_CLIENT_ID) return NextResponse.next();
  const p = req.nextUrl.pathname;
  if (p === "/login" || p.startsWith("/api/auth/") || req.cookies.has("ks_session")) return NextResponse.next();
  if (p.startsWith("/api/")) return Response.json({ error: "signed out" }, { status: 401 });
  if (/\.[a-zA-Z0-9]+$/.test(p)) return NextResponse.next(); // public files (/logo.svg); /api is always gated above
  return NextResponse.redirect(new URL("/login", req.url));
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };

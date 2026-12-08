import { NextResponse, type NextRequest } from "next/server";

// Set SITE_PASSWORD on Vercel: the whole app (pages and write APIs) then needs Basic Auth.
// Unset (the scouting laptop) = open.
export function proxy(req: NextRequest) {
  const pw = process.env.SITE_PASSWORD;
  if (!pw) return NextResponse.next();
  const [scheme, enc] = (req.headers.get("authorization") ?? "").split(" ");
  if (scheme === "Basic" && enc && atob(enc).split(":").slice(1).join(":") === pw) return NextResponse.next();
  return new NextResponse("auth required", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Kalipso Scout"' } });
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };

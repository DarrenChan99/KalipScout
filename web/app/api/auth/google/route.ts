import { NextResponse, type NextRequest } from "next/server";
import { OAUTH_COOKIE, newToken, pkceChallenge } from "@/lib/authcore";

// Step 1: send the browser to Google with a CSRF state and a PKCE challenge; both halves wait in a 10-minute cookie.
export function GET(req: NextRequest) {
  const id = process.env.GOOGLE_CLIENT_ID;
  if (!id) return NextResponse.redirect(new URL("/events", req.url));
  const state = newToken(), verifier = newToken();
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.search = new URLSearchParams({
    client_id: id, redirect_uri: `${req.nextUrl.origin}/api/auth/callback`, response_type: "code",
    scope: "openid email profile", state, code_challenge: pkceChallenge(verifier), code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  const res = NextResponse.redirect(u);
  res.cookies.set({ name: OAUTH_COOKIE, value: `${state}.${verifier}`, httpOnly: true, sameSite: "lax",
    secure: req.nextUrl.protocol === "https:", path: "/api/auth", maxAge: 600 });
  return res;
}

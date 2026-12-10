# Quickstart: 004-login-onboarding

Full step-by-step Google setup: [docs/google-sign-in.md](../../docs/google-sign-in.md).

## Google OAuth client (one time)

1. Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID → Web application.
2. Authorized redirect URIs: `https://kalip-scout.vercel.app/api/auth/callback` and `http://localhost:3100/api/auth/callback`.
3. Vercel → Project → Settings → Environment Variables (Production): `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
   `TEAM_CREATORS` (comma-separated emails allowed to create a team). Remove `SITE_PASSWORD`.
4. Deploy, sign in with a `TEAM_CREATORS` email, create BIOBUZZ, share the join code from the Team tab.

## Local

- No `GOOGLE_CLIENT_ID` in `web/.env.local` → auth off, app open (scouting laptop).
- With it set, `npm run dev` and sign in at http://localhost:3100/login.

## Tests

```sh
cd web && npm test && npm run typecheck && npx next build
```

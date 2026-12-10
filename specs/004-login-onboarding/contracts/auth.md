# Contract: auth routes

| Route | Method | Behavior |
| --- | --- | --- |
| `/api/auth/google` | GET | Sets `ks_oauth` cookie (`state.verifier`, 10 min, httpOnly, Lax) and 302s to Google (`scope=openid email profile`, `code_challenge_method=S256`, `prompt=select_account`). |
| `/api/auth/callback` | GET `?code&state` | Checks `state` against cookie, exchanges code, validates claims, upserts `app_user`, creates session, sets `ks_session`, clears `ks_oauth`. 302 → `/join` (no team) or `/join?step=dock` (member). Error → `/login?error=<reason>`. |
| `/api/auth/logout` | POST | Deletes the session row, clears `ks_session`, 200 `{ok:true}`. |

Proxy (`web/proxy.ts`), only when `GOOGLE_CLIENT_ID` is set: no `ks_session` cookie → pages 302 `/login`, `/api/*` 401.
Open paths: `/login`, `/api/auth/*`, `_next/*`, files with an extension (`/logo.svg`).

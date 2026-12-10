# Research: 004-login-onboarding

## Own Google OAuth vs Auth.js

- **Decision**: own OAuth code flow (authorization code + PKCE), ~120 lines, no dependency.
- **Why**: one provider, a custom session table (team_id on the session, kick = delete rows) and Next 16 `proxy.ts`
  are all things Auth.js would need adapters/callbacks for. Auth.js v5 on Next 16 is also a version-compat risk.
- **Cost**: we own CSRF (`state`), PKCE, claim checks. Mitigated by tests on the pure parts.

## ascii.rest vs ascii-magic-art

- **Decision**: `ascii.rest` (MIT, no deps). `ascii-magic-art` is a library of pre-made pieces with no kit for custom
  scenes and no loader/text API; we need one composed scene (black hole + moon + Blip) sized to the viewport.
- **How we use it**: `mount(canvas, piece)` is the renderer: per-cell palette colors, rAF at `meta.fps`, pauses offscreen
  and on hidden tabs, holds `meta.still` under reduced motion. The scene is a hand-written frame function using the kit's
  math (`fbm`, `worley`, `hash`, `twinkle`); see Ruling R1 in the ledger.

## Trusting the id_token from the token endpoint

- **Decision**: no JWKS signature check. The id_token comes straight from `https://oauth2.googleapis.com/token`
  over TLS in exchange for our client secret, which is the "direct communication" case in OpenID Connect Core §3.1.3.7
  where TLS server validation may replace signature validation.
- **Still checked**: `aud === GOOGLE_CLIENT_ID`, `iss ∈ {accounts.google.com, https://accounts.google.com}`,
  `exp > now`, `email_verified === true` (before matching `TEAM_CREATORS`).

## Scene performance

- A full-viewport canvas is ~200×60 cells. 15 fps, 2-octave fbm, nebula sampled on a half-res grid, so tablets keep up.
- Resize rebuilds the piece (debounced) because `mount` fixes the aspect ratio from `meta.cols/rows`.

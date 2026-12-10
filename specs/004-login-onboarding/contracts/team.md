# Contract: /api/team

Every call validates the session (`lib/auth.ts`). 401 = no/expired/kicked session. 403 = signed in, no team, or role too low.

| Method | Body | Result |
| --- | --- | --- |
| GET | — | `{ me: {userId, name, role, email, picture}, team: {id, name, ftcNumber, joinCode?}, members: [{userId, name, email, picture, role, joinedAt, lastSeen, online}], canCreate }`. `joinCode` only for owner/admin. With no team: 403 `{ error: "no team", canCreate, suggestedName }`. Auth off: `{ me: null, team: null, members: [] }`. |
| POST | `{op:"join", code, name}` | Adds membership (role member), sets session team. 404 bad code. |
| POST | `{op:"create", teamName, ftcNumber, name}` | Only if email ∈ `TEAM_CREATORS`. Creates team (owner), sets session team, claims orphan `scout_doc` rows if it is the first team. |
| POST | `{op:"kick", userId}` | `canKick` rules; deletes membership + that user's sessions for this team. |
| POST | `{op:"role", userId, role:"admin"|"member"}` | Owner only. |
| POST | `{op:"rotate"}` | Owner/admin. New join code; members unaffected. |
| POST | `{op:"rename", name}` | Change own display name. |

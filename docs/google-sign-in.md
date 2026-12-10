# Setting up Google sign-in

KalipScout signs people in with Google and then asks for a team join code. This is a one-time setup, about 15 minutes. You need:

- a Google account (any Gmail works);
- access to the Vercel project `kalip-scout`.

The app only asks Google for the basic scopes `openid email profile`. Google treats those as non-sensitive, so the app does not need to go through Google's verification review.

---

## 1. Create a Google Cloud project

1. Go to <https://console.cloud.google.com/> and sign in.
2. Use the project picker at the top left to open **New project**.
3. Name the project **KalipScout**, leave Organization as "No organization", and click **Create**.
4. Make sure the new project is selected in the picker.

## 2. Set up the consent screen (what people see when they click "Continue with Google")

1. Open **☰ → APIs & Services → OAuth consent screen**, or search the top bar for "Google Auth Platform", then click **Get started**.
2. Fill in **App information**:
   - App name: `KalipScout`
   - User support email: your email
3. Under **Audience**, choose **External**. Internal is only for Google Workspace organizations.
4. Under **Contact information**, enter your email, agree to the policy, and click **Create**.
5. Open **Audience** in the left menu. Publishing status starts as **Testing**, and in Testing only listed test users can sign in. You have two choices:
   - **Publish now (recommended):** click **Publish app → Confirm**. Anyone with a Google account can then sign in, and the team code still decides who gets in. Basic scopes need no review.
   - **Stay in Testing:** under **Test users**, click **+ Add users** and add every teammate's Gmail (up to 100). Anyone not on the list sees "Access blocked".
6. Leave **Data Access** (scopes) alone. The defaults are enough.

## 3. Create the OAuth client (this gives you the ID and secret)

1. Open **Clients** in the left menu (or **APIs & Services → Credentials → + Create credentials → OAuth client ID**).
2. Click **+ Create client**.
3. Set **Application type** to **Web application** and **Name** to `KalipScout web`.
4. Leave **Authorized JavaScript origins** empty.
5. Under **Authorized redirect URIs**, click **+ Add URI** twice and enter these exactly, with no trailing slash:
   ```
   https://kalip-scout.vercel.app/api/auth/callback
   http://localhost:3100/api/auth/callback
   ```
6. Click **Create**. A dialog shows the **Client ID** (ends in `.apps.googleusercontent.com`) and the **Client secret**.
   - Click **Download JSON**, or copy both values now. Google only shows the secret once; if you lose it, add a new secret on the client's page.
   - Never commit the secret to git.

New redirect URIs can take a few minutes to start working.

## 4. Try it locally (optional, recommended)

1. Add these lines to `web/.env.local`, which git ignores:
   ```
   GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=GOCSPX-...
   TEAM_CREATORS=you@gmail.com
   DATABASE_URL=postgres://...   # a local Postgres 15+ or your Neon URL
   ```
   - `TEAM_CREATORS` is a comma-separated list of the emails that may create a team. Everyone else joins with a code.
2. Start the app:
   ```
   cd web && npm run dev
   ```
3. Open <http://localhost:3100/login>. The port is **3100**, not 3000, because the redirect URI must match exactly. You should see the space scene, then the Google sign-in, then the team code screen.

If `GOOGLE_CLIENT_ID` is not set, sign-in is off. That is scouting-laptop mode: no login and no password.

## 5. Turn it on for the live site (Vercel)

Deploying sign-in locks out anyone who isn't signed in, so set the variables **before** the branch is merged.

1. In Vercel, open the **kalip-scout** project, go to **Settings → Environment Variables**, and add these for **Production**:

   | Name | Value |
   |---|---|
   | `GOOGLE_CLIENT_ID` | the client ID |
   | `GOOGLE_CLIENT_SECRET` | the client secret (mark as Sensitive) |
   | `TEAM_CREATORS` | your email (comma-separate more) |

2. Delete `SITE_PASSWORD`. It was the old browser password popup and isn't used anymore.
3. Merge `004-login-onboarding` into `main` and push. Vercel deploys, and the build creates the new tables in Neon by itself (`scripts/migrate.mjs`).
4. Preview deployments get a different URL each time. Google rejects those URLs, so sign in only on `kalip-scout.vercel.app`.

## 6. First sign-in: create the team

1. Open <https://kalip-scout.vercel.app>, click **Continue with Google**, and use the email you put in `TEAM_CREATORS`.
2. Choose **Create team**, enter `BIOBUZZ` and the team number `23346`, then enter your display name.
3. Open the **Team** tab. Copy the **join code** (for example `S9G2-H84M`) and send it to the team.
4. Teammates sign in with Google and enter the code. Under **Team** you can make someone an admin, remove people, or regenerate the code. A new code stops the old one from working.

---

## Troubleshooting

| What you see | Why | Fix |
|---|---|---|
| **404** at `/api/auth/callback` on kalip-scout.vercel.app | The live site still runs `main`, which has no sign-in route | Merge and deploy the branch (step 5) |
| A **password popup** on `localhost:3000` | Port 3000 is a different app on this Mac | Use `http://localhost:3100` |
| `Error 400: redirect_uri_mismatch` | The URL you used isn't in the client's redirect list | Add it exactly as shown (scheme, host, port, no trailing slash) and wait a few minutes |
| "Access blocked: KalipScout has not completed the Google verification process" | The app is in Testing and this account isn't a test user | Publish the app, or add the account under **Audience → Test users** |
| Back on the login page with "That sign-in took too long" | Sign-in started on one address and finished on another, or took more than 10 minutes | Start again from the same address |
| "This account can't create teams." | The email isn't in `TEAM_CREATORS` | Ask for the join code instead, or add the email in Vercel and redeploy |
| Logged in, but everything says signed out | You were removed from the team, or the session expired (90 days) | Sign in again |

# Setting up Google sign-in

KalipScout signs people in with Google and then asks for a team join code. This is a one-time setup, about 15 minutes. You need:

- a Google account (any Gmail works);
- access to the Vercel project `kalip-scout`.

The app only asks Google for the basic scopes `openid email profile`. Google treats those as non-sensitive, so the app does not need to go through Google's verification review.

---

## 1. Create a Google Cloud project

**Use a personal Gmail, not a school account (like `@stanford.edu`).** A school account puts the project inside the school's Google organization. The school's admins can then block External apps or restrict who can sign in.

1. Go to <https://console.cloud.google.com/> and sign in.
2. **First visit only:** Google shows a welcome form. Pick your **Country**, tick the box to agree to the **Google Cloud Platform Terms of Service**, and click **Agree and continue**. Leave the email-updates boxes unticked. You do **not** need a free trial or billing; OAuth is free.
3. Click the project picker at the top left (it says "Select a project"), then **New project** at the top right of the dialog.
4. Fill in the **New Project** form:
   | Field | Enter |
   |---|---|
   | **Project name** | `KalipScout` |
   | **Project ID** | leave the auto-generated one (it can't be changed later, and nobody sees it) |
   | **Location** / **Organization** | `No organization` (a personal Gmail shows only this) |
5. Click **Create**, wait about 10 seconds for the notification bell, then click **Select project**. Check that the picker at the top now says **KalipScout**. Every step below happens inside this project.

## 2. Set up the consent screen ("Google Auth Platform")

This is the screen people see when they click **Continue with Google**.

1. Open **☰ → APIs & Services → OAuth consent screen** (or search the top bar for `Google Auth Platform`). Click **Get started**. Google walks you through four steps:

   **Step 1: App Information**
   | Field | Enter |
   |---|---|
   | **App name** | `KalipScout` |
   | **User support email** | choose your Gmail from the dropdown (only your account or a Google Group you manage can be picked) |

   Click **Next**.

   **Step 2: Audience**
   - Choose **External**.
   - Do **not** choose **Personal**. It lets only your own account sign in, and it can never be changed back.
   - **Internal** is greyed out without a Google Workspace organization.

   Click **Next**.

   **Step 3: Contact Information**
   - **Email addresses**: your Gmail. Google sends notices about the project here.

   Click **Next**.

   **Step 4: Finish**
   - Tick **I agree to the Google API Services: User Data Policy**.

   Click **Continue**, then **Create**.

2. **Branding** (left menu). Google opens a longer form. Fill it in exactly like this:
   | Field | Enter |
   |---|---|
   | **App name** | `KalipScout` (already set) |
   | **User support email** | your Gmail (already set) |
   | **App logo** | **leave empty.** In production, uploading a logo starts Google's brand verification. |
   | **Application home page** | `https://kalip-scout.vercel.app` |
   | **Application privacy policy link** | `https://kalip-scout.vercel.app/privacy` (after this branch is deployed) |
   | **Application terms of service link** | leave empty |
   | **Authorized domains** → **+ Add domain** | `kalip-scout.vercel.app` (no `https://`, no path). `vercel.app` is a public suffix, so this counts as its own domain. Don't add `localhost`. If Google refuses to save it, delete the row and save with Authorized domains empty. Sign-in still works. |
   | **Developer contact information → Email addresses** | your Gmail |

   Click **Save**. If Google shows a "Verify branding" prompt, ignore it. Verification is only needed if you want the KalipScout name and logo on the consent screen. Without it, the consent screen says *"Sign in to continue to **kalip-scout.vercel.app**"*. That is expected and works fine.

   Google won't enable **Publish app** (Audience page) until the home page and privacy policy links are filled in. Terms of service can stay empty. Publishing with basic scopes doesn't start verification.

3. **Data Access** (left menu): **leave it alone.** Don't add scopes. The app sends `openid email profile` itself, and Google counts those as non-sensitive.

4. **Audience** (left menu). **Publishing status** starts as **Testing**. Pick one:
   - **Publish (recommended):** click **Publish app**. A **Push to production?** dialog opens; click **Confirm**. The status becomes **In production**, and anyone with a Google account can sign in. The team join code still controls who gets into the team. There's no review and no wait, because the app uses only basic scopes.
   - **Stay in Testing:** Google says that apps asking only for name, email and profile (this app) don't need a test-user list. If anyone still sees *Access blocked*, add them under **Test users → + Add users** (up to 100) and click **Save**.

## 3. Create the OAuth client (this gives you the ID and secret)

1. Open **Clients** in the left menu (<https://console.cloud.google.com/auth/clients>) and click **+ Create client**.
2. Fill in the form:
   | Field | Enter |
   |---|---|
   | **Application type** | `Web application` |
   | **Name** | `KalipScout web` (only you see this) |
   | **Authorized JavaScript origins** | **leave empty.** Sign-in runs on the server, so origins aren't used. |
   | **Authorized redirect URIs** → **+ Add URI** (twice) | `https://kalip-scout.vercel.app/api/auth/callback` <br> `http://localhost:3100/api/auth/callback` |

   Type these exactly: `https` for Vercel, `http` for localhost (Google allows `http` only for localhost), port `3100`, and **no trailing slash**.
3. Click **Create**. The **OAuth client created** dialog shows the **Client ID** (ends in `.apps.googleusercontent.com`) and the **Client secret** (starts with `GOCSPX-`).
   - **Click Download JSON now** and keep the file somewhere private (a password manager, not the repo). Since 2025, Google shows the full secret **only once**. Afterwards the console shows only its last 4 characters.
   - Lost it? Open the client, click **+ Add secret**, update the value in Vercel, then delete the old secret. A client can have at most 2 secrets.
   - Never commit the secret to git.
4. Redirect URI changes can take **5 minutes to a few hours** to start working. If you get `redirect_uri_mismatch` right away, wait a bit before changing anything.

> Google automatically deletes OAuth clients that go unused for 6 months. If sign-in suddenly fails after a long off-season with `invalid_client`, create a new client (step 3) and update the Vercel variables.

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

If `GOOGLE_CLIENT_ID` is not set, sign-in is off. That is scouting-laptop mode: no login and no password, and only that computer can open the app. A site online without it stays closed (403).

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
| "Access blocked: … has not completed the Google verification process" | The app is in Testing and this account isn't a test user | Publish the app, or add the account under **Audience → Test users** |
| Error `invalid_client` / "The OAuth client was not found" | The client ID or secret in Vercel is wrong, has extra spaces, or the client was deleted (unused 6 months) | Re-copy the values, or create a new client and secret (step 3), then redeploy |
| Consent screen says "kalip-scout.vercel.app" instead of "KalipScout" | The brand isn't verified (expected) | Nothing to fix |
| Can't choose **External**, or "app restricted to users within its organization" | The project was created under a school/work account | Recreate the project with a personal Gmail (step 1) |
| Back on the login page with "That sign-in took too long" | Sign-in started on one address and finished on another, or took more than 10 minutes | Start again from the same address |
| "This account can't create teams." | The email isn't in `TEAM_CREATORS` | Ask for the join code instead, or add the email in Vercel and redeploy |
| Logged in, but everything says signed out | You were removed from the team, or the session expired (90 days) | Sign in again |

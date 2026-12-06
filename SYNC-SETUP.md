# Set up automatic sync (Firebase)

KalipScout sends every scout's entries to your team's **main aggregation** through Firebase Cloud Firestore.
Access needs a passcode:

- **Scout passcode**: a device can send scouting entries, and sees only its own.
- **Lead passcode**: the main aggregation. Every scout's entries arrive automatically, and Rankings, Picklist and Data check include them.

The database rules enforce this, not just the app. Passcodes never leave the phone; only a salted hash is sent.
The free Spark plan is plenty for a team (50,000 reads and 20,000 writes a day).
Setup takes about 5 minutes and is done once, by one person on your team.

## 1. Create the Firebase project

1. Go to <https://console.firebase.google.com> and sign in with a Google account.
2. Click **Create a project**. Name it something like `kalipscout`. Google Analytics is not needed; you can turn it off.

## 2. Turn on anonymous sign-in

1. In the left menu: **Build → Authentication → Get started**.
2. Under **Sign-in method**, choose **Anonymous**, switch it on, and save.

Scouts don't make accounts. Each device signs in anonymously; the passcode it enters decides what it can do.

## 3. Create the database

1. **Build → Firestore Database → Create database**.
2. Pick a location near you (for example `us-central1` or `nam5`). This can't be changed later.
3. Start in **production mode**.
4. Open the **Rules** tab, replace everything with the contents of [`firestore.rules`](firestore.rules), and click **Publish**.

## 4. Connect the app

1. Click the gear icon → **Project settings**. Under **Your apps**, click the **Web** icon (`</>`).
2. Give it a nickname (e.g. `KalipScout web`). Firebase Hosting is optional. Click **Register app**.
3. Firebase shows a `firebaseConfig` block. In the project folder, copy `.env.example` to `.env.local` and fill in four values from it:

   ```
   VITE_FIREBASE_API_KEY=      ← apiKey
   VITE_FIREBASE_AUTH_DOMAIN=  ← authDomain
   VITE_FIREBASE_PROJECT_ID=   ← projectId
   VITE_FIREBASE_APP_ID=       ← appId
   ```

4. Restart the app (`npm run dev`). If you host the app online, set the same four values as environment variables on the host and redeploy.

## 5. Set up your team (lead, once)

1. Open KalipScout → any event → **Scout → Share & sync → Set up a new team**.
2. Pick a **team ID** (e.g. `12345-kalip`) and two different passcodes: one for scouts, one for leads (6+ characters each).
   Write the lead passcode down; nobody can recover it.
3. Click **Create team**. This device is now a lead and shows the **Main aggregation**: entries per scout, match coverage, pit reports.

Team IDs are first come, first served. If someone else already took yours, pick another.

## 6. Add scouts

Give scouts the team ID and the **scout passcode**. On each phone: **Scout → Share & sync → Join a team**, with their name.
Anything they scouted before joining uploads automatically. Other leads join the same way with the lead passcode.

**Names are accounts.** A lead assigns matches to a name, and whoever uses that name sees them, on any device.
Use the same name everywhere. Leads see everyone who joined under **People**, and can remove a device.

## 7. Assign matches (lead)

**Scout → Assignments**: tap who's scouting, pick the first match, **Fill**. Scouts take turns evenly and keep the same robot position when they can.
Change any slot by hand. Each scout's **Match scouting** page then shows their matches, the next one, its time, and how many matches away it is.

The badge at the top right shows the role and state: **Scout · Synced**, **Lead · Syncing 3…**, **Offline · will sync**, **Passcode needed**, or **Sync problem** (hover for details).

## Good to know

- **Updating KalipScout?** If `firestore.rules` changed, paste it into **Firestore → Rules** again and **Publish**. Assignments and the People list need the latest rules.
- **Offline is fine.** Saves wait on the phone and upload when it reconnects.
- **Passcode leaked?** A lead opens **Change passcodes**. Every device using the old ones stops syncing and asks for the new passcode; nothing on the phones is lost.
- **Deletes sync too.** A deleted entry is kept as a hidden "deleted" marker so every device removes it. Leads can delete anyone's entries; scouts only their own.
- **Conflicts:** if two people edit the same entry, the most recent save wins.
- **Testing the rules:** after setup, join from a second phone with the scout passcode and check it can't see other scouts' entries, and that a wrong passcode is refused.

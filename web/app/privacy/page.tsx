export const metadata = { title: "Privacy · KalipScout" };

// Public (see OPEN in proxy.ts): Google requires a privacy policy URL before the OAuth app can be published.
export default function Privacy() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-12 space-y-4 leading-relaxed">
      <h1 className="text-2xl font-semibold">KalipScout privacy policy</h1>
      <p>KalipScout is a scouting tool for FIRST Tech Challenge teams. This page says what it keeps about you.</p>
      <h2 className="text-lg font-semibold pt-2">What we collect</h2>
      <p>
        When you sign in with Google, we receive your Google account ID, email address, name and profile picture. We
        store these to show who is on your team. We also store the scouting data you and your teammates enter.
      </p>
      <h2 className="text-lg font-semibold pt-2">What we don&apos;t do</h2>
      <p>
        We don&apos;t ask for access to your Gmail, Drive, contacts or any other Google data. We don&apos;t sell or share
        your information, and we don&apos;t use it for ads.
      </p>
      <h2 className="text-lg font-semibold pt-2">Removing your data</h2>
      <p>
        A team lead can remove you from the team at any time. To have your account deleted entirely, ask your team lead
        or write to the support email shown on Google&apos;s sign-in screen.
      </p>
    </main>
  );
}

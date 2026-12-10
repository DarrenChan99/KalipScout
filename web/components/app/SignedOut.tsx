// Shown when the session ended or the member was kicked (API 401).
export function SignedOut() {
  return (
    <div className="card p-6 max-w-[420px]">
      <h2 className="text-[17px] font-semibold">You&apos;ve been signed out</h2>
      <p className="mt-1.5 text-[13px] text-text-secondary">Your session ended or you were removed from the team. Anything you scouted on this device is saved and sends once you&apos;re back in.</p>
      <a href="/login" className="pressable btn btn-primary mt-4">Sign in again</a>
    </div>
  );
}

"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** Two taps: "Delete…" then "Yes, delete". DELETEs `api`, then goes to `then` (or refreshes the page). */
export function DeleteButton({ api, label, confirm, then, small }: { api: string; label: string; confirm: string; then?: string; small?: boolean }) {
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const size = small ? "h-7 px-2 text-[12px]" : "h-9 px-3 text-[13px]";
  async function go() {
    setBusy(true);
    const r = await fetch(api, { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setError(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? "Couldn't delete");
    setAsk(false);
    if (then) router.push(then); else router.refresh();
  }
  if (!ask) return <button className={`pressable rounded text-text-secondary hover:text-bad ${size}`} onClick={() => { setAsk(true); setError(null); }}>{label}</button>;
  return (
    <span className="inline-flex items-center gap-2 flex-wrap">
      <span className="text-[12px] text-text-secondary">{confirm}</span>
      <button className={`pressable rounded bg-bad text-white font-medium ${size}`} disabled={busy} onClick={go}>{busy ? "Deleting…" : "Yes, delete"}</button>
      <button className={`pressable rounded text-text-secondary ${size}`} onClick={() => setAsk(false)}>Keep</button>
      {error && <span role="alert" className="text-[12px] text-bad">{error}</span>}
    </span>
  );
}

"use client";
// After Google sign-in: (a) team code, or create a team; (b) what teammates call you; (c) Docking loader while
// FIRST data warms, then /events. ?step=dock skips to (c) for returning members.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { DeepSpace } from "@/components/ascii/Ascii";
import { Loader } from "@/components/ascii/Loader";
import { loadTeam, type TeamInfo } from "@/lib/team-client";

type Step = "wait" | "code" | "create" | "name" | "dock";
const clean = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
const SEASON = 2026; // lib/live.ts SEASON (server-only module)
const show = (c: string) => (c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c);

async function warm() {
  let region = "USCA";
  try { region = localStorage.getItem("ftcscout:region") || region; } catch { /* private mode */ }
  const get = (q: string) => fetch(`/api/first?${q}`).catch(() => null);
  // The first things /events asks for; the server caches them, so the page opens warm. Capped at 12 s.
  await Promise.race([
    Promise.all([get(`kind=region&season=${SEASON}&region=${region}`), ...[0, 1, 2].map((d) => get(`kind=stats&season=${SEASON - d}`)), fetch("/api/norcal").catch(() => null)]),
    new Promise((r) => setTimeout(r, 12_000)),
  ]);
}

export default function Join() {
  const [step, setStep] = useState<Step>("wait");
  const [info, setInfo] = useState<TeamInfo | null>(null);
  const [code, setCode] = useState("");
  const [team, setTeam] = useState({ name: "", num: "" });
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const via = useRef<"join" | "create">("join");

  useEffect(() => {
    loadTeam(true).then((t) => {
      if (t.status === 401) return location.replace("/login");
      if (t.status === 200) return setStep("dock"); // already on a team (or sign-in is off)
      setInfo(t);
      setName(t.suggestedName ?? "");
      setStep("code");
    });
  }, []);

  useEffect(() => {
    if (step !== "dock") return;
    Promise.all([warm(), new Promise((r) => setTimeout(r, 2600))]).then(() => location.replace("/events"));
  }, [step]);

  if (step === "dock" || step === "wait") return <Loader words={step === "wait" ? ["Docking…"] : undefined} />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr("");
    if (step === "code") return code.length === 8 ? (via.current = "join", setStep("name")) : setErr("Team codes are 8 letters and numbers.");
    if (step === "create") return team.name.trim() ? (via.current = "create", setStep("name")) : setErr("Give the team a name.");
    setBusy(true);
    const body = via.current === "join" ? { op: "join", code, name } : { op: "create", teamName: team.name, ftcNumber: team.num, name };
    const r = await fetch("/api/team", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (r?.ok) { await loadTeam(true); return setStep("dock"); }
    const msg = (await r?.json().catch(() => null))?.error ?? "Couldn't reach the server. Check your connection.";
    setErr(msg);
    if (r?.status === 404) setStep("code");
    if (r?.status === 401) location.replace("/login");
  };

  return (
    <main className="fixed inset-0 bg-canvas overflow-hidden">
      <DeepSpace />
      <div className="relative h-full grid place-items-center px-4">
        <form onSubmit={submit} className="glass w-full max-w-[380px] rounded-[var(--radius-card)] p-6 shadow-[0_0_0_1px_var(--color-hairline),0_30px_80px_rgb(0_0_0/.55)]">
          {step === "code" && (
            <Panel title="Join your team" sub="Ask your lead for the team code. It's on their Team tab.">
              <input autoFocus inputMode="text" autoCapitalize="characters" autoComplete="off" spellCheck={false}
                aria-label="Team code" placeholder="XXXX-XXXX" value={show(code)} onChange={(e) => setCode(clean(e.target.value))}
                className="num w-full h-12 px-4 rounded-[var(--radius-control)] bg-inset text-[20px] tracking-[0.2em] text-center shadow-[inset_0_0_0_1px_var(--color-control-border)] focus:outline-none focus:shadow-[inset_0_0_0_2px_var(--color-action)]" />
              <Primary>Join team</Primary>
              {info?.canCreate && (
                <button type="button" onClick={() => { setErr(""); setStep("create"); }} className="pressable mt-2 w-full h-10 text-[13px] text-link">
                  Create a new team instead
                </button>
              )}
            </Panel>
          )}
          {step === "create" && (
            <Panel title="Create your team" sub="You'll be the owner. Teammates join with the code you get next.">
              <Field label="Team name"><input autoFocus value={team.name} maxLength={40} onChange={(e) => setTeam({ ...team, name: e.target.value })} placeholder="BIOBUZZ" /></Field>
              <Field label="FTC team number"><input inputMode="numeric" value={team.num} onChange={(e) => setTeam({ ...team, num: e.target.value.replace(/\D/g, "").slice(0, 6) })} placeholder="23346" /></Field>
              <Primary>Continue</Primary>
              <button type="button" onClick={() => { setErr(""); setStep("code"); }} className="pressable mt-2 w-full h-10 text-[13px] text-text-secondary">I have a code</button>
            </Panel>
          )}
          {step === "name" && (
            <Panel title="What should teammates call you?" sub="This shows on scouting entries and the Team tab.">
              <Field label="Your name"><input autoFocus value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></Field>
              <Primary busy={busy}>{busy ? "Joining…" : via.current === "create" ? "Create team" : "Join team"}</Primary>
              <button type="button" onClick={() => setStep(via.current === "create" ? "create" : "code")} className="pressable mt-2 w-full h-10 text-[13px] text-text-secondary">Back</button>
            </Panel>
          )}
          {err && <p role="alert" className="mt-3 text-[13px] text-review-text">{err}</p>}
        </form>
      </div>
    </main>
  );
}

const Panel = ({ title, sub, children }: { title: string; sub: string; children: ReactNode }) => (
  <div>
    <h1 className="text-[17px] font-semibold display">{title}</h1>
    <p className="mt-1.5 mb-5 text-[13px] text-text-secondary">{sub}</p>
    {children}
  </div>
);
const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block mb-3 label">{label}
    <div className="mt-1.5 [&>input]:w-full [&>input]:h-11 [&>input]:px-3 [&>input]:rounded-[var(--radius-control)] [&>input]:bg-inset [&>input]:text-[15px] [&>input]:text-text [&>input]:shadow-[inset_0_0_0_1px_var(--color-control-border)] [&>input:focus]:outline-none [&>input:focus]:shadow-[inset_0_0_0_2px_var(--color-action)]">{children}</div>
  </label>
);
const Primary = ({ children, busy }: { children: ReactNode; busy?: boolean }) => (
  <button disabled={busy} className="pressable btn btn-primary mt-4 w-full justify-center h-11">{children}</button>
);

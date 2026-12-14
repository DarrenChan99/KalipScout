"use client";
// Team screen: who's on, roles (owner, admins, lead scouts, members), kick/promote, the join code, sign out.
import { useState } from "react";
import Link from "next/link";
import { PageTitle } from "@/components/ui";
import { canKick, canSetRole, isAdmin, ROLE_LABEL } from "@/lib/roles";
import { useTeam, type Member } from "@/lib/team-client";
import { SignedOut } from "@/components/app/SignedOut";

const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
const post = (body: object) =>
  fetch("/api/team", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
    .then(async (r) => (r.ok ? "" : ((await r.json().catch(() => null))?.error ?? `Failed (${r.status})`)), () => "Couldn't reach the server.");

export default function Space() {
  const [t, reload] = useTeam();
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(""); // "rotate" or a userId being removed

  if (!t) return <PageTitle>Team</PageTitle>;
  if (t.status === 401) return <SignedOut />;
  if (!t.me || !t.team)
    return (
      <>
        <PageTitle>Team</PageTitle>
        <div className="card p-5 text-text-body">Sign-in is off on this server, so everyone using it shares one team. Set <span className="num">GOOGLE_CLIENT_ID</span> to turn on team sign-in.</div>
      </>
    );

  const me = t.me, lead = isAdmin(me.role); // join code: owner and admins
  const act = async (body: object) => { setConfirm(""); setErr(await post(body)); await reload(); };
  const online = t.members.filter((m) => m.online).length;

  return (
    <>
      <header className="mb-6 md:mb-7">
        <div className="text-[14px] text-text-label">Members and roles</div>
        <h1 className="mt-2.5 text-[44px] md:text-[60px] font-extrabold display leading-none tracking-[-0.04em]">Team</h1>
        <p className="mt-3 text-[15px] text-text-secondary">{t.team.name}{t.team.ftcNumber ? <span className="num"> · {t.team.ftcNumber}</span> : null} · <b className="text-text">{t.members.length}</b> members, <b className="text-primary">{online} online</b></p>
      </header>
      {err && <p role="alert" className="mb-4 text-[13px] text-review-text">{err}</p>}
      <div className="grid gap-4 lg:grid-cols-[1fr_320px] items-start">
        <section className="card !rounded-3xl min-w-0" aria-label="Members">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-5 py-[18px]">
            <h2 className="text-[22px] font-bold display">Members</h2>
            <span className="text-[13px] text-text-label">Lead scouts can change assignments. Admins can manage members.</span>
          </div>
          <ul>
            {t.members.map((m, i) => {
                            // One menu per row: lead scout (owner/admins appoint) or admin, whichever this viewer may set.
              const options = [
                (m.role === "member" || m.role === "lead") && canSetRole(me.role, m.role, m.role === "lead" ? "member" : "lead")
                  ? { label: m.role === "lead" ? "Remove lead scout" : "Make lead scout", role: m.role === "lead" ? "member" : "lead" } : null,
                canSetRole(me.role, m.role, m.role === "admin" ? "member" : "admin")
                  ? { label: m.role === "admin" ? "Make member" : "Make admin", role: m.role === "admin" ? "member" : "admin" } : null,
              ].filter((o): o is { label: string; role: string } => !!o);
              return (
              <li key={m.userId} className={`grid grid-cols-[44px_minmax(0,1fr)_auto] md:grid-cols-[44px_minmax(0,1fr)_100px_auto] gap-x-3.5 gap-y-2 items-center px-5 py-3 border-t border-divider hover:bg-row-hover`}>
                <Avatar m={m} i={i} />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[16px] font-bold truncate">{m.name}{m.userId === me.userId && <span className="label !normal-case !tracking-normal">(you)</span>}</div>
                  <div className="text-[13px] text-text-label truncate">{m.online ? <span className="text-primary">Online</span> : `Seen ${ago(m.lastSeen)}`} · {m.email}</div>
                </div>
                <RolePill role={m.role} />
                <div className="col-span-3 md:col-span-1 col-start-1 md:col-start-auto flex gap-2 justify-end">
                  {options.length > 0 && (
                    <details className="relative">
                      <summary className="pressable btn btn-secondary h-[34px] text-[13px] list-none cursor-pointer [&::-webkit-details-marker]:hidden">Change role ▾</summary>
                      <div className="absolute right-0 z-10 mt-2 min-w-[180px] p-1.5 rounded-xl bg-tile border-2 border-ink shadow-[4px_4px_0_var(--color-ink)]">
                        {options.map((o) => (
                          <button key={o.label} className="w-full text-left px-3 py-2 rounded-lg text-[14px] font-semibold hover:bg-raised"
                            onClick={(e) => { (e.currentTarget.closest("details") as HTMLDetailsElement).open = false; act({ op: "role", userId: m.userId, role: o.role }); }}>{o.label}</button>
                        ))}
                      </div>
                    </details>
                  )}
                  {canKick(me.role, m.role) && m.userId !== me.userId && (
                    confirm === m.userId
                      ? <button className="pressable btn h-[34px] px-3 text-[13px] bg-bad text-[#241A03]" onClick={() => act({ op: "kick", userId: m.userId })}>Remove {m.name.split(" ")[0]}?</button>
                      : <button className="pressable btn btn-secondary h-[34px] px-3 text-[13px] !text-text-secondary" onClick={() => setConfirm(m.userId)}>Remove</button>
                  )}
                </div>
              </li>
            );})}
          </ul>
        </section>
        <aside className="grid gap-4">
          <Link href="/space/practice" className="pressable card !rounded-3xl p-5 block no-underline hover:bg-row-hover">
            <div className="lbl">Practice</div>
            <div className="mt-2 text-[20px] font-bold display text-text">Practice runs</div>
            <p className="mt-1.5 text-[14px] leading-normal text-text-secondary">Time a run with match sounds, tap each ball, and see volleys, tips and cycle times. Team only.</p>
          </Link>
          {lead && t.team.joinCode && (
            <section className="card !rounded-3xl p-5">
              <div className="lbl">Join code</div>
              <div className="num mt-3 py-[18px] rounded-2xl bg-inset text-center text-[32px] font-extrabold tracking-[0.22em] text-[#F4F0FF]">{t.team.joinCode}</div>
              <p className="mt-3 text-[14px] leading-normal text-text-secondary">New teammates sign in with Google and enter this code.</p>
              <div className="mt-3.5 flex gap-2.5">
                <button className="pressable btn btn-primary flex-1 justify-center h-[42px]" onClick={async () => {
                  await navigator.clipboard?.writeText(t.team!.joinCode!).catch(() => {});
                  setCopied(true); setTimeout(() => setCopied(false), 1500);
                }}>{copied ? "Copied" : "Copy"}</button>
                {confirm === "rotate"
                  ? <button className="pressable btn btn-secondary flex-1 justify-center h-[42px] !h-auto min-h-[42px] py-1 text-[13px]" onClick={() => act({ op: "rotate" })}>New code? Old one stops working</button>
                  : <button className="pressable btn btn-secondary flex-1 justify-center h-[42px]" onClick={() => setConfirm("rotate")}>Regenerate</button>}
              </div>
            </section>
          )}
          <section className="card !rounded-3xl p-5">
            <div className="lbl">Signed in as</div>
            <div className="mt-3 flex items-center gap-3"><Avatar m={t.members.find((x) => x.userId === me.userId) ?? { ...me, picture: null } as Member} i={0} small /><span className="min-w-0"><b className="block truncate">{me.name}</b><span className="block text-[13px] text-text-label truncate">{me.email}</span></span></div>
            <button className="pressable btn btn-secondary w-full justify-center mt-4" onClick={async () => {
              await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
              location.replace("/login");
            }}>Sign out</button>
          </section>
        </aside>
      </div>
    </>
  );
}

// Lavender shades only (green/orange/red are reserved for difficulty and warnings).
const SHADES = ["#C7B8FF", "#B5A3FF", "#D9D0FF", "#A593F5", "#E0D8FF", "#9C88F0"];
const Avatar = ({ m, i, small }: { m: Member; i: number; small?: boolean }) => {
  const sz = small ? "w-10 h-10" : "w-11 h-11";
  return (
    <span className={`relative ${sz} shrink-0`}>
      {m.picture
        // eslint-disable-next-line @next/next/no-img-element -- Google avatar URL, tiny
        ? <img src={m.picture} alt="" width={44} height={44} referrerPolicy="no-referrer" className={`${sz} rounded-full bg-raised`} />
        : <span aria-hidden className={`${sz} rounded-full grid place-items-center font-bold display text-[15px] text-[#15112B]`} style={{ background: SHADES[i % SHADES.length] }}>{m.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</span>}
      {m.online && !small && <i className="absolute -right-px -bottom-px w-3 h-3 rounded-full bg-primary border-[3px] border-card" />}
    </span>
  );
};

const RolePill = ({ role }: { role: Member["role"] }) =>
  <span className={`pill justify-self-start !h-auto py-1 px-[11px] font-bold ${role === "member" ? "pill-queued" : role === "lead" ? "bg-selected text-selected-text" : "bg-processing-bg text-processing-text"}`}>{ROLE_LABEL[role]}</span>;

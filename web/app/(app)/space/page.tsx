"use client";
// Team screen: who's on, roles (owner, admins, lead scouts, members), kick/promote, the join code, sign out.
import { useState } from "react";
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
      <PageTitle sub={<>{t.team.name}{t.team.ftcNumber ? <span className="num"> · {t.team.ftcNumber}</span> : null} · {t.members.length} members, {online} online</>}>Team</PageTitle>
      {err && <p role="alert" className="mb-4 text-[13px] text-review-text">{err}</p>}
      <div className="grid gap-4 lg:grid-cols-[1fr_320px] items-start">
        <section className="card" aria-label="Members">
          <ul>
            {t.members.map((m, i) => (
              <li key={m.userId} className={`flex items-center gap-3 px-4 py-3 ${i ? "border-t border-divider" : ""}`}>
                <Avatar m={m} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-medium truncate">{m.name}{m.userId === me.userId && <span className="label">(you)</span>}</div>
                  <div className="label truncate">{m.online ? <span className="text-good">● Online</span> : `Seen ${ago(m.lastSeen)}`} · {m.email}</div>
                </div>
                <RolePill role={m.role} />
                {/* Lead scouts make assignments and set up video; the owner and admins appoint them. */}
                {(m.role === "member" || m.role === "lead") && canSetRole(me.role, m.role, m.role === "lead" ? "member" : "lead") && (
                  <button className="pressable btn btn-secondary h-8 px-3 text-[12px]" onClick={() => act({ op: "role", userId: m.userId, role: m.role === "lead" ? "member" : "lead" })}>
                    {m.role === "lead" ? "Remove lead scout" : "Make lead scout"}
                  </button>
                )}
                {canSetRole(me.role, m.role, m.role === "admin" ? "member" : "admin") && (
                  <button className="pressable btn btn-secondary h-8 px-3 text-[12px]" onClick={() => act({ op: "role", userId: m.userId, role: m.role === "admin" ? "member" : "admin" })}>
                    {m.role === "admin" ? "Make member" : "Make admin"}
                  </button>
                )}
                {canKick(me.role, m.role) && m.userId !== me.userId && (
                  confirm === m.userId
                    ? <button className="pressable btn h-8 px-3 text-[12px] bg-bad text-[#241A03]" onClick={() => act({ op: "kick", userId: m.userId })}>Remove {m.name.split(" ")[0]}?</button>
                    : <button className="pressable btn btn-secondary h-8 px-3 text-[12px]" onClick={() => setConfirm(m.userId)}>Remove</button>
                )}
              </li>
            ))}
          </ul>
        </section>
        <aside className="grid gap-4">
          {lead && t.team.joinCode && (
            <section className="card p-5">
              <div className="label">Join code</div>
              <div className="num mt-2 text-[28px] tracking-[0.18em]">{t.team.joinCode}</div>
              <p className="mt-1 text-[13px] text-text-secondary">New teammates sign in with Google and enter this code.</p>
              <div className="mt-4 flex gap-2">
                <button className="pressable btn btn-primary h-9" onClick={async () => {
                  await navigator.clipboard?.writeText(t.team!.joinCode!).catch(() => {});
                  setCopied(true); setTimeout(() => setCopied(false), 1500);
                }}>{copied ? "Copied" : "Copy"}</button>
                {confirm === "rotate"
                  ? <button className="pressable btn btn-secondary h-9" onClick={() => act({ op: "rotate" })}>New code? Old one stops working</button>
                  : <button className="pressable btn btn-secondary h-9" onClick={() => setConfirm("rotate")}>Regenerate</button>}
              </div>
            </section>
          )}
          <section className="card p-5">
            <div className="label">Signed in as</div>
            <div className="mt-1 font-medium">{me.name}</div>
            <div className="label">{me.email}</div>
            <button className="pressable btn btn-secondary h-9 mt-4" onClick={async () => {
              await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
              location.replace("/login");
            }}>Sign out</button>
          </section>
        </aside>
      </div>
    </>
  );
}

const Avatar = ({ m }: { m: Member }) =>
  m.picture
    // eslint-disable-next-line @next/next/no-img-element -- Google avatar URL, tiny
    ? <img src={m.picture} alt="" width={36} height={36} referrerPolicy="no-referrer" className="w-9 h-9 rounded-full shrink-0 bg-raised" />
    : <span aria-hidden className="w-9 h-9 rounded-full shrink-0 bg-selected text-selected-text grid place-items-center font-medium">{m.name.slice(0, 1).toUpperCase()}</span>;

const RolePill = ({ role }: { role: Member["role"] }) =>
  <span className={`pill ${role === "member" ? "pill-queued" : role === "lead" ? "bg-selected text-selected-text" : "bg-processing-bg text-processing-text"}`}>{ROLE_LABEL[role]}</span>;

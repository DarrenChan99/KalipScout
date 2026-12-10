"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTeam } from "@/lib/team-client";

const I = {
  home: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4-4" /></>,
  events: <path d="M4 7h16M4 7v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7M4 7l1-3h14l1 3M9 12h6" />,
  teams: <><circle cx="9" cy="9" r="3.2" /><circle cx="16.5" cy="10" r="2.5" /><path d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5M15 14.6c2.3-.3 4.4.9 5.3 3.4" /></>,
  scout: <><rect x="5.5" y="4.5" width="13" height="16" rx="2" /><path d="M9 4.5V3.5h6v1M9 10h6M9 14h4" /></>,
  record: <circle cx="12" cy="12" r="5" fill="currentColor" stroke="none" />,
  team: <><path d="M12 3.5 19.5 7v5c0 4.2-3.2 7.4-7.5 8.5C7.7 19.4 4.5 16.2 4.5 12V7Z" /><path d="m9 12 2 2 4-4" /></>,
};
type Key = keyof typeof I;

// Match and pit scouting live in each event's Scout tab; the Scout button jumps straight there.
const SCOUTING = (p: string) => /^\/events\/[^/]+\/[^/]+\/scout/.test(p);

const TABS: { key: Key; label: string; href: string; on: (p: string) => boolean }[] = [
  { key: "home", label: "Home", href: "/", on: (p) => p === "/" },
  { key: "events", label: "Events", href: "/events", on: (p) => p.startsWith("/events") && !SCOUTING(p) },
  { key: "scout", label: "Scout", href: "/scout", on: (p) => p === "/scout" || SCOUTING(p) },
  { key: "teams", label: "Teams", href: "/teams", on: (p) => p === "/teams" },
  { key: "record", label: "Record", href: "/record", on: (p) => p.startsWith("/record") },
  { key: "team", label: "Team", href: "/space", on: (p) => p.startsWith("/space") },
];

// Phone order keeps the round Record button in the middle.
const PHONE: Key[] = ["home", "events", "record", "scout", "team"];

const Icon = ({ k, size = 22 }: { k: Key; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden>{I[k]}</svg>
);

export function Sidebar() {
  const p = usePathname();
  const [t] = useTeam();
  // Sign-in off (scouting laptop): no team record, so the home team.
  const guest = t?.status === 401; // signed out: events and matches only
  const team = t?.team ?? (t && !t.me && !guest ? { name: "BIOBUZZ", ftcNumber: 23346 } : null);
  return (
    <aside className="hidden md:flex relative z-20 w-[240px] shrink-0 sticky top-0 h-screen flex-col gap-6 p-4 bg-sidebar/80 backdrop-blur-md border-r border-hairline">
      <Brand />
      <nav className="flex flex-col gap-0.5">
        {TABS.filter((x) => !guest || x.key === "events" || x.key === "home").map((t) => {
          const on = t.on(p);
          return (
            <Link key={t.key} href={t.href} aria-current={on ? "page" : undefined}
              className={`pressable h-10 px-3 rounded-[var(--radius-control)] flex items-center gap-3 text-[14px] ${
                on ? "bg-raised text-text" : "text-text-secondary hover:bg-row-hover hover:text-text"}`}>
              <span className={t.key === "record" ? "text-action" : on ? "text-[#9D86FF]" : "text-text-label"}><Icon k={t.key} size={20} /></span>
              {t.label}
            </Link>
          );
        })}
      </nav>
      {guest ? (
        <div className="mt-auto card p-3 text-[12px]">
          <div className="label">Browsing as a guest</div>
          <p className="mt-1 text-text-secondary">Events, rankings and matches are open to everyone. Sign in with your team to scout.</p>
          <a href="/login" className="pressable mt-2 h-8 rounded-[var(--radius-control)] bg-action text-white grid place-items-center font-medium">Sign in</a>
        </div>
      ) : (
      <div className="mt-auto card p-3 text-[12px]">
        <div className="label">Your team</div>
        <div className="mt-1 font-medium min-h-[20px]">{team?.name} <span className="num text-text-secondary">{team?.ftcNumber}</span></div>
      </div>
      )}
    </aside>
  );
}

function Brand() {
  return (
    <Link href="/" aria-label="KalipScout home" className="pressable flex items-center gap-2.5 px-2 pt-1">
      {/* eslint-disable-next-line @next/next/no-img-element -- static SVG, no optimisation needed */}
      <img src="/logo.svg" alt="" width={56} height={26} className="shrink-0" />
      <div className="leading-tight whitespace-nowrap">
        <div className="text-[15px] font-semibold display">KalipScout</div>
        <div className="label">Vision scouting for FTC</div>
      </div>
    </Link>
  );
}

export function TabBar() {
  const p = usePathname();
  const [t] = useTeam();
  if (t?.status === 401) // guest: Events, and a way in
    return (
      <nav className="md:hidden glass fixed bottom-0 inset-x-0 z-40 border-t border-hairline pb-[max(env(safe-area-inset-bottom),8px)]">
        <ul className="grid grid-cols-3 h-[56px]">
          <li><Link href="/" className="pressable h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-text-label">
            <Icon k="home" />Home</Link></li>
          <li><Link href="/events" aria-current={p.startsWith("/events") ? "page" : undefined}
            className="pressable h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-text">
            <span className="text-[#9D86FF]"><Icon k="events" /></span>Events</Link></li>
          <li><a href="/login" className="pressable h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-text-label">
            <Icon k="team" />Sign in</a></li>
        </ul>
      </nav>
    );
  return (
    <nav className="md:hidden glass fixed bottom-0 inset-x-0 z-40 border-t border-hairline pb-[max(env(safe-area-inset-bottom),8px)]">
      <ul className="grid grid-cols-5 h-[56px]">
        {PHONE.map((k) => TABS.find((x) => x.key === k)!).map((t) => {
          const on = t.on(p);
          if (t.key === "record")
            return (
              <li key={t.key} className="grid place-items-center">
                <Link href={t.href} aria-label="Record" aria-current={on ? "page" : undefined}
                  className="pressable -mt-5 w-14 h-14 rounded-full bg-action text-white grid place-items-center shadow-[0_6px_20px_rgb(110_80_255/.45),0_0_0_4px_var(--color-canvas)]">
                  <span className="w-5 h-5 rounded-full bg-white" />
                </Link>
              </li>
            );
          return (
            <li key={t.key}>
              <Link href={t.href} aria-current={on ? "page" : undefined}
                className={`pressable h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${on ? "text-text" : "text-text-label"}`}>
                <span className={on ? "text-[#9D86FF]" : ""}><Icon k={t.key} /></span>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

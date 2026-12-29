"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTeam } from "@/lib/team-client";
import { Icon } from "@/components/Icon";

type Key = "home" | "events" | "leaderboard" | "teams" | "scout" | "practice" | "vision" | "record" | "team";
// Record is a video camera everywhere (spec 012 FR-10).
const ICON = { home: "home", events: "events", leaderboard: "rank", scout: "scout", practice: "practice", teams: "teams", vision: "field", record: "video", team: "team" } as const;

// Match and pit scouting live in each event's Scout tab; the Scout button jumps straight there.
const SCOUTING = (p: string) => /^\/events\/[^/]+\/[^/]+\/scout/.test(p);

const TABS: { key: Key; label: string; href: string; on: (p: string) => boolean }[] = [
  { key: "home", label: "Home", href: "/", on: (p) => p === "/" },
  { key: "events", label: "Events", href: "/events", on: (p) => p.startsWith("/events") && !SCOUTING(p) },
  { key: "leaderboard", label: "Leaderboard", href: "/leaderboard", on: (p) => p.startsWith("/leaderboard") },
  { key: "scout", label: "Scout", href: "/scout", on: (p) => p === "/scout" || SCOUTING(p) },
  { key: "practice", label: "Practice", href: "/practice", on: (p) => p.startsWith("/practice") },
  { key: "teams", label: "Teams", href: "/teams", on: (p) => p === "/teams" },
  { key: "vision", label: "Vision", href: "/vision/videos", on: (p) => p.startsWith("/vision") },
  { key: "record", label: "Record", href: "/record", on: (p) => p.startsWith("/record") },
  { key: "team", label: "Team", href: "/space", on: (p) => p.startsWith("/space") },
];

// Phone order keeps the round Vision button in the middle. Practice has no slot of its own there: it lives under
// Scout (the Scouting · Practice switch at the top of both screens), so Scout stays lit on /practice.
// Leaderboard is under Events the same way (EventsSwitch).
const phoneOn = (k: Key, p: string) => TABS.find((x) => x.key === k)!.on(p) || (k === "scout" && p.startsWith("/practice") || k === "vision" && p.startsWith("/record") || k === "events" && p.startsWith("/leaderboard"));
// The Vision API and its worker only run on this computer (app/api/vision), so the online site keeps Record there and has no Vision tab.
const LOCAL = process.env.NODE_ENV === "development";
const MIDDLE: Key = LOCAL ? "vision" : "record";
const PHONE: Key[] = ["home", "events", MIDDLE, "scout", "team"];

export function Sidebar() {
  const p = usePathname();
  const [t] = useTeam();
  // Sign-in off (scouting laptop): no team record, so the home team.
  const guest = t?.status === 401; // signed out: events and matches only
  const team = t?.team ?? (t && !t.me && !guest ? { name: "BIOBUZZ", ftcNumber: 23346 } : null);
  return (
    <aside className="hidden md:flex relative z-20 w-[220px] shrink-0 sticky top-0 h-screen flex-col gap-1 px-3.5 py-6 bg-sidebar/85 backdrop-blur-md border-r-2 border-raised">
      <Brand />
      <nav className="flex flex-col gap-1">
        {TABS.filter((x) => (LOCAL || x.key !== "vision") && (!guest || x.key === "events" || x.key === "home")).map((t) => {
          const on = t.on(p);
          return (
            <Link key={t.key} href={t.href} aria-current={on ? "page" : undefined}
              className={`h-[46px] px-3 rounded-[14px] flex items-center gap-3 text-[16px] font-semibold border-2 transition-[transform,box-shadow] duration-100 active:translate-y-[3px] active:shadow-none ${
                on ? "bg-raised border-control-border text-text shadow-[0_4px_0_var(--color-ink)]" : "border-transparent text-text-secondary hover:bg-row-hover hover:text-text"}`}>
              <span className={on ? "text-primary" : "text-text-label"}><Icon k={ICON[t.key]} size={19} /></span>
              {t.label}
            </Link>
          );
        })}
      </nav>
      {guest ? (
        <div className="mt-auto rounded-[16px] border-2 border-[#2A2A30] bg-card px-4 py-3.5 text-[13px]">
          <div className="lbl">Browsing as a guest</div>
          <p className="mt-1 text-text-secondary">Events, rankings and matches are open to everyone. Sign in with your team to scout.</p>
          <a href="/login" className="btn btn-primary mt-3 h-9 w-full justify-center">Sign in</a>
        </div>
      ) : (
      <div className="mt-auto rounded-[16px] border-2 border-[#2A2A30] bg-card px-4 py-3.5">
        <div className="lbl">Your team</div>
        <div className="mt-1 text-[16px] font-bold min-h-[22px] truncate">{team?.name} <span className="num text-primary">{team?.ftcNumber}</span></div>
      </div>
      )}
    </aside>
  );
}

function Brand() {
  return (
    <Link href="/" aria-label="KalipScout home" className="flex items-center gap-2 px-2.5 pb-5">
      {/* eslint-disable-next-line @next/next/no-img-element -- static SVG, no optimisation needed */}
      <img src="/logo.svg" alt="" width={40} height={19} className="shrink-0" />
      <span className="font-[family-name:var(--font-display)] italic font-extrabold text-[21px] tracking-[-0.02em]">KalipScout</span>
    </Link>
  );
}

const barItem = (on: boolean) => `h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${on ? "text-text" : "text-text-label"}`;

export function TabBar() {
  const p = usePathname();
  const [t] = useTeam();
  if (t?.status === 401) // guest: Events, and a way in
    return (
      <nav className="md:hidden glass fixed bottom-0 inset-x-0 z-40 border-t-2 border-raised pb-[max(env(safe-area-inset-bottom),8px)]">
        <ul className="grid grid-cols-3 h-[60px]">
          <li><Link href="/" aria-current={p === "/" ? "page" : undefined} className={barItem(p === "/")}>
            <span className={p === "/" ? "text-primary" : ""}><Icon k="home" size={22} /></span>Home</Link></li>
          <li><Link href="/events" aria-current={p.startsWith("/events") ? "page" : undefined} className={barItem(p.startsWith("/events"))}>
            <span className={p.startsWith("/events") ? "text-primary" : ""}><Icon k="events" size={22} /></span>Events</Link></li>
          <li><a href="/login" className={barItem(false)}><Icon k="team" size={22} />Sign in</a></li>
        </ul>
      </nav>
    );
  return (
    <nav className="md:hidden glass fixed bottom-0 inset-x-0 z-40 border-t-2 border-raised pb-[max(env(safe-area-inset-bottom),8px)]">
      <ul className="grid grid-cols-5 h-[60px]">
        {PHONE.map((k) => TABS.find((x) => x.key === k)!).map((t) => {
          const on = phoneOn(t.key, p);
          if (t.key === MIDDLE)
            return (
              <li key={t.key} className="grid place-items-center">
                <Link href={t.href} aria-label={t.label} aria-current={on ? "page" : undefined}
                  className="-mt-[22px] w-[58px] h-[58px] rounded-full bg-primary text-on-primary grid place-items-center shadow-[0_4px_0_var(--color-primary-lip),0_0_0_4px_var(--color-canvas)] transition-[transform,box-shadow] duration-100 active:translate-y-[3px] active:shadow-[0_0_0_4px_var(--color-canvas)]">
                  <Icon k="video" size={26} />
                </Link>
              </li>
            );
          return (
            <li key={t.key}>
              <Link href={t.href} aria-current={on ? "page" : undefined} className={barItem(on)}>
                <span className={on ? "text-primary" : ""}><Icon k={ICON[t.key]} size={22} /></span>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

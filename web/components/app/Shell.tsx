"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const I = {
  events: <path d="M4 7h16M4 7v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7M4 7l1-3h14l1 3M9 12h6" />,
  teams: <><circle cx="9" cy="9" r="3.2" /><circle cx="16.5" cy="10" r="2.5" /><path d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5M15 14.6c2.3-.3 4.4.9 5.3 3.4" /></>,
  record: <circle cx="12" cy="12" r="5" fill="currentColor" stroke="none" />,
  album: <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="m3.5 15 4.5-4 4 3.5 3-2.5 5.5 4.5" /><circle cx="15.5" cy="8.5" r="1.4" /></>,
  team: <><path d="M12 3.5 19.5 7v5c0 4.2-3.2 7.4-7.5 8.5C7.7 19.4 4.5 16.2 4.5 12V7Z" /><path d="m9 12 2 2 4-4" /></>,
};
type Key = keyof typeof I;

const TABS: { key: Key; label: string; href: string; on: (p: string) => boolean }[] = [
  { key: "events", label: "Events", href: "/events/USCANOBEQ", on: (p) => p.startsWith("/events") },
  { key: "teams", label: "Teams", href: "/explore", on: (p) => p.startsWith("/explore") || p.startsWith("/compare") },
  { key: "record", label: "Record", href: "/record", on: (p) => p.startsWith("/record") },
  { key: "album", label: "Album", href: "/album", on: (p) => p.startsWith("/album") },
  { key: "team", label: "Team", href: "/space", on: (p) => p.startsWith("/space") },
];

const Icon = ({ k, size = 22 }: { k: Key; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden>{I[k]}</svg>
);

export function Sidebar() {
  const p = usePathname();
  return (
    <aside className="hidden md:flex w-[240px] shrink-0 sticky top-0 h-screen flex-col gap-6 p-4 bg-sidebar border-r border-hairline">
      <Brand />
      <nav className="flex flex-col gap-0.5">
        {TABS.map((t) => {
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
      <div className="mt-auto card p-3 text-[12px]">
        <div className="label">Your team</div>
        <div className="mt-1 font-medium">BIOBUZZ <span className="num text-text-secondary">23346</span></div>
        <div className="mt-2 flex items-center gap-2 text-text-secondary"><span className="w-1.5 h-1.5 rounded-full bg-good" />Worker online · Mac</div>
      </div>
    </aside>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-2 pt-1">
      <span className="w-7 h-7 rounded-[8px] bg-action grid place-items-center">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round"><path d="M4 18 10 6l4 8 2-4 4 8" /></svg>
      </span>
      <div className="leading-tight">
        <div className="text-[15px] font-semibold display">KalipScout</div>
        <div className="label">Vision scouting for FTC</div>
      </div>
    </div>
  );
}

export function TabBar() {
  const p = usePathname();
  return (
    <nav className="md:hidden glass fixed bottom-0 inset-x-0 z-40 border-t border-hairline pb-[max(env(safe-area-inset-bottom),8px)]">
      <ul className="grid grid-cols-5 h-[56px]">
        {TABS.map((t) => {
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

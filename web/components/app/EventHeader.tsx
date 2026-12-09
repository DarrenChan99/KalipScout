import Link from "next/link";
import type { EventData } from "@/lib/fixtures/event";
import { ftcscoutEvent } from "@/lib/ftcscout";

export function EventHeader({ e, tab }: { e: EventData; tab: "favorites" | "matches" | "alliances" }) {
  const quals = e.matches.length;
  const status = e.played === 0 ? "Upcoming" : e.played < quals ? "Live" : "Final";
  const tabs = [["favorites", "Favorites", ""], ["matches", "Matches", "/matches"], ["alliances", "Alliances", "/alliances"]] as const;
  return (
    <header className="mb-6 md:mb-8">
      <div className="label flex items-center gap-2">
        {status === "Live"
          ? <span className="inline-flex items-center gap-1.5 text-good"><span className="w-1.5 h-1.5 rounded-full bg-good" />Live</span>
          : <span>{status}</span>}
        <span>·</span><span className="num">{e.date}</span><span className="hidden sm:inline">· {e.venue}</span>
      </div>
      <h1 className="mt-1.5 text-[30px] md:text-[34px] font-bold display leading-[1.1]">{e.name}</h1>
      <div className="mt-1 text-text-secondary text-[14px]">
        <span className="num">{e.played}</span> of <span className="num">{quals}</span> quals played · <span className="num">{e.teams.length}</span> teams ·{" "}
        <a href={ftcscoutEvent(e.code)} target="_blank" rel="noreferrer" className="text-link">FTCScout ↗</a>
      </div>
      <nav className="seg mt-5" aria-label="Event sections">
        {tabs.map(([k, label, href]) => (
          <Link key={k} href={`/events/${e.code}${href}`} aria-current={tab === k ? "page" : undefined} className="pressable">{label}</Link>
        ))}
      </nav>
    </header>
  );
}

export function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="card px-4 py-3.5 md:px-5 md:py-4 min-w-0">
      <div className="label">{label}</div>
      <div className="mt-1 text-[24px] md:text-[28px] font-semibold num leading-none tracking-tight">{value}</div>
      {sub && <div className="mt-1.5 text-[12px] text-text-secondary truncate">{sub}</div>}
    </div>
  );
}

/** Loading skeleton: card-shaped blocks, no spinner. */
export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="animate-pulse">
      <div className="h-3 w-40 rounded bg-raised" />
      <div className="mt-3 h-8 w-72 max-w-full rounded bg-raised" />
      <div className="mt-8 grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((i) => <div key={i} className="card h-[92px]" />)}
      </div>
      <div className="card mt-6 h-[420px]" />
    </div>
  );
}

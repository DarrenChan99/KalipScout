"use client";
// Events · Leaderboard, on phones only: the bottom bar has no slot for Leaderboard (laptops have it in the sidebar).
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTeam } from "@/lib/team-client";

export function EventsSwitch() {
  const board = usePathname().startsWith("/leaderboard");
  const [t] = useTeam();
  if (t?.status === 401) return null; // guests only have Events
  const L = "no-underline !text-text-secondary hover:!text-text aria-[current=page]:!text-on-primary";
  return (
    <nav className="seg md:!hidden mb-4" aria-label="Events or leaderboard">
      <Link className={L} href="/events" aria-current={board ? undefined : "page"}>Events</Link>
      <Link className={L} href="/leaderboard" aria-current={board ? "page" : undefined}>Leaderboard</Link>
    </nav>
  );
}

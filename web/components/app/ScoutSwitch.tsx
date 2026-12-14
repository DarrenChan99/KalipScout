"use client";
// Scouting · Practice: one switch at the top of /scout and /practice, so practice runs are one tap from the Scout tab
// (phones have no tab slot for Practice; laptops also get it in the sidebar).
import Link from "next/link";
import { usePathname } from "next/navigation";

// Pinned colours: the scouting views colour every link.
const L = "no-underline !text-text-secondary hover:!text-text aria-[current=page]:!text-on-primary";

export function ScoutSwitch({ className = "" }: { className?: string }) {
  const practice = usePathname().startsWith("/practice");
  return (
    <nav className={`seg ${className}`} aria-label="Scouting or practice">
      <Link className={L} href="/scout" aria-current={practice ? undefined : "page"}>Scouting</Link>
      <Link className={L} href="/practice" aria-current={practice ? "page" : undefined}>Practice</Link>
    </nav>
  );
}

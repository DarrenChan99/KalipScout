"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/vision", label: "Matches", match: (p: string) => p.startsWith("/vision") || p.startsWith("/m/") },
  { href: "/teams", label: "Teams", match: (p: string) => p.startsWith("/teams") || p.startsWith("/t/") },
  { href: "/calibrate", label: "Calibration", match: (p: string) => p.startsWith("/calibrate") },
];

export function Nav() {
  const p = usePathname();
  return (
    <nav className="flex flex-wrap md:flex-col gap-1">
      {items.map((it) => {
        const on = it.match(p);
        return (
          <Link
            key={it.href}
            href={it.href}
            aria-current={on ? "page" : undefined}
            className={`h-10 px-3 rounded-[var(--radius-control)] flex items-center text-[14px] ${
              on ? "bg-raised text-text" : "text-text-label hover:bg-row-hover hover:text-text"
            }`}
          >
            <span className={`mr-3 inline-block w-1.5 h-1.5 rounded-full ${on ? "bg-primary" : "bg-text-label/50"}`} />
            {it.label}
          </Link>
        );
      })}
    </nav>
  );
}

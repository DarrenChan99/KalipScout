import type { ReactNode } from "react";

export function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <header className="mb-6">
      <h1 className="text-[28px] font-semibold tracking-[-0.02em]">{children}</h1>
      {sub && <p className="text-text-secondary mt-1">{sub}</p>}
    </header>
  );
}

export function Card({ title, children, className = "" }: { title?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card p-5 ${className}`}>
      {title && <h2 className="text-[14px] font-medium mb-3.5">{title}</h2>}
      {children}
    </section>
  );
}

export function Team({ n, alliance }: { n: string | number | null; alliance: "red" | "blue" }) {
  return (
    <span className="num">
      <span className="sq" style={{ background: `var(--color-${alliance})` }} />
      {n ?? "[—]"}
    </span>
  );
}

export const yesNo = (v: boolean | null | undefined) => (v == null ? "[—]" : v ? "Yes" : "No");

export function NoDb() {
  return (
    <div className="card p-5 text-text-body">
      DATABASE_URL is not set. Add it to <code className="num">web/.env.local</code> (Neon connection string) and
      restart.
    </div>
  );
}

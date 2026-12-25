import { Suspense } from "react";
import { Nav } from "@/components/Nav";

export default function LegacyLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen md:flex">
      <aside className="md:w-[240px] md:min-h-screen shrink-0 bg-sidebar border-b md:border-b-0 md:border-r border-hairline p-4 flex flex-col gap-2 md:gap-4">
        <div className="px-2 py-1">
          <div className="text-[15px] font-semibold tracking-tight">Kalipso Scout</div>
          <div className="text-[12px] text-text-label">23346 · BIOBUZZ vision</div>
        </div>
        <Suspense fallback={<nav className="h-10" />}>
          <Nav />
        </Suspense>
      </aside>
      {/* Pages read params and the DB at request time; under cacheComponents that must be inside Suspense. */}
      <main className="flex-1 min-w-0 px-4 md:px-10 pt-8 pb-16 max-w-[1400px]"><Suspense>{children}</Suspense></main>
    </div>
  );
}

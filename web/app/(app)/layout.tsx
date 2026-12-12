import { Suspense } from "react";
import { Sidebar, TabBar } from "@/components/app/Shell";
import { SpaceBackdrop, Voyage } from "@/components/ascii/Space";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen md:flex">
      <Suspense fallback={null}><SpaceBackdrop /></Suspense>
      <Suspense fallback={<div className="hidden md:block w-[220px]" />}><Sidebar /></Suspense>
      <main className="relative z-10 flex-1 min-w-0 px-4 md:px-10 pt-6 md:pt-10 pb-[120px] md:pb-16">
        <div className="max-w-[1280px] mx-auto"><Suspense><Voyage>{children}</Voyage></Suspense></div>
      </main>
      <Suspense fallback={null}><TabBar /></Suspense>
    </div>
  );
}

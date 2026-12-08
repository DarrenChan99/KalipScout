import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { Nav } from "@/components/Nav";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"], weight: ["400", "500", "600"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: "Kalipso Scout",
  description: "Vision scouting for FTC 23346 · BIOBUZZ",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
      <body className="min-h-screen md:flex">
        <aside className="md:w-[240px] md:min-h-screen shrink-0 bg-sidebar border-b md:border-b-0 md:border-r border-[#1A1826] p-4 flex md:flex-col gap-4">
          <div className="px-2 py-1">
            <div className="text-[15px] font-semibold tracking-tight">Kalipso Scout</div>
            <div className="text-[12px] text-text-label">23346 · BIOBUZZ vision</div>
          </div>
          <Suspense fallback={<nav className="h-10" />}>
            <Nav />
          </Suspense>
        </aside>
        <main className="flex-1 min-w-0 px-4 md:px-10 pt-8 pb-16 max-w-[1400px]">{children}</main>
      </body>
    </html>
  );
}

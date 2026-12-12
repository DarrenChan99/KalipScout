import type { Metadata } from "next";
import { Figtree, JetBrains_Mono, Lexend } from "next/font/google";
import "./globals.css";

// Spec 012 FR-2: Lexend for headings and numbers, Figtree for body, JetBrains Mono for ASCII art only.
const lexend = Lexend({ variable: "--font-lexend", subsets: ["latin"], weight: ["500", "600", "700", "800"] });
const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], weight: ["400", "700"] });

export const metadata: Metadata = {
  title: "Kalipso Scout",
  description: "Vision scouting for FTC 23346 · BIOBUZZ",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${lexend.variable} ${figtree.variable} ${jetbrains.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}

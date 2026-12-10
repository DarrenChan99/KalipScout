"use client";
import { useEffect, useState } from "react";
import { DeepSpace } from "@/components/ascii/Ascii";
import { Scramble } from "@/components/ascii/Loader";
import { AlienShip } from "@/components/AlienShip";
import { Arrival, depart } from "@/components/ascii/Space";

const ERRORS: Record<string, string> = {
  cancelled: "Sign-in was cancelled. Try again when you're ready.",
  expired: "That sign-in took too long. Try again.",
  google: "Google didn't confirm that account. Try again, or use another account.",
};

export default function Login() {
  const [error, setError] = useState("");
  const [word, setWord] = useState("");
  const [going, setGoing] = useState(false);
  useEffect(() => {
    setError(ERRORS[new URLSearchParams(location.search).get("error") ?? ""] ?? "");
    const id = setTimeout(() => setWord("KALIPSO"), 250);
    return () => clearTimeout(id);
  }, []);

  return (
    <main className="fixed inset-0 bg-canvas overflow-hidden">
      <DeepSpace />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgb(11_11_16/0.55),transparent_70%)]" />
      <div className="relative h-full flex flex-col items-center justify-center gap-8 px-4">
        <div className="text-center">
          <h1 className="num text-[clamp(40px,9vw,76px)] font-medium tracking-[0.18em] leading-none text-text min-h-[1em]" aria-label="Kalipso">
            <Scramble text={word} ms={1100} />
          </h1>
          <p className="mt-3 label tracking-[0.3em] uppercase">Vision scouting for FTC</p>
        </div>
        <div className="glass w-full max-w-[360px] rounded-[var(--radius-card)] p-6 shadow-[0_0_0_1px_var(--color-hairline),0_30px_80px_rgb(0_0_0/.55)]">
          <a href="/api/auth/google" onClick={() => setGoing(true)} aria-busy={going}
            className="pressable btn w-full justify-center bg-white text-[#1f1f1f] hover:bg-[#f2f2f2] aria-busy:opacity-70">
            <GoogleG />{going ? "Opening Google…" : "Continue with Google"}
          </a>
          {error && <p role="alert" className="mt-3 text-[13px] text-review-text">{error}</p>}
        </div>
        <a href="/events" onClick={depart} className="pressable text-[13px] text-text-secondary hover:text-text underline-offset-4 hover:underline">
          Just looking? Browse events and matches without signing in
        </a>
      </div>
      <AlienShip />
      <Arrival />
    </main>
  );
}

const GoogleG = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
    <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
  </svg>
);

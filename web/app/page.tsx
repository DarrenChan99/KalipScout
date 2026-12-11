"use client";
// Home: full screen, outside the app shell. The deep-space scene (black hole and all) with one search box for teams and events.
// Teams come from FTCScout (by number or name) and open their history page (/teams/1234); events come from
// FIRST and open the event. Public, like events and matches.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { DeepSpace } from "@/components/ascii/Ascii";
import { Scramble } from "@/components/ascii/Loader";
import { AlienShip } from "@/components/AlienShip";
import { AsciiGlitch } from "@/components/AsciiGlitch";
import { voyageTo } from "@/components/ascii/Space";
import { useTeam } from "@/lib/team-client";
import { SEASONS, searchEvents, type EventHit } from "@/scout/lib/api";
import { searchTeams, topTeams, type TeamHit } from "@/scout/lib/ftcscout";

const SEASON = SEASONS[0].year;
const KALIPSO = { number: 23346, name: "Kalipso Robotics" }; // our team: the UFO easter egg favours it
type Hit = { kind: "team"; t: TeamHit } | { kind: "event"; e: EventHit };
const where = (l: { city: string | null; state: string | null; country?: string | null } | null) =>
  [l?.city, l?.state, l?.country && l.country !== "USA" ? l.country : null].filter(Boolean).join(", ");
const fmtDate = (d: string) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString([], { month: "short", day: "numeric" }) : "");

export default function Home() {
  const [word, setWord] = useState("");
  useEffect(() => { const id = setTimeout(() => setWord("KALIPSCOUT"), 250); return () => clearTimeout(id); }, []);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState(0);
  // UFO easter egg: throw the alien into the search bar. It gulps it, glitches, and coughs up a random
  // top-100 team from this season or last.
  const bar = useRef<HTMLDivElement>(null);
  const [gulp, setGulp] = useState(false);
  const [glitch, setGlitch] = useState<{ text: string | null; n?: number; season?: number } | null>(null);
  // The alien bounced off the bar: dent it the way the alien was going, with a violet/teal split, and spring back.
  const bump = (dx: number, dy: number, hard: number) => {
    const b = bar.current;
    if (!b?.animate) return;
    const len = Math.hypot(dx, dy) || 1, d = 2 + 6 * hard;
    const tx = (dx / len) * d, ty = (dy / len) * d;
    b.animate([
      { transform: "none" },
      { transform: `translate(${tx}px, ${ty}px) scale(${1 - 0.015 * hard})`, boxShadow: `${-tx}px 0 0 #7d62ff, ${tx}px 0 0 #4fb3bf, 0 0 ${30 * hard}px rgb(142 117 255 / .45)`, offset: 0.25 },
      { transform: `translate(${-tx * 0.4}px, ${-ty * 0.4}px)`, offset: 0.6 },
      { transform: "none" },
    ], { duration: 260 + 200 * hard, easing: "ease-out" });
  };
  const swallowed = async () => {
    setGulp(false);
    setGlitch({ text: null });
    // Home-team bias: about one throw in four, it's always Kalipso.
    if (Math.random() < 0.25) { setGlitch({ text: KALIPSO.name, n: KALIPSO.number, season: SEASON }); return; }
    const order = Math.random() < 0.5 ? [SEASON, SEASON - 1] : [SEASON - 1, SEASON];
    for (const season of order) {
      const top = await topTeams(season).catch(() => []);
      if (top.length >= 10) {
        const t = top[Math.floor(Math.random() * top.length)];
        setGlitch({ text: t.name || `Team ${t.number}`, n: t.number, season });
        return;
      }
    }
    setGlitch({ text: KALIPSO.name, n: KALIPSO.number, season: SEASON }); // no signal: fall back home
  };
  const glitchDone = () => {
    const g = glitch;
    setGlitch(null);
    if (g?.n) { setQ(g.text ?? String(g.n)); const n = g.n, season = g.season ?? SEASON; setTimeout(() => voyageTo(`/teams/${n}?season=${season}`), 700); }
  };
  const [t] = useTeam();
  const guest = t?.status === 401;
  const input = useRef<HTMLInputElement>(null);

  // "/" focuses the search box, like the key hint says
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) { e.preventDefault(); input.current?.focus(); } };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);

  // Search as you type (debounced). Teams and events in parallel; either can fail on its own.
  useEffect(() => {
    const s = q.trim();
    if (s.length < 2 && !/^\d+$/.test(s)) { setHits(null); return; }
    let live = true;
    setBusy(true);
    const id = setTimeout(async () => {
      const [ts, es] = await Promise.all([
        searchTeams(s).catch(() => [] as TeamHit[]),
        /^\d+$/.test(s) ? Promise.resolve([] as EventHit[]) : searchEvents(SEASON, s).catch(() => [] as EventHit[]),
      ]);
      if (!live) return;
      setHits([...ts.slice(0, 6).map((t): Hit => ({ kind: "team", t })), ...es.slice(0, 6).map((e): Hit => ({ kind: "event", e }))]);
      setSel(0);
      setBusy(false);
    }, 250);
    return () => { live = false; clearTimeout(id); };
  }, [q]);

  // Picking a result takes you into the app: a team opens its history page (every season, event and match),
  // an event opens the event.
  const open = (h: Hit) => {
    if (h.kind === "team") { setHits(null); voyageTo(`/teams/${h.t.number}`); }
    else voyageTo(`/events/${SEASON}/${encodeURIComponent(h.e.code)}`);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (!hits?.length) {
      // A bare event code still works: Enter opens it
      if (e.key === "Enter" && /^[a-z0-9]{4,}$/i.test(q.trim()) && !/^\d+$/.test(q.trim())) voyageTo(`/events/${SEASON}/${q.trim().toUpperCase()}`);
      return;
    }
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((i) => Math.min(hits.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); open(hits[sel]); }
  };

  return (
    <main className="fixed inset-0 bg-canvas overflow-hidden">
      <DeepSpace />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgb(11_11_16/0.6),transparent_70%)]" />
      <div className="relative h-full flex flex-col items-center px-4 pt-[16vh] gap-7 overflow-y-auto pb-16">
        <div className="text-center">
          <h1 className="display text-[clamp(40px,9vw,80px)] font-extrabold tracking-[0.06em] leading-none text-text min-h-[1em] m-0" aria-label="KalipScout">
            <Scramble text={word} ms={1100} />
          </h1>
          <p className="lbl mt-4 tracking-[0.3em]">Vision scouting for FTC</p>
        </div>

        <div className="w-full max-w-[600px]">
          <div ref={bar} className={`relative rounded-[20px] bg-card/90 backdrop-blur-md border-2 border-control-border shadow-[0_4px_0_var(--color-ink),0_30px_80px_rgb(0_0_0/.55)] focus-within:border-primary ${gulp ? "ufo-gulp" : ""} ${glitch ? "ufo-shake" : ""}`}>
            <label className="flex items-center gap-3 h-[60px] px-5">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden className="text-primary shrink-0"><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4-4" /></svg>
              <input ref={input} autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
                placeholder="Team number, team name or event" aria-label="Search teams and events"
                role="combobox" aria-expanded={!!hits?.length} aria-controls="home-hits" autoComplete="off" spellCheck={false}
                className="flex-1 min-w-0 bg-transparent outline-none text-[17px] md:text-[19px] font-medium text-text placeholder:text-text-label" />
              {!q && <span className="kb hidden md:inline-flex">/</span>}
              {busy && <span className="label">…</span>}
            </label>
            {glitch && <div className="absolute inset-x-0 top-0 h-[60px] z-10"><AsciiGlitch text={glitch.text} onDone={glitchDone} /></div>}
            {hits && (
              <ul id="home-hits" role="listbox" className="border-t border-hairline max-h-[50vh] overflow-y-auto py-1">
                {!hits.length && !busy && <li className="px-4 py-3 text-[13px] text-text-secondary">Nothing found. Try a team number, or an event code like USCANOBEQ.</li>}
                {hits.map((h, i) => (
                  <li key={h.kind === "team" ? `t${h.t.number}` : `e${h.e.code}`} role="option" aria-selected={i === sel}>
                    <button onMouseEnter={() => setSel(i)} onClick={() => open(h)}
                      className={`w-full text-left px-4 py-2.5 flex items-center gap-3 ${i === sel ? "bg-row-hover" : ""}`}>
                      <span className="label w-12 shrink-0">{h.kind === "team" ? "Team" : "Event"}</span>
                      {h.kind === "team" ? (
                        <span className="min-w-0 truncate"><b className="num">{h.t.number}</b> <span className="text-text">{h.t.name}</span> <span className="text-text-label text-[12px]">{where(h.t.location)}</span></span>
                      ) : (
                        <span className="min-w-0 truncate"><span className="text-text">{h.e.name}</span> <span className="num text-text-label text-[12px]">{h.e.code} · {fmtDate(h.e.start)}</span></span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 text-[14px] text-text-label -mt-3">
          Try
          {["23346", "San Diego league", "USCAFFFAQ"].map((x) => (
            <button key={x} onClick={() => { setQ(x); input.current?.focus(); }}
              className="pressable px-[11px] py-1 rounded-full border-[1.5px] border-control-border text-text-body font-semibold">{x}</button>
          ))}
        </div>

        <nav className="flex flex-wrap justify-center gap-3">
          <Link href="/events" className="pressable btn btn-primary h-11">Browse events →</Link>
          {guest ? <a href="/login" className="pressable btn btn-secondary h-11">Sign in to scout →</a>
            : t && <>
              <Link href="/scout" className="pressable btn btn-secondary h-11">Scout →</Link>
              <Link href="/events" className="pressable btn btn-secondary h-11">Open the app →</Link>
            </>}
        </nav>
      </div>
      <AlienShip into={bar} onSwallow={() => setGulp(true)} onSwallowed={swallowed} onBump={bump} />
    </main>
  );
}

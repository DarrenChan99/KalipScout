"use client";
// Home: the deep-space scene (black hole and all) with one search box for teams and events.
// Teams come from FTCScout (by number or name) and open a season card right here; events come from FIRST
// and open the event. Public, like events and matches.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { DeepSpace } from "@/components/ascii/Ascii";
import { Scramble } from "@/components/ascii/Loader";
import { AlienShip } from "@/components/AlienShip";
import { AsciiGlitch } from "@/components/AsciiGlitch";
import { voyageTo } from "@/components/ascii/Space";
import { useTeam } from "@/lib/team-client";
import { SEASONS, searchEvents, type EventHit } from "@/scout/lib/api";
import { searchTeams, teamSeason, topTeams, type TeamHit, type TeamSeason } from "@/scout/lib/ftcscout";
import { epaColor } from "@/scout/components/charts";

const SEASON = SEASONS[0].year;
const KALIPSO = { number: 23346, name: "Kalipso Robotics" }; // our team: the UFO easter egg favours it
type Hit = { kind: "team"; t: TeamHit } | { kind: "event"; e: EventHit };
const where = (l: { city: string | null; state: string | null; country?: string | null } | null) =>
  [l?.city, l?.state, l?.country && l.country !== "USA" ? l.country : null].filter(Boolean).join(", ");
const fmtDate = (d: string) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString([], { month: "short", day: "numeric" }) : "");

export default function Home() {
  const [word, setWord] = useState("");
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState(0);
  const [team, setTeam] = useState<number | null>(null);
  const [teamSeasonYr, setTeamSeasonYr] = useState(SEASON);
  // UFO easter egg: throw the alien into the search bar. It gulps it, glitches, and coughs up a random
  // top-100 team from this season or last.
  const bar = useRef<HTMLDivElement>(null);
  const [gulp, setGulp] = useState(false);
  const [glitch, setGlitch] = useState<{ text: string | null; n?: number; season?: number } | null>(null);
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
    if (g?.n) { setQ(g.text ?? String(g.n)); const n = g.n, season = g.season ?? SEASON; setTimeout(() => void goTeam(n, season), 700); }
  };
  const [t] = useTeam();
  const guest = t?.status === 401;
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { const id = setTimeout(() => setWord("KALIPSCOUT"), 250); return () => clearTimeout(id); }, []);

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

  // Picking a result takes you into the app: an event opens the event, a team opens its page at the event
  // it's at now (or most recently played, or next up), this season, else last season. A team with no events
  // at all gets the season card here instead.
  const [going, setGoing] = useState(false);
  const goTeam = async (n: number, first = SEASON) => {
    setGoing(true);
    const today = new Date().toISOString().slice(0, 10);
    for (const season of first === SEASON ? [SEASON, SEASON - 1] : [first, SEASON]) {
      const d = await teamSeason(n, season).catch(() => null);
      const ev = [...(d?.events ?? [])].sort((a, b) => a.start.localeCompare(b.start));
      const e = ev.filter((x) => x.start <= today).at(-1) ?? ev[0];
      if (e) { voyageTo(`/events/${season}/${encodeURIComponent(e.code)}/team/${n}`); return; }
    }
    setGoing(false);
    setTeamSeasonYr(first); setTeam(n);
  };
  const open = (h: Hit) => {
    if (h.kind === "team") { setHits(null); void goTeam(h.t.number); }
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
      <div className="relative h-full flex flex-col items-center px-4 pt-[18vh] gap-7 overflow-y-auto pb-16">
        <div className="text-center">
          <h1 className="num text-[clamp(40px,9vw,76px)] font-medium tracking-[0.18em] leading-none text-text min-h-[1em]" aria-label="KalipScout">
            <Scramble text={word} ms={1100} />
          </h1>
          <p className="mt-3 label tracking-[0.3em] uppercase">Vision scouting for FTC</p>
        </div>

        <div className="w-full max-w-[560px]">
          <div ref={bar} className={`glass relative rounded-[var(--radius-card)] shadow-[0_0_0_1px_var(--color-hairline),0_30px_80px_rgb(0_0_0/.55)] ${gulp ? "ufo-gulp" : ""} ${glitch ? "ufo-shake" : ""}`}>
            <label className="flex items-center gap-3 h-14 px-4">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className="text-text-label shrink-0"><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4-4" /></svg>
              <input ref={input} autoFocus value={q} onChange={(e) => { setQ(e.target.value); setTeam(null); }} onKeyDown={onKey}
                placeholder="Team number, team name or event" aria-label="Search teams and events"
                role="combobox" aria-expanded={!!hits?.length} aria-controls="home-hits" autoComplete="off" spellCheck={false}
                className="flex-1 min-w-0 bg-transparent outline-none text-[16px] text-text placeholder:text-text-label" />
              {(busy || going) && <span className="label">{going ? "Opening…" : "…"}</span>}
            </label>
            {glitch && <div className="absolute inset-x-0 top-0 h-14 z-10"><AsciiGlitch text={glitch.text} onDone={glitchDone} /></div>}
            {hits && !team && (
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
          {team != null && <TeamCard n={team} season={teamSeasonYr} onClose={() => { setTeam(null); input.current?.focus(); }} />}
        </div>

        <nav className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-[13px]">
          <Link href="/events" className="pressable text-text-secondary hover:text-text">Browse events by week →</Link>
          {guest ? <a href="/login" className="pressable text-text-secondary hover:text-text">Sign in to scout →</a>
            : t && <Link href="/events" className="pressable text-text-secondary hover:text-text">Open the app →</Link>}
        </nav>
      </div>
      <AlienShip into={bar} onSwallow={() => setGulp(true)} onSwallowed={swallowed} />
    </main>
  );
}

function TeamCard({ n, season = SEASON, onClose }: { n: number; season?: number; onClose: () => void }) {
  const [d, setD] = useState<TeamSeason | null | undefined>(undefined);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let live = true;
    setD(undefined); setErr(false);
    teamSeason(n, season).then((x) => live && setD(x), () => live && setErr(true));
    return () => { live = false; };
  }, [n, season]);
  const s = d?.stats, pct = s ? 100 * (1 - (s.rank - 0.5) / s.of) : null;
  return (
    <section className="glass mt-3 rounded-[var(--radius-card)] p-5 shadow-[0_0_0_1px_var(--color-hairline),0_30px_80px_rgb(0_0_0/.55)]" aria-live="polite">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="label">Team</div>
          <h2 className="mt-0.5 text-[20px] font-semibold truncate"><span className="num">{n}</span> {d?.name}</h2>
          {d && <div className="text-[12px] text-text-label">{[where(d.location), d.rookieYear ? `since ${d.rookieYear}` : ""].filter(Boolean).join(" · ")}</div>}
        </div>
        <button onClick={onClose} aria-label="Close" className="pressable label h-8 px-2 rounded-[var(--radius-control)] hover:bg-row-hover">✕</button>
      </div>
      {err ? <p className="mt-3 text-[13px] text-text-secondary">Couldn&apos;t reach FTCScout. Try again in a minute.</p>
        : d === undefined ? <p className="mt-3 label">Loading…</p>
        : d === null ? <p className="mt-3 text-[13px] text-text-secondary">No team {n}.</p>
        : <>
          {s ? (
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div><div className="label">Season OPR</div><div className="num text-[22px] font-semibold" style={{ color: epaColor(pct!) }}>{s.opr.toFixed(1)}</div></div>
              <div><div className="label">World rank</div><div className="num text-[22px] font-semibold">#{s.rank}</div><div className="label">of {s.of.toLocaleString()} teams</div></div>
              <div><div className="label">Auto · Teleop</div><div className="num text-[15px] mt-1.5">{s.auto.toFixed(1)} · {s.tele.toFixed(1)}</div></div>
              <div><div className="label">Endgame</div><div className="num text-[15px] mt-1.5">{s.eg.toFixed(1)}</div></div>
            </div>
          ) : <p className="mt-3 text-[13px] text-text-secondary">{season === SEASON ? "No results yet this season." : "No results that season."}</p>}
          <div className="mt-4 label">{season === SEASON ? "Events this season" : `Events in ${season}–${String(season + 1).slice(2)}`}</div>
          {d.events.length ? (
            <ul className="mt-1.5 flex flex-col">
              {d.events.map((e) => (
                <li key={e.code}>
                  <Link href={`/events/${season}/${encodeURIComponent(e.code)}/team/${n}`} className="pressable flex items-center gap-3 py-1.5 text-[13px] hover:text-text text-text-secondary">
                    <span className="num text-text-label w-14 shrink-0">{fmtDate(e.start)}</span><span className="truncate">{e.name}</span><span className="ml-auto">→</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="mt-1 text-[13px] text-text-secondary">Not registered for any events yet.</p>}
        </>}
    </section>
  );
}

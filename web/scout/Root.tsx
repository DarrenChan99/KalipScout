'use client';
// Mounts Kyvan's scouting views inside the Next app shell. They touch localStorage/window at import time,
// so they load client-only (ssr: false). Their stylesheet is scoped under .ks so it can't restyle other pages.
import './scout.css';
import './screens/data.css';
import './screens/field.css';
import './screens/app.css';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type MouseEvent, type ReactNode } from 'react';
import { setNav, Tooltip } from './components/ui';

const Home = dynamic(() => import('./Home').then((m) => m.Home), { ssr: false });
const EventView = dynamic(() => import('./EventApp').then((m) => {
  const V = m.EventView, parse = m.parseRoute;
  return function EventRoute({ path }: { path: string }) {
    const r = parse(path);
    return r ? <V key={`${r.season}/${r.code}`} route={r} /> : null;
  };
}), { ssr: false });

const TeamHistory = dynamic(() => import('./views/TeamHistory').then((m) => m.TeamHistory), { ssr: false });

const LeaderboardView = dynamic(() => import('./views/Leaderboard').then((m) => m.Leaderboard), { ssr: false });

const ScoutDemoView = dynamic(() => import('./views/ScoutDemo').then((m) => m.ScoutDemo), { ssr: false });

const ScoutStartView = dynamic(() => import('./views/ScoutStart').then((m) => m.ScoutStart), { ssr: false });

function Ks({ children }: { children: ReactNode }) {
  const router = useRouter();
  useEffect(() => setNav((h) => router.push(h)), [router]);
  // Plain <a href="/…"> in the ported views → client navigation, so the event data stays loaded between tabs.
  const onClick = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a');
    const href = a?.getAttribute('href');
    if (!a || !href?.startsWith('/') || a.target || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    router.push(href);
  };
  return <div className="ks" onClick={onClick}><Tooltip />{children}</div>;
}

export function ScoutHome() {
  return <Ks><Home /></Ks>;
}

export function ScoutEvent() {
  const path = usePathname();
  const router = useRouter();
  const [, season, code] = path.split('/').filter(Boolean);
  const old = !!season && !/^\d{4}$/.test(season); // /events/USCANOBEQ from before seasons were in the path
  useEffect(() => {
    if (old) router.replace(`/events/2026/${season}`);
    else if (!code) router.replace('/events');
  }, [old, season, code, router]);
  if (old || !code) return null;
  return <Ks><EventView path={path} /></Ks>;
}

/** /teams/1234: a team's history across seasons. */
export function ScoutTeam() {
  const path = usePathname();
  const n = Number(path.split('/').filter(Boolean)[1]);
  if (!Number.isInteger(n) || n <= 0) return <Ks><div className="card"><p className="muted">That's not a team number.</p></div></Ks>;
  return <Ks><TeamHistory key={n} number={n} /></Ks>;
}

/** Leaderboard tab: NorCal and world, any season. */
export function ScoutLeaderboard() {
  return <Ks><LeaderboardView /></Ks>;
}

/** /scout: jump into match or pit scouting at the event you're at. */
export function ScoutStartPage() {
  return <Ks><ScoutStartView /></Ks>;
}

/** /scout/demo: practice scouting on a made-up event, open to anyone, never sent to a team. */
export function ScoutDemoPage() {
  return <Ks><ScoutDemoView /></Ks>;
}

// App chrome from Darren's design: sidebar on desktop, bottom tab bar with a raised center action on phones.
import type { ReactNode } from 'react';
import { Logo } from './Logo';
import { TeamStatus } from '../views/Team';

const I: Record<string, ReactNode> = {
  events: <><path d="M4 7h16M4 7v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7M4 7l1-3h14l1 3" /><path d="M8 16v-3M12 16v-6M16 16v-4" /></>,
  matches: <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M3.5 9.5h17M9 9.5v10M15 9.5v10" /></>,
  scout: <><path d="M9 4.5h6M9 3.5h6v2.5H9Z" /><path d="M15 5h2.5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2H9" /><path d="M12 10v7M8.5 13.5h7" /></>,
  picklist: <><path d="M10 6h10M10 12h10M10 18h10" /><path d="M4 6h1.5M4 12h1.5M4 18h1.5" strokeWidth={2.6} /></>,
  data: <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12 2.5 2.5 4.5-5" /></>,
  team: <><path d="M12 3.5 19.5 7v5c0 4.2-3.2 7.4-7.5 8.5C7.7 19.4 4.5 16.2 4.5 12V7Z" /><path d="m9 12 2 2 4-4" /></>,
};
const Icon = ({ k, size = 22 }: { k: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden>{I[k]}</svg>
);

export interface Place { base: string | null; tab: string }

/** Where nav links go: the open event, else the last one opened, else home. */
export function lastEventBase(): string | null {
  try {
    const r = JSON.parse(localStorage.getItem('ftcscout:recent') || '[]')[0];
    return r ? `#/e/${r.season}/${encodeURIComponent(r.code)}` : null;
  } catch { return null; }
}

const TABS = [
  { k: 'events', label: 'Rankings', tab: 'rankings', on: ['rankings', 'team'] },
  { k: 'matches', label: 'Matches', tab: 'matches', on: ['matches', 'match'] },
  { k: 'scout', label: 'Scout', tab: 'scout', on: ['scout'] },
  { k: 'picklist', label: 'Picklist', tab: 'picklist', on: ['picklist'] },
  { k: 'data', label: 'Data check', tab: 'data', on: ['data'], desktop: true },
  { k: 'team', label: 'Team', tab: 'sync', on: ['sync'] },
];

const href = (p: Place, tab: string) => (p.base ? `${p.base}/${tab}` : '#/');

export function Sidebar({ place, eventName }: { place: Place; eventName?: string }) {
  return (
    <aside className="sidebar">
      <a className="brand" href="#/">
        <Logo size={24} />
        <span><b>KalipScout</b><span className="label">Scouting for FTC</span></span>
      </a>
      <a className={`evswitch pressable ${place.tab === 'home' ? 'on' : ''}`} href="#/" data-tip="Pick another event">
        <span className="label">Event</span>
        <b>{eventName ?? 'Choose an event'}</b>
      </a>
      <nav className="sidenav">
        {TABS.map((t) => {
          const on = t.on.includes(place.tab);
          return (
            <a key={t.k} href={href(place, t.tab)} aria-current={on ? 'page' : undefined} className="pressable">
              <span className={t.k === 'scout' ? 'ic action' : 'ic'}><Icon k={t.k} size={20} /></span>{t.label}
            </a>
          );
        })}
      </nav>
      <div className="card yourteam">
        <div className="label">Your team</div>
        <TeamStatus teamHref={href(place, 'sync')} />
      </div>
    </aside>
  );
}

export function TabBar({ place }: { place: Place }) {
  const tabs = TABS.filter((t) => !t.desktop);
  return (
    <nav className="tabbar glass" aria-label="Sections">
      <ul>
        {tabs.map((t) => {
          const on = t.on.includes(place.tab);
          if (t.k === 'scout')
            return (
              <li key={t.k} className="center">
                <a href={href(place, t.tab)} aria-label="Scout" aria-current={on ? 'page' : undefined} className="pressable fab">
                  <Icon k="scout" size={26} />
                </a>
              </li>
            );
          return (
            <li key={t.k}>
              <a href={href(place, t.tab)} aria-current={on ? 'page' : undefined} className="pressable">
                <Icon k={t.k} />{t.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

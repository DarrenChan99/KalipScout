// KalipScout's icons: 24px grid, 1.7 stroke, round joins, currentColor. Decorative: always next to a text label.
const PATHS = {
  home: <><path d="M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5"/></>,
  events: <><path d="M4 8h16M4 8v10a2 2 0 002 2h12a2 2 0 002-2V8M4 8l1-4h14l1 4M9 12.5h6"/></>,
  scout: <><rect x="5.5" y="4.5" width="13" height="16" rx="2"/><path d="M9 4.5v-1h6v1M9 10h6M9 14h4"/></>,
  teams: <><circle cx="9" cy="9" r="3.2"/><circle cx="16.5" cy="10" r="2.5"/><path d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5M15 14.6c2.3-.3 4.4.9 5.3 3.4"/></>,
  record: <><rect x="2.8" y="6.5" width="13" height="11" rx="3"/><path d="M15.8 10.8l5.4-3v8.4l-5.4-3"/><circle cx="9.3" cy="12" r="2.4" fill="currentColor" stroke="none"/></>,
  team: <><path d="M12 3.5L19.5 7v5c0 4.2-3.2 7.4-7.5 8.5C7.7 19.4 4.5 16.2 4.5 12V7ZM9 12l2 2 4-4"/></>,
  match: <><circle cx="12" cy="13.5" r="7.2"/><path d="M12 13.5V9.6M10 3.2h4M12 3.2v3.1M17.6 7.2l1.3-1.3"/></>,
  pit: <><path d="M14.6 5.6a4.4 4.4 0 00-5.7 5.7L3.7 16.5a2.6 2.6 0 003.7 3.7l5.3-5.2a4.4 4.4 0 005.7-5.7l-2.8 2.8-2.9-.8-.8-2.9Z"/></>,
  assign: <><circle cx="9" cy="8" r="3.3"/><path d="M3.3 19.5c.6-3.6 2.9-5.4 5.7-5.4 1 0 1.9.2 2.7.6M14 17.3l2.3 2.3 4.4-5"/></>,
  rank: <><path d="M3.5 20v-5.5h5.2M8.7 20V5.5h6.6V20M15.3 11h5.2v9M2.5 20h19"/></>,
  field: <><path d="M4 6.5l6 5.5-6 5.5ZM20 6.5l-6 5.5 6 5.5Z"/></>,
  pick: <><path d="M4 6.5h16M4 12h6M4 17.5h5M16.5 10.7L17.77 13.75L21.07 14.02L18.55 16.17L19.32 19.38L16.5 17.66L13.68 19.38L14.45 16.17L11.93 14.02L15.23 13.75Z"/></>,
  data: <><path d="M3 12h4l2.6-6.5 4.8 13L17 12h4"/></>,
  auto: <><rect x="4.5" y="8.5" width="15" height="11" rx="3.2"/><path d="M12 8.5V5.3M9.8 16.3h4.4"/><circle cx="12" cy="4.3" r="1.3" fill="currentColor" stroke="none"/><circle cx="9.2" cy="13" r="1.25" fill="currentColor" stroke="none"/><circle cx="14.8" cy="13" r="1.25" fill="currentColor" stroke="none"/></>,
  tele: <><path d="M7.5 7.5h9a4.6 4.6 0 014.5 5.6l-.7 3.4a2.3 2.3 0 01-4.1 1L14.8 15.5H9.2l-1.4 2a2.3 2.3 0 01-4.1-1L3 13.1a4.6 4.6 0 014.5-5.6ZM8.2 10v3.2M6.6 11.6h3.2"/><circle cx="15.8" cy="11.6" r="1.3" fill="currentColor" stroke="none"/></>,
  end: <><path d="M6 21V3.8M6 4.8h12l-2.8 4.1 2.8 4.1H6"/></>,
  gauge: <><path d="M5.2 18a8.7 8.7 0 1113.6 0M12 14.2l3.6-4.4"/><circle cx="12" cy="14.4" r="1.5" fill="currentColor" stroke="none"/></>,
  next: <><path d="M9.5 6l6 6-6 6"/></>,
  save: <><path d="M5 12.5l4.5 4.5L19 7.5"/></>,
  trash: <><path d="M4.5 6.5h15M9.5 6.5v-2h5v2M6.5 6.5l.8 13h9.4l.8-13M10.3 10.5v5.5M13.7 10.5v5.5"/></>,
  qr: <><rect x="4" y="4" width="6" height="6" rx="1.4"/><rect x="14" y="4" width="6" height="6" rx="1.4"/><rect x="4" y="14" width="6" height="6" rx="1.4"/><path d="M14 14h2.5v2.5M20 14v2M14 20h1M18.5 20H20v-1.2"/></>,
  scan: <><path d="M4 8.5V6a2 2 0 012-2h2.5M15.5 4H18a2 2 0 012 2v2.5M20 15.5V18a2 2 0 01-2 2h-2.5M8.5 20H6a2 2 0 01-2-2v-2.5M4.5 12h15"/></>,
  down: <><path d="M12 4v11M7.5 10.8L12 15.2l4.5-4.4M4.5 19.5h15"/></>,
  up: <><path d="M12 15.5V4.5M7.5 8.8L12 4.4l4.5 4.4M4.5 19.5h15"/></>,
  inspire: <><path d="M12 3.6L14.35 9.16L20.37 9.68L15.8 13.64L17.17 19.52L12 16.4L6.83 19.52L8.2 13.64L3.63 9.68L9.65 9.16Z"/></>,
  winner: <><path d="M7.8 3.8h8.4V9.5a4.2 4.2 0 01-8.4 0ZM7.8 5.5H4.3c0 3.3 1.2 5 3.8 5.4M16.2 5.5h3.5c0 3.3-1.2 5-3.8 5.4M12 13.7v3.3M8 20.2h8M9.8 20.2c.1-2.1.9-3.2 2.2-3.2s2.1 1.1 2.2 3.2"/></>,
  finalist: <><circle cx="12" cy="15" r="5.5"/><path d="M9.2 10.2L6.2 3.5h3.9l1.9 4.3 1.9-4.3h3.9l-3 6.7"/></>,
  think: <><rect x="6" y="3.5" width="13" height="17" rx="2.2"/><path d="M4 8h4M4 12h4M4 16h4M11.5 8.5h4.5M11.5 12.5h3"/></>,
  design: <><path d="M4.5 19.5V4.5l15 15ZM8.5 15.5v-3.8l3.8 3.8Z"/></>,
  innovate: <><path d="M9.3 17.5h5.4M10.2 20.5h3.6M12 3.5a6 6 0 00-3.7 10.7c.7.6 1 1.2 1 2v1.3h5.4v-1.3c0-.8.3-1.4 1-2A6 6 0 0012 3.5Z"/></>,
  control: <><rect x="7" y="7" width="10" height="10" rx="2"/><path d="M9.8 7V4M14.2 7V4M9.8 20v-3M14.2 20v-3M7 9.8H4M7 14.2H4M20 9.8h-3M20 14.2h-3"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/></>,
  connect: <><circle cx="6" cy="12" r="2.6"/><circle cx="17.5" cy="5.8" r="2.6"/><circle cx="17.5" cy="18.2" r="2.6"/><path d="M8.3 10.8l6.9-3.7M8.3 13.2l6.9 3.7"/></>,
  reach: <><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c5 5 5 12 0 17M12 3.5c-5 5-5 12 0 17"/></>,
  sustain: <><path d="M12 20.5v-8M12 12.5c0-4.3 2.6-7 7.5-7.5 0 4.8-2.7 7.5-7.5 7.5ZM12 16c0-3.5-2.3-5.6-6.8-6 0 4 2.5 6 6.8 6Z"/></>,
  motivate: <><path d="M4 9.8v4.4h3.2l8.8 4.3v-13L7.2 9.8ZM8 14.4l1 5h2.5l-.8-3.5M19 9.5c1.3 1.4 1.3 3.6 0 5"/></>,
  deans: <><path d="M2.5 9.5L12 5l9.5 4.5L12 14ZM6.5 11.6v4.6c3.2 2.6 7.8 2.6 11 0v-4.6M21.5 9.5v5.5"/></>,
  compass: <><circle cx="12" cy="12" r="8.5"/><path d="M15.8 8.2l-2.2 5.4-5.4 2.2 2.2-5.4Z"/></>,
  promote: <><rect x="3.5" y="5.5" width="17" height="13" rx="3.2"/><path d="M10.4 9.3l4.7 2.7-4.7 2.7Z"/></>,
  judges: <><path d="M13 3.8l6.2 6.2M9.7 7.1l6.2 6.2M14.2 5L10.9 8.3M18 8.8l-3.3 3.3M12.3 10.8L4.5 18.6M13 20.5h7.5"/></>,
  ribbon: <><circle cx="12" cy="9.5" r="5.7"/><path d="M8.5 14.2L7 21l5-2.7L17 21l-1.5-6.8"/></>,
};
export type IconName = keyof typeof PATHS;

export const Icon = ({ k, size = 20, className }: { k: IconName; size?: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 ${className ?? ''}`}>{PATHS[k]}</svg>
);

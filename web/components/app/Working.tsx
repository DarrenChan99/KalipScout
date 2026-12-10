"use client";
import { ThinkingOrb, type OrbState } from "thinking-orbs";

/** Waiting screen: an orb that's alive while the Mac works (still when it's off), what it's doing, and a bar when known.
 *  thinking-orbs renders a static frame under prefers-reduced-motion and pauses offscreen. The app is dark-only. */
export function WorkingPanel({ orb, title, detail, progress, stopped }: {
  orb: OrbState; title: string; detail?: React.ReactNode; progress?: number | null; stopped?: boolean;
}) {
  const pct = progress == null ? null : Math.round(progress * 100);
  return (
    <div className="card p-5 flex items-center gap-4" style={stopped ? { boxShadow: "inset 3px 0 0 var(--color-review-text), 0 0 0 1px var(--color-hairline)" } : undefined}>
      <ThinkingOrb state={orb} size={64} theme="dark" paused={stopped} aria-hidden className={`shrink-0 ${stopped ? "opacity-40" : ""}`} />
      <div className="min-w-0 flex-1 space-y-1.5" role="status" aria-live="polite">
        <p className="text-[15px] font-semibold text-text">{title}</p>
        {detail && <p className="text-[13px] text-text-secondary break-words">{detail}</p>}
        {pct !== null && (
          <div className="flex items-center gap-2.5 pt-1">
            <div className="h-1 flex-1 rounded-full bg-inset overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full bg-action rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none" style={{ width: `${pct}%` }} />
            </div>
            <span className="num text-[12px] text-text-secondary w-9 text-right">{pct}%</span>
          </div>
        )}
      </div>
    </div>
  );
}

/** Inline 20 px orb for status pills while the worker is on it. */
export const PillOrb = ({ orb }: { orb: OrbState }) => <ThinkingOrb state={orb} size={20} theme="dark" aria-hidden className="-ml-1.5 mr-1" />;

export function ago(iso: string | null, now = Date.now()) {
  if (!iso) return null;
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  return s < 90 ? `${s} s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`;
}

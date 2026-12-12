// What scouts wrote about a team: match notes and the pit report, shown in place in Rankings and the Picklist.
import type { ScoutSummary } from '../lib/store';

/** How many things scouts wrote about this team. */
export const commentCount = (s?: ScoutSummary) =>
  !s ? 0 : s.notes.length + (s.pit?.notes?.trim() ? 1 : 0) + (s.pit?.best?.trim() ? 1 : 0) + (s.pit?.autos?.trim() ? 1 : 0);

/** The toggle: a speech bubble with the count. Nothing written yet → nothing shown. */
export function CommentsButton({ s, open, onClick }: { s?: ScoutSummary; open: boolean; onClick: () => void }) {
  const n = commentCount(s);
  if (!n) return null;
  return (
    <button className={`cmtbtn ${open ? 'on' : ''}`} aria-expanded={open} onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClick(); }}
      data-tip={open ? 'Hide comments' : `${n} comment${n === 1 ? '' : 's'} from your scouts`}>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
      </svg>
      <span className="num">{n}</span>
    </button>
  );
}

export function TeamComments({ s }: { s?: ScoutSummary }) {
  if (!commentCount(s)) return <p className="muted small">Nobody has written anything about this team yet.</p>;
  const pit = s!.pit;
  return (
    <div className="cmts">
      {pit && (pit.best?.trim() || pit.notes.trim() || pit.autos.trim()) && (
        <div>
          <div className="label">Pit report{pit.scout ? ` · ${pit.scout}` : ''}</div>
          {pit.best?.trim() && <p><b>Best part:</b> {pit.best}</p>}
          {pit.autos.trim() && <p><b>Autos:</b> {pit.autos}</p>}
          {pit.notes.trim() && <p>{pit.notes}</p>}
        </div>
      )}
      {s!.notes.length > 0 && (
        <div>
          <div className="label">Match notes</div>
          <ul className="notes">{s!.notes.map((n, i) => <li key={i}><b className="num">{n.match}</b> {n.text} <span className="muted">· {n.scout || 'anon'}</span></li>)}</ul>
        </div>
      )}
    </div>
  );
}

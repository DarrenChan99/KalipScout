import { subject, told, type Check } from "@/lib/vision";

const ink = { red:"text-red", blue:"text-blue" };

function What({ what }: { what: string }) {
  const s = subject(what);
  return <>{(s.side || s.team) && <b className={"font-semibold "+(s.side ? "capitalize "+ink[s.side] : "num")}>{s.side ?? s.team} </b>}{s.side ? s.what.toLowerCase().replace("auto","AUTO").replace("teleop","TELEOP") : s.what}</>;
}

/** Our count next to the official one. Neither is called wrong: officials miss things too. */
export function OfficialCheck({ check, edited, gap }: { check: Check | null; edited: boolean; gap: boolean }) {
  if (!check) return <section className="card p-4"><h2 className="font-semibold text-lg">Official result</h2>
    <p className="mt-1 text-text-secondary">It couldn’t be fetched when this match was analyzed.</p></section>;
  const { agree, differ, unsure } = check;
  return <section className="card p-4">
    <h2 className="font-semibold text-lg">Next to the official result</h2>
    <dl className="grid grid-cols-3 gap-2 mt-3 text-center">
      {([["Agrees",agree.length,"text-done-text"],["Differs",differ.length,differ.length ? "text-review-text" : ""],["No answer",unsure.length,"text-text-secondary"]] as const).map(([name,n,tone]) =>
        <div key={name} className="bg-inset rounded-panel py-2 flex flex-col-reverse"><dt className="text-xs text-text-secondary">{name}</dt><dd className={"num text-2xl font-semibold "+tone}>{n}</dd></div>)}
    </dl>
    {differ.length > 0 && <table className="mt-4 w-full text-[13px]">
      <thead className="text-text-secondary"><tr><th scope="col" className="text-left font-semibold pb-1">Differs</th>
        <th scope="col" className="text-right font-semibold pb-1 pl-3">Vision</th><th scope="col" className="text-right font-semibold pb-1 pl-3">Official</th></tr></thead>
      <tbody>{differ.map(d => <tr key={d.what} className="border-t border-divider">
        <th scope="row" className="text-left font-normal py-2.5"><What what={d.what}/>{d.note && <span className="block text-xs text-text-secondary mt-0.5 first-letter:uppercase">{d.note}</span>}</th>
        <td className="num text-right text-base font-semibold pl-3">{told(d.ours)}</td><td className="num text-right text-base font-semibold pl-3">{told(d.official)}</td>
      </tr>)}</tbody>
    </table>}
    {differ.length > 0 && <p className="mt-2 text-xs text-text-secondary">{gap ? "Part of this match is missing from the recording, so differences are expected." : "Officials and Vision both miss things. Watch the moment before you trust either."}</p>}
    {([["Agrees",agree.map(a => ({ what:a.what, value:told(a.value) }))],["Vision has no answer",unsure.map(u => ({ what:u.what, value:(u.at_least !== undefined ? `Vision: at least ${u.at_least} · ` : "")+"Official: "+told(u.official) }))]] as const).map(([name,rows]) =>
      rows.length > 0 && <details key={name} className="group mt-3 border-t border-divider pt-1 text-[13px]">
        <summary className="min-h-10 flex items-center justify-between cursor-pointer font-semibold">{name}<span className="num text-text-secondary">{rows.length}<span aria-hidden className="inline-block ml-3 text-link transition-transform group-open:rotate-90">›</span></span></summary>
        <ul>{rows.map(r => <li key={r.what} className="flex justify-between gap-3 py-1.5"><span><What what={r.what}/></span><span className="num text-text-secondary">{r.value}</span></li>)}</ul>
      </details>)}
    <p className="mt-3 pt-3 border-t border-divider text-xs text-text-secondary">Cannot be compared: {check.cannot_tell.join(", ")}.{edited && " Your corrections are not part of this comparison."}</p>
  </section>;
}

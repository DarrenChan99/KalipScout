import { RP_NAMES } from '../lib/api';
import { type MatchRow, type Model } from '../lib/model';
import { Odds, RpDots, TeamNum } from '../components/ui';

/** Match list in scoreboard style. With `focus`, the table is from that team's point of view. */
export function MatchTable({ model, matches, focus }: { model: Model; matches: MatchRow[]; focus?: number }) {
  const quals = matches.filter((m) => m.quals);
  const elims = matches.filter((m) => !m.quals);
  const rpNames = RP_NAMES[model.ev.season];
  return (
    <div className="scroll">
      <table className="mt">
        {[['Qualifications', quals], ['Playoffs', elims]].map(([title, list]) =>
          (list as MatchRow[]).length ? (
            <tbody key={title as string}>
              <tr className="mt-head">
                <th className="l">{title as string}</th>
                <th colSpan={2}>Red</th>
                <th colSpan={2}>Blue</th>
                <th colSpan={4}>Final</th>
                <th>Odds</th>
                <th colSpan={2}>Pred</th>
              </tr>
              {(list as MatchRow[]).map((m) => <Row key={m.key} m={m} model={model} focus={focus} rpNames={rpNames} />)}
            </tbody>
          ) : null,
        )}
      </table>
    </div>
  );
}

function Row({ m, model, focus, rpNames }: { m: MatchRow; model: Model; focus?: number; rpNames?: string[] }) {
  const side: 'Red' | 'Blue' | undefined = focus == null ? undefined : m.red.includes(focus) ? 'Red' : m.blue.includes(focus) ? 'Blue' : undefined;
  const redWon = m.played && m.scoreRed! > m.scoreBlue!;
  const blueWon = m.played && m.scoreBlue! > m.scoreRed!;
  const scoreClass = (mine: 'Red' | 'Blue', won: boolean) => {
    if (!m.played) return '';
    if (side) return side === mine ? (won ? 'good' : m.scoreRed === m.scoreBlue ? '' : 'bad') : '';
    return won ? (mine === 'Red' ? 'red' : 'blue') : '';
  };
  const predRedWins = m.predRed >= m.predBlue;
  const pad = (a: number[]) => [a[0], a[1]];
  // Upset: the winner had under a 40% pre-match chance
  const upset = m.played && m.scoreRed !== m.scoreBlue && (redWon ? m.pRed : 1 - m.pRed) < 0.4;
  return (
    <tr className={focus != null && !side ? 'dim' : ''}>
      <td className="l name">{m.label}</td>
      {pad(m.red).map((n, i) => <td key={'r' + i}>{n != null ? <TeamNum model={model} num={n} focus={focus} color="red" /> : ''}</td>)}
      {pad(m.blue).map((n, i) => <td key={'b' + i}>{n != null ? <TeamNum model={model} num={n} focus={focus} color="blue" /> : ''}</td>)}
      <td className="rp"><RpDots rp={m.rpRed} color="red" names={rpNames} /></td>
      <td className={`score ${scoreClass('Red', redWon)} ${redWon ? 'won' : ''}`}>{m.played ? m.scoreRed : ''}</td>
      <td className={`score ${scoreClass('Blue', blueWon)} ${blueWon ? 'won' : ''}`}>{m.played ? m.scoreBlue : ''}</td>
      <td className="rp l"><RpDots rp={m.rpBlue} color="blue" names={rpNames} /></td>
      <td className="oddcell">
        <Odds pRed={m.pRed} focusSide={side} />
        {upset && <span className="upset" data-tip="Upset: the predicted underdog won" />}
      </td>
      <td className={`pred ${predRedWins ? 'won' : ''}`}>{Math.round(m.predRed)}</td>
      <td className={`pred ${!predRedWins ? 'won' : ''}`}>{Math.round(m.predBlue)}</td>
    </tr>
  );
}

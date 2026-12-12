'use client';
// /scout/demo: practice scouting on a made-up qualifier. The same forms as a real event, open to anyone,
// and nothing saved here is sent to a team (sync.ts skips the sample event).
import { useMemo, useState } from 'react';
import { computeModel } from '../lib/model';
import { SAMPLE_CODE, sampleEvent } from '../lib/sample';
import { saveBoard, useBoard } from '../lib/board';
import { forgetLocal, useScout } from '../lib/store';
import { DemoContext } from '../lib/demo';
import { Card } from '../components/ui';
import { Scout } from './Scout';

export function ScoutDemo() {
  const model = useMemo(() => computeModel(sampleEvent(1)), []);
  const { entries } = useScout();
  const board = useBoard(model.ev.season, SAMPLE_CODE);
  const mine = entries.filter((e) => e.event === SAMPLE_CODE);
  const assigned = Object.keys(board.assign).length > 0;
  const [ask, setAsk] = useState(false);
  const [round, setRound] = useState(0); // remounts the forms after Start over
  const reset = () => {
    forgetLocal((e) => e.event === SAMPLE_CODE);
    saveBoard(model.ev.season, SAMPLE_CODE, (b) => ({ ...b, assign: {} }));
    setAsk(false);
    setRound((r) => r + 1);
  };
  return (
    <DemoContext.Provider value={true}>
      <header>
        <div className="label">Practice · made-up event</div>
        <h1 className="display">Demo scouting</h1>
      </header>
      <Card className="demo-intro">
        <p>Try scouting before your first event. <b>{model.ev.name.replace(/ \(.*\)$/, '')}</b> has {model.rows.length} pretend teams; the first round is done and the rest is still to play.
          Everything works like the real thing, but it stays on this device and is never sent to your team.</p>
        <ol className="demo-steps">
          <li><b>Match</b>: type your name, pick a match and a robot position, count what that robot scores, then Save.</li>
          <li><b>Pit</b>: pick a team and note its drivetrain and what it can do.</li>
          <li><b>Assignments</b>: tap a name, then tap the robots they should watch. Or give a scout a robot and they get every match it plays.</li>
        </ol>
        <div className="row">
          <span className="muted small">{mine.length ? `${mine.length} practice report${mine.length === 1 ? '' : 's'} saved` : 'Nothing saved yet'}{assigned ? ' · assignments made' : ''}</span>
          {ask ? (
            <span className="confirm"><span className="muted small">Erase your practice reports and assignments?</span>
              <button className="danger" onClick={reset}>Erase</button>
              <button className="ghost small" onClick={() => setAsk(false)}>Keep</button></span>
          ) : <button className="ghost" disabled={!mine.length && !assigned} onClick={() => setAsk(true)}>Start over</button>}
          <a className="link small" href="/scout">Scout a real event →</a>
        </div>
      </Card>
      <Scout key={round} model={model} />
    </DemoContext.Provider>
  );
}

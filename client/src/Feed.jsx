import { BallChip, Empty, inningsLabel } from './ui.jsx';

function Summary({ s }) {
  return (
    <article className="card summary">
      <h3>Innings {inningsLabel(s.innings)} summary {s.source === 'ai' && <span className="pill">AI</span>}</h3>
      <p>{s.headline}</p>
      <ol>{s.highlights.map((h, i) => <li key={i}>{h}</li>)}</ol>
    </article>
  );
}

export default function Feed({ balls, summaries }) {
  const list = balls.slice().reverse();
  return (
    <div>
      {summaries.slice(0, 1).map((s) => <Summary key={s.innings} s={s} />)}
      {list.length === 0 ? (
        <Empty title="Waiting for the first ball" hint="Deliveries appear here the moment they are bowled." />
      ) : (
        <ol className="feed" aria-label="Ball by ball">
          {list.map((b) => (
            <li key={b.seq} className={`ball ${b.wicket ? 'wicket' : ''} ${b.runs >= 4 ? 'boundary' : ''}`}>
              <span className="over">{b.overLabel}</span>
              <BallChip ball={b} />
              <div className="ball-body">
                <p className="who">{b.bowler} to {b.batter}</p>
                {b.commentary
                  ? <p className="line">{b.commentary}</p>
                  : <p className="line muted skeleton" aria-label="Commentary loading">…</p>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

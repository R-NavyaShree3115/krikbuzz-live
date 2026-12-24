import { BallChip, inningsLabel } from './ui.jsx';

export default function Scoreboard({ match, balls, result }) {
  const s = match.score;
  const last = balls[balls.length - 1];
  const thisOver = last ? balls.filter((b) => b.innings === last.innings && b.over === (last.legal && last.ball === 6 ? last.over : last.over)) : [];
  const need = match.target != null ? match.target - s.runs : null;
  const ballsLeft = match.oversLimit * 6 - s.legalBalls;
  const spoken = `${s.team} ${s.runs} for ${s.wickets}, ${s.overs} overs${need != null && need > 0 ? `, need ${need} from ${ballsLeft} balls` : ''}`;

  return (
    <section className="card score" aria-labelledby="score-h">
      <div className="score-top">
        <h2 id="score-h" className="team">{s.team}</h2>
        <span className="innings">Innings {inningsLabel(s.innings)} · {match.oversLimit} overs</span>
      </div>
      <div className="big" aria-hidden="true"><span className="runs">{s.runs}</span><span className="slash">/</span><span className="wkts">{s.wickets}</span></div>
      <div className="sr-only" aria-live="polite" aria-atomic="true">{spoken}</div>
      <dl className="stats">
        <div><dt>Overs</dt><dd>{s.overs}</dd></div>
        <div><dt>Run rate</dt><dd>{s.runRate.toFixed(2)}</dd></div>
        {need != null ? (
          <div><dt>Target</dt><dd>{match.target}</dd></div>
        ) : (
          <div><dt>Bowling</dt><dd className="small">{match.bowlingTeam}</dd></div>
        )}
      </dl>
      {need != null && (
        <p className="chase">{need > 0 ? <>Need <b>{need}</b> from <b>{Math.max(ballsLeft, 0)}</b> balls</> : <>Target reached</>}</p>
      )}
      {match.firstInnings && (
        <p className="muted small">{match.firstInnings.team}: {match.firstInnings.runs}/{match.firstInnings.wickets} ({match.firstInnings.overs})</p>
      )}
      {thisOver.length > 0 && (
        <div className="thisover" aria-label="This over">
          <span className="muted small">This over</span>
          <div className="chips">{thisOver.map((b) => <BallChip key={b.seq} ball={b} size="sm" />)}</div>
        </div>
      )}
      {last && <p className="crease muted small">{last.batter} · {last.bowler} bowling</p>}
      {result && (match.status === 'completed'
        ? <p className="result" role="status">🏆 {result}</p>
        : <p className="muted small">Last game: {result}</p>)}
    </section>
  );
}

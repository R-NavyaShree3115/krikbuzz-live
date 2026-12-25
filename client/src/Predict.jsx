import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { useAuth } from './useAuth.jsx';
import { Empty, ErrorBox, inningsLabel } from './ui.jsx';

const BUCKETS = ['0-5', '6-10', '11+'];

export default function Predict({ matchId, match, overResult, onSignIn }) {
  const { user } = useAuth();
  const [mine, setMine] = useState([]);
  const [choice, setChoice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const open = match.predictionOpen;
  const overName = open ? `over ${open.over + 1}${open.innings > match.innings ? ' of the next innings' : ''}` : '';

  const load = useCallback(() => {
    if (!user) { setMine([]); return; }
    api(`/api/matches/${matchId}/predictions/mine`).then((r) => setMine(r.predictions)).catch(() => {});
  }, [matchId, user]);
  useEffect(load, [load, overResult]);
  useEffect(() => { setChoice(null); setMsg(null); }, [open?.innings, open?.over]);

  const already = open && mine.find((p) => p.innings === open.innings && p.over === open.over);

  const submit = async (e) => {
    e.preventDefault();
    if (!choice || !open) return;
    setBusy(true); setMsg(null);
    try {
      await api(`/api/matches/${matchId}/predictions`, { method: 'POST', body: { innings: open.innings, over: open.over, bucket: choice } });
      setMsg({ ok: true, text: `Locked in: ${choice} runs in ${overName}.` });
      load();
    } catch (err) {
      setMsg({ ok: false, text: err.status === 423 ? 'Too late, that over is no longer open.' : err.message });
      if (err.status === 409) load();
    } finally { setBusy(false); }
  };

  return (
    <div>
      <section className="card">
        <h3>Predict the next over</h3>
        <p className="muted small">
          One prediction for the whole over (6 legal balls), not each ball. Predict {open ? overName : 'when the next over opens'};
          it locks at its first delivery. Exact bucket: 10 pts; adjacent: 3 pts.
        </p>
        {!open ? (
          <Empty icon="⏳" title="No over open for predictions" hint="The innings is about to end or has just ended." />
        ) : !user ? (
          <div className="stack">
            <p>Sign in to predict <b>{overName}</b>.</p>
            <button className="btn" onClick={onSignIn}>Sign in to play</button>
          </div>
        ) : already ? (
          <p role="status" className="locked">✅ You predicted <b>{already.bucket}</b> runs for {overName}. Result after the over.</p>
        ) : (
          <form onSubmit={submit} className="stack">
            <fieldset>
              <legend>Runs in {overName}</legend>
              <div className="buckets" role="radiogroup" aria-label="Runs bucket">
                {BUCKETS.map((b) => (
                  <label key={b} className={choice === b ? 'bucket on' : 'bucket'}>
                    <input type="radio" name="bucket" value={b} checked={choice === b} onChange={() => setChoice(b)} />
                    <span>{b}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <button className="btn" disabled={!choice || busy}>{busy ? 'Locking in…' : 'Lock in prediction'}</button>
          </form>
        )}
        {msg && !(msg.ok && already) && <p role="status" className={msg.ok ? 'ok' : 'err'}>{msg.text}</p>}
      </section>

      {user && (
        <section className="card">
          <h3>Your predictions</h3>
          {mine.length === 0 ? <p className="muted">None yet.</p> : (
            <ul className="plist">
              {mine.slice(0, 12).map((p) => (
                <li key={p.id}>
                  <span>Innings {inningsLabel(p.innings)} · Over {p.over + 1}</span>
                  <span className="bucket-tag">{p.bucket}</span>
                  <span className={p.points == null ? 'muted' : p.points >= 10 ? 'ok' : p.points > 0 ? 'mid' : 'err'}>
                    {p.points == null ? 'pending' : `${p.points > 0 ? '+' : ''}${p.points} pts${p.actualRuns != null ? ` (${p.actualRuns} runs)` : ''}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

export { ErrorBox };

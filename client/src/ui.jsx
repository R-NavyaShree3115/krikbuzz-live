import { useEffect, useRef, useState } from 'react';

/** Innings numbers grow forever in a looping match; fans think in 1st/2nd innings. */
export const inningsLabel = (n) => (n % 2 === 1 ? 1 : 2);

export function FanName({ name }) {
  const demo = name.startsWith('Demo: ');
  return (
    <>
      {demo ? name.slice(6) : name}
      {demo && <span className="demo-badge">DEMO</span>}
    </>
  );
}

export function BallChip({ ball, size = 'md' }) {
  let label = String(ball.runs);
  let cls = 'r' + Math.min(ball.runs, 6);
  let title = `${ball.runs} run${ball.runs === 1 ? '' : 's'}`;
  if (ball.wicket) { label = 'W'; cls = 'w'; title = `Wicket, ${ball.wicketKind}`; }
  else if (ball.extraType === 'wide') { label = ball.extras > 1 ? `${ball.extras}wd` : 'Wd'; cls = 'x'; title = 'Wide'; }
  else if (ball.extraType === 'noball') { label = ball.runs ? `${ball.runs}nb` : 'Nb'; cls = 'x'; title = 'No ball'; }
  else if (ball.extraType === 'bye') { label = `${ball.extras}b`; cls = 'x'; title = 'Byes'; }
  else if (ball.runs === 0) { label = '•'; cls = 'r0'; title = 'Dot ball'; }
  return <span className={`chip ${cls} ${size}`} title={title} aria-label={title}>{label}</span>;
}

export function Spinner({ label = 'Loading' }) {
  return <div className="spinner" role="status" aria-label={label}><span /><span /><span /></div>;
}

export function Empty({ icon = '🏏', title, hint }) {
  return (
    <div className="empty">
      <div className="empty-icon" aria-hidden="true">{icon}</div>
      <p className="empty-title">{title}</p>
      {hint && <p className="muted">{hint}</p>}
    </div>
  );
}

export function ErrorBox({ message, onRetry }) {
  return (
    <div className="errorbox" role="alert">
      <p>{message}</p>
      {onRetry && <button className="btn ghost" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  const refs = useRef({});
  const onKey = (e) => {
    const i = tabs.findIndex((t) => t.id === value);
    let n = null;
    if (e.key === 'ArrowRight') n = (i + 1) % tabs.length;
    if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
    if (e.key === 'Home') n = 0;
    if (e.key === 'End') n = tabs.length - 1;
    if (n === null) return;
    e.preventDefault();
    onChange(tabs[n].id);
    refs.current[tabs[n].id]?.focus();
  };
  return (
    <div className="tabs" role="tablist" aria-label="Match sections" onKeyDown={onKey}>
      {tabs.map((t) => (
        <button key={t.id} ref={(el) => { refs.current[t.id] = el; }} role="tab" id={`tab-${t.id}`}
          aria-selected={value === t.id} aria-controls={`panel-${t.id}`} tabIndex={value === t.id ? 0 : -1}
          className={value === t.id ? 'tab on' : 'tab'} onClick={() => onChange(t.id)}>
          <span aria-hidden="true" className="tab-icon">{t.icon}</span>
          <span>{t.label}</span>
          {t.badge ? <span className="badge" aria-label={`${t.badge} new`}>{t.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function useNow(ms = 1000) {
  const [n, setN] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return n;
}

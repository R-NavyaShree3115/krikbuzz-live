import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';

const SUGGESTIONS = ['Who is the top scorer?', "What's the score?", 'Who is bowling?', 'How many sixes?', 'What happened on the last ball?'];
const SR = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
const SOURCE = {
  data: 'Verified match data', refusal: 'Not in the match data', error: 'Something went wrong',
};

export default function Ask({ matchId }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [speak, setSpeak] = useState(false);
  const [listening, setListening] = useState(false);
  const [copied, setCopied] = useState(null);
  const rec = useRef(null);
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [items.length]);

  const ask = async (question) => {
    const t = question.trim();
    if (!t || busy) return;
    setBusy(true); setQ('');
    const id = Date.now();
    setItems((x) => [...x, { id, q: t, pending: true }]);
    try {
      const r = await api(`/api/matches/${matchId}/ask`, { method: 'POST', body: { question: t } });
      setItems((x) => x.map((i) => (i.id === id ? { ...i, pending: false, a: r.answer, source: r.source } : i)));
      if (speak && 'speechSynthesis' in window) { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(r.answer)); }
    } catch (e) {
      setItems((x) => x.map((i) => (i.id === id ? { ...i, pending: false, a: e.message, source: 'error' } : i)));
    } finally { setBusy(false); }
  };

  const listen = () => {
    if (!SR) return;
    if (listening) { rec.current?.stop(); return; }
    const r = new SR();
    r.lang = 'en-IN'; r.interimResults = false; r.maxAlternatives = 1;
    r.onresult = (e) => { const text = e.results[0][0].transcript; setQ(text); ask(text); };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    rec.current = r; setListening(true); r.start();
  };

  const copyAnswer = async (item) => {
    if (!item.a) return;
    try {
      await navigator.clipboard.writeText(item.a);
      setCopied(item.id);
      window.setTimeout(() => setCopied((id) => id === item.id ? null : id), 1400);
    } catch { /* Clipboard can be unavailable in private contexts. */ }
  };

  return (
    <section className="card ask">
      <div className="ask-heading">
        <h3>Ask the match</h3>
        {items.length > 0 && <button type="button" className="text-btn" onClick={() => setItems([])}>Clear</button>}
      </div>
      <p className="muted small">Answers come only from this match's recorded balls.</p>
      <div className="suggest">{SUGGESTIONS.map((s) => <button key={s} type="button" className="pill-btn" onClick={() => ask(s)} disabled={busy}>{s}</button>)}</div>
      <div className="convo" role="log" aria-live="polite" aria-label="Questions and answers">
        {items.map((i) => (
          <div key={i.id}>
            <p className="q">{i.q}</p>
            <p className={`a ${i.source || ''}`}>{i.pending ? 'Checking the scorecard…' : i.a}
              {i.source && <span className="src">{SOURCE[i.source] || ''}</span>}</p>
            {!i.pending && i.a && (
              <div className="answer-actions">
                <button type="button" onClick={() => copyAnswer(i)}>{copied === i.id ? 'Copied!' : 'Copy'}</button>
                {i.source === 'data' && (
                  <button type="button" onClick={() => ask('What happened on the last ball?')} disabled={busy}>What happened next?</button>
                )}
              </div>
            )}
          </div>
        ))}
        <div ref={end} />
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <label className="sr-only" htmlFor="ask-input">Your question</label>
        <input id="ask-input" value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} placeholder="e.g. Who is the top scorer?" autoComplete="off" />
        {SR && <button type="button" className={`btn ghost icon ${listening ? 'rec' : ''}`} onClick={listen} aria-pressed={listening} aria-label={listening ? 'Stop listening' : 'Ask by voice'}>🎤</button>}
        <button className="btn" disabled={busy || !q.trim()}>Ask</button>
      </form>
      {'speechSynthesis' in window && (
        <label className="check"><input type="checkbox" checked={speak} onChange={(e) => setSpeak(e.target.checked)} /> Read answers aloud</label>
      )}
    </section>
  );
}

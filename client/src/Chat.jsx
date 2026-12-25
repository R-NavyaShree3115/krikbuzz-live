import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { useAuth } from './useAuth.jsx';
import { Empty, FanName } from './ui.jsx';

export default function Chat({ matchId, messages, onSignIn }) {
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [reactions, setReactions] = useState({});
  const [pulse, setPulse] = useState(null);
  const box = useRef(null);
  const stick = useRef(true);

  useEffect(() => {
    const el = box.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const send = async (e) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true); setNote(null);
    try {
      await api(`/api/matches/${matchId}/chat`, { method: 'POST', body: { text: t } });
      setText('');
    } catch (err) {
      if (err.status === 429) setNote({ kind: 'warn', text: `Slow down. You can send 5 messages per 10 seconds${err.body?.error?.retryAfterMs ? ` (try again in ${Math.ceil(err.body.error.retryAfterMs / 1000)}s)` : ''}.` });
      else if (err.status === 422) setNote({ kind: 'err', text: 'That message was blocked by moderation. Keep it friendly.' });
      else setNote({ kind: 'err', text: err.message });
    } finally { setBusy(false); }
  };

  const react = (id, emoji) => {
    setReactions((current) => {
      const next = { ...(current[id] || {}) };
      next[emoji] = next[emoji] ? 0 : 1;
      return { ...current, [id]: next };
    });
  };

  const cheer = (emoji) => {
    setPulse(emoji);
    window.setTimeout(() => setPulse(null), 650);
  };

  return (
    <section className="card chat">
      <div className="chat-heading">
        <h3>Fan chat</h3>
        <span className="live-fans"><i />Live room</span>
      </div>
      <div className="cheer-row" aria-label="Quick reactions">
        <span>Cheer:</span>
        {['🏏', '🔥', '👏', '🎉'].map((emoji) => (
          <button key={emoji} type="button" className={`cheer ${pulse === emoji ? 'burst' : ''}`}
            onClick={() => cheer(emoji)} aria-label={`React ${emoji}`}>{emoji}</button>
        ))}
      </div>
      <div className="chat-log" ref={box} role="log" aria-live="polite" aria-label="Chat messages"
        onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}>
        {messages.length === 0 ? <Empty icon="💬" title="Be the first to say something" /> : messages.map((m) => (
          <article key={m.id} className={`msg ${user?.id === m.user.id ? 'mine' : ''}`}>
            <div className="msg-head">
              <b><FanName name={m.user.name} /></b>
              {m.createdAt && <time>{new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>}
            </div>
            <p>{m.text}</p>
            <div className="msg-actions">
              {['👏', '🔥', '🎯'].map((emoji) => (
                <button key={emoji} type="button" className={reactions[m.id]?.[emoji] ? 'active' : ''}
                  onClick={() => react(m.id, emoji)} aria-label={`React ${emoji} to ${m.user.name}`} aria-pressed={Boolean(reactions[m.id]?.[emoji])}>
                  {emoji}<span>{reactions[m.id]?.[emoji] || ''}</span>
                </button>
              ))}
              {user && (
                <button type="button" onClick={() => { setText(`@${m.user.name.replace(/^Demo: /, '')} `); document.getElementById('chat-input')?.focus(); }}>
                  Reply
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      {user ? (
        <>
          <div className="chat-shortcuts" aria-label="Quick messages">
            {['Great shot! 🔥', 'What a delivery!', 'Back the chase!'].map((quick) => (
              <button key={quick} type="button" onClick={() => setText(quick)}>{quick}</button>
            ))}
          </div>
          <form onSubmit={send} className="composer">
            <label className="sr-only" htmlFor="chat-input">Message</label>
            <input id="chat-input" value={text} onChange={(e) => setText(e.target.value)} maxLength={280}
              placeholder="Say something about the match…" autoComplete="off" />
            <button className="btn" disabled={busy || !text.trim()}>{busy ? '…' : 'Send'}</button>
          </form>
        </>
      ) : <button className="btn" onClick={onSignIn}>Sign in to chat</button>}
      {note && <p role="alert" className={note.kind === 'warn' ? 'warn' : 'err'}>{note.text}</p>}
    </section>
  );
}

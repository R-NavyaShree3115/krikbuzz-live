import { useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { useAuth } from './useAuth.jsx';
import { useMatchStream } from './useMatchStream.js';
import Scoreboard from './Scoreboard.jsx';
import Feed from './Feed.jsx';
import Predict from './Predict.jsx';
import Leaderboard from './Leaderboard.jsx';
import Chat from './Chat.jsx';
import Ask from './Ask.jsx';
import AuthDialog from './AuthDialog.jsx';
import Notify from './Notify.jsx';
import VideoPlayer from './VideoPlayer.jsx';
import { ErrorBox, Spinner, Tabs } from './ui.jsx';

const CONN = {
  live: ['Live', 'ok'], connecting: ['Connecting…', 'warn'], reconnecting: ['Reconnecting…', 'warn'], offline: ['Offline', 'err'],
};

function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const u = () => setOn(true); const d = () => setOn(false);
    window.addEventListener('online', u); window.addEventListener('offline', d);
    return () => { window.removeEventListener('online', u); window.removeEventListener('offline', d); };
  }, []);
  return on;
}

export default function App() {
  const { user, logout } = useAuth();
  const online = useOnline();
  const [matches, setMatches] = useState([]);
  const [matchId, setMatchId] = useState(() => new URLSearchParams(location.search).get('match') || 'demo');
  const [tab, setTab] = useState('feed');
  const [authOpen, setAuthOpen] = useState(false);
  const s = useMatchStream(matchId);

  useEffect(() => { api('/api/matches').then((r) => setMatches(r.matches)).catch(() => {}); }, []);
  const tabs = useMemo(() => [
    { id: 'feed', label: 'Feed', icon: '📣' },
    { id: 'predict', label: 'Predict', icon: '🎯' },
    { id: 'table', label: 'Table', icon: '🏆' },
    { id: 'chat', label: 'Chat', icon: '💬' },
    { id: 'ask', label: 'Ask', icon: '🤖' },
  ], []);

  const [label, tone] = online ? CONN[s.conn] || CONN.connecting : CONN.offline;

  return (
    <div className="app">
      <a href="#main" className="skip">Skip to content</a>
      <header className="top">
        <div className="brand"><span className="logo" aria-hidden="true">🏏</span><h1>Krikbuzz <em>Live</em></h1></div>
        <div className="top-right">
          <span className={`conn ${tone}`} role="status" aria-live="polite"><i aria-hidden="true" />{label}</span>
          <Notify matchId={matchId} />
          {user ? (
            <button className="btn ghost" onClick={logout} aria-label={`Sign out ${user.name}`} title={user.name}>Sign out</button>
          ) : <button className="btn" onClick={() => setAuthOpen(true)}>Sign in</button>}
        </div>
      </header>

      {!online && <p className="banner" role="status">You&apos;re offline. Showing the last saved scorecard; live updates resume when you&apos;re back.</p>}

      <main id="main" className="wrap">
        {matches.length > 1 && (
          <label className="matchsel">Match
            <select value={matchId} onChange={(e) => { setMatchId(e.target.value); setTab('feed'); }}>
              {matches.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
            </select>
          </label>
        )}

        <VideoPlayer ball={s.balls.at(-1)} />

        {s.loading && !s.match && <Spinner label="Loading match" />}
        {s.error && !s.match && <ErrorBox message={`Couldn't load the match: ${s.error}`} />}

        {s.match && (
          <>
            <Scoreboard match={s.match} balls={s.balls} result={s.result} />
            <Tabs tabs={tabs} value={tab} onChange={setTab} />
            <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} tabIndex={0} className="panel">
              {tab === 'feed' && <Feed balls={s.balls} summaries={s.summaries} />}
              {tab === 'predict' && <Predict matchId={matchId} match={s.match} overResult={s.overResult} onSignIn={() => setAuthOpen(true)} />}
              {tab === 'table' && <Leaderboard rows={s.leaderboard} />}
              {tab === 'chat' && <Chat matchId={matchId} messages={s.chat} onSignIn={() => setAuthOpen(true)} />}
              {tab === 'ask' && <Ask matchId={matchId} />}
            </div>
          </>
        )}
      </main>
      <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}

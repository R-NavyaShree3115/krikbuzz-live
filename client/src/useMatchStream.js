// Snapshot over REST, then a WebSocket resumed from the last seq we have seen.
// Reconnects with backoff; the server replays every missed ball (in order) before live ones.
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { api } from './api.js';

const MAX_FEED = 300;
const init = {
  loading: true, error: null, match: null, scorecard: [], summaries: [], balls: [], conn: 'connecting',
  chat: [], leaderboard: [], overResult: null, result: null,
};

function mergeBalls(existing, incoming) {
  const map = new Map(existing.map((b) => [b.seq, b]));
  for (const b of incoming) map.set(b.seq, { ...map.get(b.seq), ...b });
  return [...map.values()].sort((a, b) => a.seq - b.seq).slice(-MAX_FEED);
}

function applyBall(match, ball) {
  if (!match || ball.innings < match.innings) return match;
  const next = { ...match, lastSeq: Math.max(match.lastSeq, ball.seq), innings: ball.innings, score: ball.score,
    battingTeam: ball.score.team, target: ball.score.target };
  if (ball.innings > match.innings) {
    next.firstInnings = ball.innings % 2 === 0 ? match.score : null;
    next.bowlingTeam = match.battingTeam;
  }
  // same rule as the server: the next over, rolling into the following innings after the last one
  if (ball.over + 1 < match.oversLimit) next.predictionOpen = { innings: ball.innings, over: ball.over + 1 };
  else next.predictionOpen = match.loop || ball.innings < 2 ? { innings: ball.innings + 1, over: 0 } : null;
  return next;
}

function reducer(s, a) {
  switch (a.type) {
    case 'reset': return { ...init };
    case 'loaded': return { ...s, loading: false, error: null, match: a.match, scorecard: a.scorecard ?? s.scorecard,
      summaries: a.summaries ?? s.summaries, balls: mergeBalls(s.balls, a.balls || []), result: a.match?.result ?? s.result };
    case 'view': return { ...s, match: a.match, scorecard: a.scorecard ?? s.scorecard, summaries: a.summaries ?? s.summaries, result: a.match.result ?? s.result };
    case 'error': return { ...s, loading: false, error: a.error };
    case 'conn': return { ...s, conn: a.conn };
    case 'ball': return { ...s, balls: mergeBalls(s.balls, [a.ball]), match: applyBall(s.match, a.ball) };
    case 'commentary': return { ...s, balls: s.balls.map((b) => (b.seq === a.seq ? { ...b, commentary: a.text, commentarySource: a.source } : b)) };
    case 'chat': {
      const msgs = a.messages.filter((m) => !s.chat.some((c) => c.id === m.id));
      return msgs.length ? { ...s, chat: [...s.chat, ...msgs].sort((x, y) => x.id - y.id).slice(-200) } : s;
    }
    case 'leaderboard': return { ...s, leaderboard: a.rows };
    case 'over_result': return { ...s, overResult: a.data };
    case 'summary': return { ...s, summaries: [a.data, ...s.summaries.filter((x) => x.innings !== a.data.innings)].sort((x, y) => y.innings - x.innings) };
    case 'match_result': return { ...s, result: a.result };
    default: return s;
  }
}

export function useMatchStream(matchId) {
  const [state, dispatch] = useReducer(reducer, init);
  const reconnectNow = useRef(() => {});

  const refreshView = useCallback(async () => {
    const r = await api(`/api/matches/${matchId}`);
    dispatch({ type: 'view', match: r.match, scorecard: r.scorecard, summaries: r.summaries });
  }, [matchId]);

  useEffect(() => {
    if (!matchId) return undefined;
    let closed = false;
    let ws = null;
    let retry = 0;
    let timer = null;
    let hb = null;
    let lastMsg = Date.now();
    let lastSeq = 0;
    let lastChatId = 0;
    let oversLimit = 5;
    dispatch({ type: 'reset' });

    const loadSide = async () => {
      const [chat, lb] = await Promise.allSettled([
        api(`/api/matches/${matchId}/chat?limit=50&after=${lastChatId}`),
        api(`/api/matches/${matchId}/leaderboard`),
      ]);
      if (chat.status === 'fulfilled') {
        dispatch({ type: 'chat', messages: chat.value.messages });
        for (const m of chat.value.messages) lastChatId = Math.max(lastChatId, m.id);
      }
      if (lb.status === 'fulfilled') dispatch({ type: 'leaderboard', rows: lb.value.leaderboard });
    };

    const connect = () => {
      if (closed) return;
      dispatch({ type: 'conn', conn: retry ? 'reconnecting' : 'connecting' });
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${proto}://${location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeq}`);
      const wasRetry = retry > 0;
      ws.onopen = () => {
        retry = 0; lastMsg = Date.now();
        dispatch({ type: 'conn', conn: 'live' });
        if (wasRetry) { loadSide(); refreshView().catch(() => {}); }
      };
      ws.onmessage = (e) => {
        lastMsg = Date.now();
        let m;
        try { m = JSON.parse(e.data); } catch { return; }
        switch (m.type) {
          case 'ball':
            if (m.seq <= lastSeq) return;
            lastSeq = m.seq;
            dispatch({ type: 'ball', ball: m });
            if (m.score.wickets >= 10 || m.score.legalBalls >= oversLimit * 6
              || (m.score.target != null && m.score.runs >= m.score.target)) refreshView().catch(() => {}); // innings over: pull target / prediction window
            break;
          case 'commentary': dispatch({ type: 'commentary', seq: m.seq, text: m.text, source: m.source }); break;
          case 'chat': lastChatId = Math.max(lastChatId, m.message.id); dispatch({ type: 'chat', messages: [m.message] }); break;
          case 'leaderboard': dispatch({ type: 'leaderboard', rows: m.leaderboard }); break;
          case 'over_result': dispatch({ type: 'over_result', data: m }); break;
          case 'innings_summary': dispatch({ type: 'summary', data: m }); refreshView().catch(() => {}); break;
          case 'match_result': dispatch({ type: 'match_result', result: m.result }); break;
          default: break;
        }
      };
      ws.onclose = () => {
        clearInterval(hb);
        if (closed) return;
        dispatch({ type: 'conn', conn: navigator.onLine ? 'reconnecting' : 'offline' });
        timer = setTimeout(connect, Math.min(500 * 2 ** retry++, 8000));
      };
      ws.onerror = () => { try { ws.close(); } catch { /* already closed */ } };
      hb = setInterval(() => {
        if (ws.readyState !== 1) return;
        ws.send('{"type":"ping"}');
        if (Date.now() - lastMsg > 45_000) ws.close(); // half-open connection: force a reconnect + replay
      }, 15_000);
    };

    reconnectNow.current = () => {
      if (closed || (ws && ws.readyState <= 1)) return;
      clearTimeout(timer); retry = 0; connect();
    };

    const boot = async () => {
      try {
        const [view, tail] = await Promise.all([api(`/api/matches/${matchId}`), api(`/api/matches/${matchId}/balls?tail=60`)]);
        if (closed) return;
        oversLimit = view.match.oversLimit;
        // resume from what we actually hold: view.lastSeq can be newer than the tail and would skip a ball
        lastSeq = tail.balls.at(-1)?.seq ?? 0;
        dispatch({ type: 'loaded', match: view.match, scorecard: view.scorecard, summaries: view.summaries, balls: tail.balls });
        loadSide();
        connect();
      } catch (e) {
        if (closed) return;
        dispatch({ type: 'error', error: e.message });
        timer = setTimeout(boot, 3000);
      }
    };
    boot();

    const wake = () => reconnectNow.current();
    const onVisible = () => { if (document.visibilityState === 'visible') wake(); };
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      closed = true;
      clearTimeout(timer); clearInterval(hb);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', onVisible);
      try { ws?.close(); } catch { /* noop */ }
    };
  }, [matchId, refreshView]);

  return { ...state, refreshView };
}

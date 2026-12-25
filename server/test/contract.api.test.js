import './helpers.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { client, openWs } from './helpers.js';
import { query } from '../src/db.js';

let app, api, adminToken;

before(async () => {
  await (await import('../src/db.js')).migrate();
  await query('TRUNCATE chat_messages, predictions, innings_summaries, balls, push_subscriptions, users, matches RESTART IDENTITY CASCADE');
  const { start } = await import('../src/index.js');
  app = await start({ port: 0, simulator: false });
  api = client(app.port);
  adminToken = await api.admin();
});
after(async () => { await app.stop(); });

test('health returns exactly {status: ok}', async () => {
  const r = await api.get('/api/health');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { status: 'ok' });
});

test('signup / login / bearer auth / validation', async () => {
  const email = `a${Date.now()}@test.dev`;
  let r = await api.post('/api/auth/signup', { email, password: 'password123', name: 'Asha' });
  assert.equal(r.status, 201);
  assert.ok(r.body.token);
  assert.equal(r.body.user.role, 'fan');
  assert.equal(r.body.user.password_hash, undefined);

  r = await api.post('/api/auth/signup', { email, password: 'password123', name: 'Asha' });
  assert.equal(r.status, 409);
  r = await api.post('/api/auth/signup', { email: 'nope', password: 'x', name: '' });
  assert.equal(r.status, 400);
  // cannot self-assign admin
  r = await api.post('/api/auth/signup', { email: `b${Date.now()}@test.dev`, password: 'password123', name: 'B', role: 'admin' });
  assert.equal(r.body.user.role, 'fan');

  r = await api.post('/api/auth/login', { email, password: 'wrong-password' });
  assert.equal(r.status, 401);
  r = await api.post('/api/auth/login', { email, password: 'password123' });
  assert.equal(r.status, 200);
  const me = await api.get('/api/auth/me', r.body.token);
  assert.equal(me.body.user.email, email);
  assert.equal((await api.get('/api/auth/me')).status, 401);
  assert.equal((await api.get('/api/auth/me', 'garbage')).status, 401);
});

test('matches list contains the demo match', async () => {
  const r = await api.get('/api/matches');
  assert.equal(r.status, 200);
  assert.ok(r.body.matches.find((m) => m.id === 'demo'));
});

test('simulate is admin only; balls get gap-free increasing seq; since= works', async () => {
  const fan = await api.signup('fan');
  assert.equal((await api.post('/api/matches/demo/simulate', {})).status, 401);
  assert.equal((await api.post('/api/matches/demo/simulate', {}, fan.token)).status, 403);

  const r = await api.post('/api/matches/demo/simulate', { balls: 8 }, adminToken);
  assert.equal(r.status, 200);
  const seqs = r.body.balls.map((b) => b.seq);
  for (let i = 1; i < seqs.length; i++) assert.equal(seqs[i], seqs[i - 1] + 1);

  const all = (await api.get('/api/matches/demo/balls?since=0')).body.balls;
  const mid = all[2].seq;
  const after = (await api.get(`/api/matches/demo/balls?since=${mid}`)).body.balls;
  assert.equal(after[0].seq, mid + 1);
  assert.equal(after.length, all.length - 3);
  assert.equal((await api.get('/api/matches/demo/balls?since=abc')).status, 400);
  assert.equal((await api.get('/api/matches/nope/balls')).status, 404);
});

test('scoreboard is correct to the ball (legal balls only for overs)', async () => {
  await api.post('/api/matches/demo/simulate', { balls: 20 }, adminToken);
  const { body } = await api.get('/api/matches/demo');
  const balls = (await api.get('/api/matches/demo/balls?since=0')).body.balls
    .filter((b) => b.innings === body.match.innings);
  const runs = balls.reduce((s, b) => s + b.totalRuns, 0);
  const legal = balls.filter((b) => b.legal).length;
  const wk = balls.filter((b) => b.wicket).length;
  assert.equal(body.match.score.runs, runs);
  assert.equal(body.match.score.wickets, wk);
  assert.equal(body.match.score.overs, `${Math.floor(legal / 6)}.${legal % 6}`);
});

test('websocket: live fan-out, and reconnect replays missed balls in order before live ones', async () => {
  const last = (await api.get('/api/matches/demo')).body.match.lastSeq;
  const a = openWs(app.port, 'demo'); // live only
  await a.opened;
  await api.post('/api/matches/demo/simulate', { balls: 3 }, adminToken);
  await a.waitFor((m) => m.filter((x) => x.type === 'ball').length >= 3);
  assert.deepEqual(a.balls().map((b) => b.seq), [last + 1, last + 2, last + 3]);
  a.close();

  // offline: 4 more balls
  await api.post('/api/matches/demo/simulate', { balls: 4 }, adminToken);
  const b = openWs(app.port, 'demo', last + 3);
  await b.opened;
  await api.post('/api/matches/demo/simulate', { balls: 2 }, adminToken);
  await b.waitFor((m) => m.filter((x) => x.type === 'ball').length >= 6);
  const seqs = b.balls().map((x) => x.seq);
  assert.deepEqual(seqs, [1, 2, 3, 4, 5, 6].map((i) => last + 3 + i));
  b.close();

  const bad = await new Promise((res) => { const w = openWs(app.port, 'nope'); w.ws.on('error', () => res('rejected')); w.ws.on('unexpected-response', (_q, r) => res(r.statusCode)); });
  assert.ok(bad === 404 || bad === 'rejected');
});

test('every ball reaches 50 clients within 1 second', async () => {
  const clients = Array.from({ length: 50 }, () => openWs(app.port, 'demo'));
  await Promise.all(clients.map((c) => c.opened));
  await new Promise((r) => setTimeout(r, 100));
  const t0 = Date.now();
  const sim = await api.post('/api/matches/demo/simulate', { balls: 1 }, adminToken);
  const seq = sim.body.balls[0].seq;
  await Promise.all(clients.map((c) => c.waitFor((m) => m.some((x) => x.type === 'ball' && x.seq === seq), 1000)));
  const worst = Math.max(...clients.map((c) => c.messages.find((x) => x.seq === seq).receivedAt - t0));
  assert.ok(worst < 1000, `worst latency ${worst}ms`);
  clients.forEach((c) => c.close());
});

test('predictions: validation, one per over, locking, scoring, leaderboard', async () => {
  const mk = await api.post('/api/matches', { id: 'pred-1', title: 'Prediction test', overs: 2 }, adminToken);
  assert.equal(mk.status, 201);
  const u1 = await api.signup('p1');
  const u2 = await api.signup('p2');
  const path = '/api/matches/pred-1/predictions';

  assert.equal((await api.post(path, { innings: 1, over: 0, bucket: '0-5' })).status, 401);
  assert.equal((await api.post(path, { innings: 1, over: 0, bucket: '7' }, u1.token)).status, 400);
  assert.equal((await api.post(path, { innings: 1, over: 9, bucket: '0-5' }, u1.token)).status, 400);

  assert.equal((await api.post(path, { innings: 1, over: 0, bucket: '6-10' }, u1.token)).status, 201);
  assert.equal((await api.post(path, { innings: 1, over: 0, bucket: '11+' }, u1.token)).status, 409); // one per fan per over
  assert.equal((await api.post(path, { innings: 1, over: 0, bucket: '0-5' }, u2.token)).status, 201);
  // only the next over is open: nothing further ahead
  assert.equal((await api.post(path, { innings: 1, over: 1, bucket: '11+' }, u1.token)).status, 423);
  assert.equal((await api.post(path, { innings: 2, over: 0, bucket: '11+' }, u1.token)).status, 423);

  // bowl the first legal ball -> over 0 locks and over 1 opens
  await api.post('/api/matches/pred-1/simulate', { balls: 1 }, adminToken);
  assert.equal((await api.post(path, { innings: 1, over: 0, bucket: '0-5' }, (await api.signup('late')).token)).status, 423);
  assert.deepEqual((await api.get('/api/matches/pred-1')).body.match.predictionOpen, { innings: 1, over: 1 });
  assert.equal((await api.post(path, { innings: 1, over: 1, bucket: '11+' }, u1.token)).status, 201);

  // finish over 0 and verify scoring
  let overRuns = null;
  const ws = openWs(app.port, 'pred-1');
  await ws.opened;
  for (let i = 0; i < 12 && overRuns === null; i++) {
    await api.post('/api/matches/pred-1/simulate', { balls: 1 }, adminToken);
    await new Promise((r) => setTimeout(r, 30));
    overRuns = ws.messages.find((m) => m.type === 'over_result' && m.over === 0)?.runs ?? null;
  }
  assert.notEqual(overRuns, null, 'over 0 should complete');
  await ws.waitFor((m) => m.some((x) => x.type === 'leaderboard'));
  const { scorePrediction } = await import('../src/predictionLogic.js');
  const mine1 = (await api.get('/api/matches/pred-1/predictions/mine', u1.token)).body.predictions.find((p) => p.over === 0);
  const mine2 = (await api.get('/api/matches/pred-1/predictions/mine', u2.token)).body.predictions.find((p) => p.over === 0);
  assert.equal(mine1.points, scorePrediction('6-10', overRuns));
  assert.equal(mine2.points, scorePrediction('0-5', overRuns));
  const lb = (await api.get('/api/matches/pred-1/leaderboard')).body.leaderboard;
  assert.equal(lb.find((r) => r.userId === u1.user.id).points, mine1.points);
  assert.ok(lb[0].points >= lb[lb.length - 1].points);
  ws.close();
});

test('chat: auth, rate limit 5/10s (429), moderation (422)', async () => {
  const u = await api.signup('chat');
  assert.equal((await api.post('/api/matches/demo/chat', { text: 'hi' })).status, 401);
  assert.equal((await api.post('/api/matches/demo/chat', { text: '   ' }, u.token)).status, 400);

  const ws = openWs(app.port, 'demo');
  await ws.opened;
  const ok = await api.post('/api/matches/demo/chat', { text: 'What a shot!' }, u.token);
  assert.equal(ok.status, 201);
  await ws.waitFor((m) => m.some((x) => x.type === 'chat' && x.message.text === 'What a shot!'), 1000);
  ws.close();

  const burst = await api.signup('burst');
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await api.post('/api/matches/demo/chat', { text: `msg ${i}` }, burst.token)).status);
  assert.deepEqual(statuses, [201, 201, 201, 201, 201, 429]); // 5 per 10 s, the 6th is limited
  const limited = await api.post('/api/matches/demo/chat', { text: 'again' }, burst.token);
  assert.equal(limited.status, 429);
  assert.ok(limited.headers.get('retry-after'));

  const u2 = await api.signup('mod');
  for (const bad of ['you are an idiot', 'f u c k this', 'I will kill you', 'madarchod']) {
    const r = await api.post('/api/matches/demo/chat', { text: bad }, u2.token);
    assert.equal(r.status, 422, bad);
  }
  assert.equal((await api.post('/api/matches/demo/chat', { text: 'Terrible bowling today, class act from the batter' }, u2.token)).status, 201);
  assert.ok((await api.get('/api/matches/demo/chat')).body.messages.length >= 1);
});

test('ask the match: grounded answers and refusals', async () => {
  await api.post('/api/matches', { id: 'ask-1', title: 'Ask test', overs: 2 }, adminToken);
  let r = await api.post('/api/matches/ask-1/ask', { question: 'who is the top scorer?' });
  assert.match(r.body.answer, /No balls|Nobody/);

  await api.post('/api/matches/ask-1/simulate', { balls: 14 }, adminToken);
  const balls = (await api.get('/api/matches/ask-1/balls')).body.balls;
  const byBat = new Map();
  for (const b of balls) byBat.set(b.batter, (byBat.get(b.batter) || 0) + b.runs);
  const max = Math.max(...byBat.values());

  r = await api.post('/api/matches/ask-1/ask', { question: 'Who is the top scorer?' });
  assert.equal(r.status, 200);
  assert.ok(r.body.answer.includes(`with ${max} off`), r.body.answer);
  const topNames = [...byBat].filter(([, v]) => v === max).map(([k]) => k);
  assert.ok(topNames.some((n) => r.body.answer.includes(n)));

  const curInnings = balls[balls.length - 1].innings;
  const cur = balls.filter((b) => b.innings === curInnings);
  const runs = cur.reduce((s, b) => s + b.totalRuns, 0);
  const wk = cur.filter((b) => b.wicket).length;
  r = await api.post('/api/matches/ask-1/ask', { question: 'what is the score?' });
  assert.ok(r.body.answer.includes(`${runs}/${wk} after`), r.body.answer);

  for (const q of ['Who will win the 2030 world cup?', "What is Virat Kohli's career average?", 'will it rain tomorrow in Mumbai?']) {
    r = await api.post('/api/matches/ask-1/ask', { question: q });
    assert.equal(r.body.source, 'refusal', q);
    assert.match(r.body.answer, /don't have that information/);
  }
  assert.equal((await api.post('/api/matches/ask-1/ask', { question: '' })).status, 400);
});

test('innings summary has exactly 3 highlights when an innings ends', async () => {
  await api.post('/api/matches', { id: 'sum-1', title: 'Summary test', overs: 1 }, adminToken);
  await api.post('/api/matches/sum-1/simulate', { balls: 70 }, adminToken);
  let r;
  for (let i = 0; i < 20; i++) {
    r = await api.get('/api/matches/sum-1/innings/1/summary');
    if (r.status === 200) break;
    await new Promise((x) => setTimeout(x, 50));
  }
  assert.equal(r.status, 200);
  assert.equal(r.body.summary.highlights.length, 3);
  const m = (await api.get('/api/matches/sum-1')).body.match;
  assert.equal(m.status, 'completed');
  assert.ok(m.result);
});

test('websocket: a replay far larger than the send buffer arrives complete and in order', async () => {
  await query(`INSERT INTO matches (id,title,team_a,team_b,overs_limit) VALUES ('big-1','Big replay','a','b',5)`);
  await query(`INSERT INTO balls (match_id,seq,innings,over_no,ball,legal,batter,bowler,runs_bat,extras,total_runs,wicket,score,commentary,ts_ms)
    SELECT 'big-1', g, 1, 0, 1, true, 'x', 'y', 0, 0, 0, false, '{}', repeat('z', 500), 0 FROM generate_series(1, 8000) g`);
  const c = openWs(app.port, 'big-1', 0);
  await c.opened;
  await c.waitFor((m) => m.length >= 8000, 15000);
  assert.ok(c.balls().every((b, i) => b.seq === i + 1));
  c.close();
});

test('bad path and query values are rejected or clamped, not 500', async () => {
  assert.equal((await api.get('/api/matches/demo/innings/abc/summary')).status, 400);
  assert.equal((await api.get('/api/matches/demo/chat?limit=-1&after=1.5')).status, 200);
});

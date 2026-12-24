// G1: two server instances, one Redis. A ball produced on instance A must reach a client connected to B.
import './helpers.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { client, openWs } from './helpers.js';
import { query } from '../src/db.js';

const REDIS = process.env.TEST_REDIS_URL || 'redis://localhost:6379';
let A, B, apiA, apiB, adminToken;

before(async () => {
  await (await import('../src/db.js')).migrate();
  await query('TRUNCATE chat_messages, predictions, innings_summaries, balls, push_subscriptions, users, matches RESTART IDENTITY CASCADE');
  const { start } = await import('../src/index.js');
  A = await start({ port: 0, simulator: false, instanceId: 'inst-a', redisUrl: REDIS });
  B = await start({ port: 0, simulator: false, instanceId: 'inst-b', redisUrl: REDIS });
  apiA = client(A.port); apiB = client(B.port);
  adminToken = await apiA.admin();
});
after(async () => { await A.bus.close(); await B.bus.close(); await A.hub.close(); await B.hub.close(); A.server.close(); B.server.close(); await A.sim.stop(); });

test('balls bowled via instance A reach websocket clients on instance B (in order, no duplicates)', async () => {
  const onB = openWs(B.port, 'demo');
  const onA = openWs(A.port, 'demo');
  await Promise.all([onA.opened, onB.opened]);
  const r = await apiA.post('/api/matches/demo/simulate', { balls: 5 }, adminToken);
  const expected = r.body.balls.map((b) => b.seq);
  await onB.waitFor((m) => m.filter((x) => x.type === 'ball').length >= 5);
  await onA.waitFor((m) => m.filter((x) => x.type === 'ball').length >= 5);
  assert.deepEqual(onB.balls().map((b) => b.seq), expected);
  assert.deepEqual(onA.balls().map((b) => b.seq), expected);
  onA.close(); onB.close();
});

test('chat posted on B is delivered to a client on A; rate limit is shared across instances', async () => {
  const u = await apiB.signup('x');
  const onA = openWs(A.port, 'demo');
  await onA.opened;
  assert.equal((await apiB.post('/api/matches/demo/chat', { text: 'hello from B' }, u.token)).status, 201);
  await onA.waitFor((m) => m.some((x) => x.type === 'chat'), 1500);
  onA.close();
  const s = [];
  for (let i = 0; i < 5; i++) s.push((await (i % 2 ? apiA : apiB).post('/api/matches/demo/chat', { text: `n${i}` }, u.token)).status);
  assert.equal(s[4], 429); // 1 + 4 successful = 5, the 6th overall is limited regardless of instance
});

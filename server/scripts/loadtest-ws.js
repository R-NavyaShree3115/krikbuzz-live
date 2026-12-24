#!/usr/bin/env node
// Usage: node scripts/loadtest-ws.js [baseUrl] [clients=50] [balls=6] [matchId=demo]
// Opens N websocket clients, waits for `balls` live balls and reports per-ball delivery latency
// (client receive time minus the server's `ts`; run on the same host or NTP-synced clocks) plus any gaps.
import { WebSocket } from 'ws';

const base = process.argv[2] || 'http://localhost:3000';
const N = Number(process.argv[3] || 50);
const BALLS = Number(process.argv[4] || 6);
const matchId = process.argv[5] || 'demo';
const wsUrl = base.replace(/^http/, 'ws') + `/ws?matchId=${matchId}`;

const clients = [];
let opened = 0;
for (let i = 0; i < N; i++) {
  const c = { seqs: [], lat: [] };
  c.ws = new WebSocket(wsUrl);
  c.ws.on('open', () => { opened += 1; });
  c.ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type !== 'ball') return;
    c.seqs.push(m.seq);
    c.lat.push(Date.now() - m.ts);
  });
  c.ws.on('error', (e) => console.error('ws error', e.message));
  clients.push(c);
}

await new Promise((r) => setTimeout(r, 1500));
console.log(`connected ${opened}/${N} clients to ${wsUrl}; waiting for ${BALLS} live balls...`);
const deadline = Date.now() + BALLS * 6000;
while (Date.now() < deadline && Math.min(...clients.map((c) => c.seqs.length)) < BALLS) await new Promise((r) => setTimeout(r, 200));

const all = clients.flatMap((c) => c.lat).sort((a, b) => a - b);
const q = (p) => all[Math.min(all.length - 1, Math.floor(all.length * p))];
let gaps = 0; let dupes = 0; let short = 0;
for (const c of clients) {
  if (c.seqs.length < BALLS) short += 1;
  for (let i = 1; i < c.seqs.length; i++) {
    if (c.seqs[i] === c.seqs[i - 1]) dupes += 1;
    else if (c.seqs[i] !== c.seqs[i - 1] + 1) gaps += 1;
  }
}
console.log(`deliveries: ${all.length}  p50=${q(0.5)}ms  p95=${q(0.95)}ms  max=${all.at(-1)}ms`);
console.log(`clients that missed balls: ${short}  gaps: ${gaps}  duplicates: ${dupes}`);
const ok = all.at(-1) < 1000 && !gaps && !dupes && !short;
console.log(ok ? 'PASS: every ball reached every client in order within 1s' : 'FAIL');
clients.forEach((c) => c.ws.close());
process.exit(ok ? 0 : 1);

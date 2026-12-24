// WebSocket hub: /ws?matchId=<id>&since=<seq>
//
// Ordering guarantee: a client that connects with `since` receives every stored ball with seq > since,
// in order, BEFORE any live ball. While replaying, live events are queued and flushed afterwards.
// Gap healing: if a live ball arrives with seq > lastSeq+1 (Redis hiccup, slow consumer) the connection
// drops back into catch-up mode and refills from Postgres, so a client never sees a hole.
import { WebSocketServer } from 'ws';
import { ballsAfter, matchExists, maxSeq } from './matchService.js';

const MAX_BUFFERED = 2 * 1024 * 1024;

export class Hub {
  constructor({ bus }) {
    this.bus = bus;
    this.rooms = new Map(); // matchId -> Set<conn>
    this.wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 1024 });
    this.knownMatches = new Map();
    this.lastMax = new Map();
    bus.onEvent((matchId, payload) => this.fanout(matchId, payload));
  }

  get size() {
    let n = 0;
    for (const s of this.rooms.values()) n += s.size;
    return n;
  }

  attach(server) {
    server.on('upgrade', (req, socket, head) => {
      this.handleUpgrade(req, socket, head).catch(() => socket.destroy());
    });
    this.hb = setInterval(() => this.heartbeat(), 25_000);
    this.rec = setInterval(() => this.reconcile().catch(() => {}), 5_000);
    this.hb.unref(); this.rec.unref();
  }

  reject(socket, status, text) {
    socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    socket.destroy();
  }

  async handleUpgrade(req, socket, head) {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/ws') return socket.destroy();
    const matchId = url.searchParams.get('matchId');
    const sinceRaw = url.searchParams.get('since');
    if (!matchId) return this.reject(socket, 400, 'Bad Request');
    let since = null;
    if (sinceRaw !== null && sinceRaw !== '') {
      since = Number(sinceRaw);
      if (!Number.isInteger(since) || since < 0) return this.reject(socket, 400, 'Bad Request');
    }
    if (!(await this.matchKnown(matchId))) return this.reject(socket, 404, 'Not Found');
    this.wss.handleUpgrade(req, socket, head, (ws) => this.onConnection(ws, matchId, since));
  }

  async matchKnown(matchId) {
    if (this.knownMatches.has(matchId)) return true;
    const ok = await matchExists(matchId);
    if (ok) this.knownMatches.set(matchId, true);
    return ok;
  }

  onConnection(ws, matchId, since) {
    const conn = { ws, matchId, state: 'catchup', lastSeq: since, queue: [], alive: true };
    let room = this.rooms.get(matchId);
    if (!room) this.rooms.set(matchId, (room = new Set()));
    room.add(conn);

    ws.on('pong', () => { conn.alive = true; });
    ws.on('message', (raw) => {
      conn.alive = true;
      try {
        if (JSON.parse(raw.toString()).type === 'ping') ws.send('{"type":"pong"}');
      } catch { /* ignore junk */ }
    });
    const drop = () => {
      room.delete(conn);
      if (!room.size) this.rooms.delete(matchId);
    };
    ws.on('close', drop);
    ws.on('error', drop);

    this.catchup(conn).catch(() => ws.terminate());
  }

  send(conn, str) {
    const { ws } = conn;
    if (ws.readyState !== ws.OPEN) return;
    if (ws.bufferedAmount > MAX_BUFFERED) { ws.terminate(); return; } // too slow: it will reconnect and replay
    ws.send(str);
  }

  sendAndDrain(conn, str) {
    const { ws } = conn;
    if (ws.readyState !== ws.OPEN) return Promise.resolve();
    return new Promise((resolve) => ws.send(str, () => resolve()));
  }

  fanout(matchId, payload) {
    const room = this.rooms.get(matchId);
    if (!room || !room.size) return;
    const str = JSON.stringify(payload); // serialise once, send the same string to every socket
    for (const conn of room) this.deliver(conn, payload, str);
  }

  deliver(conn, payload, str) {
    if (conn.state === 'catchup') { conn.queue.push([payload, str]); return; }
    if (payload.type !== 'ball') return this.send(conn, str);
    if (payload.seq <= conn.lastSeq) return; // duplicate (local + redis, or replay overlap)
    if (payload.seq === conn.lastSeq + 1) {
      conn.lastSeq = payload.seq;
      return this.send(conn, str);
    }
    // gap: switch to catch-up, keeping this ball queued
    conn.state = 'catchup';
    conn.queue.push([payload, str]);
    this.catchup(conn).catch(() => conn.ws.terminate());
  }

  async catchup(conn) {
    conn.state = 'catchup';
    if (conn.lastSeq === null) conn.lastSeq = await maxSeq(conn.matchId); // live-only subscriber
    for (;;) {
      // 1. drain stored balls
      let rows;
      do {
        rows = await ballsAfter(conn.matchId, conn.lastSeq, 500);
        for (const [i, b] of rows.entries()) {
          conn.lastSeq = b.seq;
          // wait for each batch to drain, so a long replay is paced instead of tripping MAX_BUFFERED
          if (i === rows.length - 1) await this.sendAndDrain(conn, JSON.stringify(b));
          else this.send(conn, JSON.stringify(b));
        }
        if (conn.ws.readyState !== conn.ws.OPEN) return;
      } while (rows.length === 500);
      // 2. flush what arrived while we were reading
      const q = conn.queue;
      conn.queue = [];
      let gap = false;
      for (const [p, s] of q) {
        if (p.type !== 'ball') { this.send(conn, s); continue; }
        if (p.seq <= conn.lastSeq) continue;
        if (p.seq === conn.lastSeq + 1 && !gap) { conn.lastSeq = p.seq; this.send(conn, s); } else gap = true;
      }
      // no await between this check and the state flip, so nothing can be queued in between
      if (!gap && conn.queue.length === 0) { conn.state = 'live'; return; }
    }
  }

  heartbeat() {
    for (const room of this.rooms.values()) {
      for (const conn of room) {
        if (!conn.alive) { conn.ws.terminate(); continue; }
        conn.alive = false;
        try { conn.ws.ping(); } catch { /* socket gone */ }
      }
    }
  }

  /** Safety net if pub/sub drops an event: heal connections that stayed behind for a full tick. */
  async reconcile() {
    for (const [matchId, room] of this.rooms) {
      const prevMax = this.lastMax.get(matchId) ?? 0;
      const max = await maxSeq(matchId);
      this.lastMax.set(matchId, max);
      for (const conn of room) {
        if (conn.state === 'live' && conn.lastSeq < prevMax) {
          this.catchup(conn).catch(() => conn.ws.terminate());
        }
      }
    }
    for (const id of this.lastMax.keys()) if (!this.rooms.has(id)) this.lastMax.delete(id);
  }

  async close() {
    clearInterval(this.hb); clearInterval(this.rec);
    for (const room of this.rooms.values()) for (const c of room) c.ws.close(1001, 'server shutting down');
    this.wss.close();
  }
}

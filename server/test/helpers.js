import { WebSocket } from 'ws';

export const TEST_ENV = {
  DATABASE_URL: process.env.TEST_DATABASE_URL || 'postgres://postgres@localhost:5432/krikbuzz_test',
  ADMIN_EMAIL: 'admin@test.dev',
  ADMIN_PASSWORD: 'admin-password-1',
  JWT_SECRET: 'test-secret',
};
Object.assign(process.env, TEST_ENV);

export function client(port) {
  const base = `http://localhost:${port}`;
  const call = async (method, path, body, token) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let json = null;
    try { json = await res.json(); } catch { /* empty */ }
    return { status: res.status, body: json, headers: res.headers };
  };
  return {
    base, call,
    get: (p, t) => call('GET', p, undefined, t),
    post: (p, b, t) => call('POST', p, b, t),
    async signup(prefix = 'u') {
      const email = `${prefix}${Date.now()}${Math.random().toString(36).slice(2, 7)}@test.dev`;
      const r = await call('POST', '/api/auth/signup', { email, password: 'password123', name: `Fan ${prefix}` });
      return { token: r.body.token, user: r.body.user, email };
    },
    async admin() {
      const r = await call('POST', '/api/auth/login', { email: TEST_ENV.ADMIN_EMAIL, password: TEST_ENV.ADMIN_PASSWORD });
      return r.body.token;
    },
  };
}

/** Opens /ws and collects JSON messages. */
export function openWs(port, matchId, since) {
  const url = `ws://localhost:${port}/ws?matchId=${matchId}${since === undefined ? '' : `&since=${since}`}`;
  const ws = new WebSocket(url);
  const messages = [];
  const waiters = [];
  ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    m.receivedAt = Date.now();
    messages.push(m);
    for (const w of waiters.slice()) w();
  });
  const opened = new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  const waitFor = (pred, ms = 5000) => new Promise((res, rej) => {
    const check = () => { if (pred(messages)) { res(messages); return true; } return false; };
    if (check()) return;
    const t = setTimeout(() => rej(new Error('timeout waiting for ws condition; got ' + messages.length)), ms);
    const w = () => { if (check()) { clearTimeout(t); waiters.splice(waiters.indexOf(w), 1); } };
    waiters.push(w);
  });
  return { ws, messages, opened, waitFor, balls: () => messages.filter((m) => m.type === 'ball'), close: () => ws.close() };
}

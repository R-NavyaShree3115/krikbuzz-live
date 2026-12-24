import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { z } from 'zod';
import { config } from './config.js';
import { query } from './db.js';
import {
  checkPassword, hashPassword, optionalAuth, publicUser, requireAuth, requireRole, signToken,
} from './auth.js';
import { HttpError, badRequest, conflict, notFound } from './errors.js';
import * as ms from './matchService.js';
import { moderate } from './moderation.js';
import { answerQuestion } from './ask.js';
import { BUCKETS } from './predictionLogic.js';
import { pushEnabled, saveSubscription } from './push.js';
import { TEAMS } from './engine.js';

const PORT = Number(process.env.PORT || 8080);
console.log(`Starting server on port ${PORT}`);
const parse = (schema, data) => {
  const r = schema.safeParse(data);
  if (!r.success) {
    throw badRequest(r.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '), 'validation_error');
  }
  return r.data;
};

const signupSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8, 'must be at least 8 characters').max(72),
  name: z.string().trim().min(1).max(50),
});
const loginSchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(72) });
const predictionSchema = z.object({
  innings: z.number().int().min(1).max(1000),
  over: z.number().int().min(0).max(100),
  bucket: z.enum(BUCKETS),
});
const chatSchema = z.object({ text: z.string().trim().min(1, 'cannot be empty').max(280) });
const askSchema = z.object({ question: z.string().trim().min(1, 'cannot be empty').max(300) });
const simSchema = z.object({
  balls: z.number().int().min(1).max(120).optional(),
  action: z.enum(['start', 'stop']).optional(),
});
const createMatchSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{3,40}$/),
  title: z.string().trim().min(3).max(80),
  overs: z.number().int().min(1).max(20).default(5),
  loop: z.boolean().default(false),
});

export function createApp({ bus, hub, limiter, live }) {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
  app.use(cors());
  app.use(express.json({ limit: '10kb' }));

  const ipLimit = (name, limit, windowMs) => async (req, res, next) => {
    const r = await limiter.hit(`${name}:${req.ip}`, limit, windowMs);
    if (!r.ok) {
      res.set('Retry-After', String(Math.ceil(r.retryAfterMs / 1000)));
      return next(new HttpError(429, 'rate_limited', 'Too many requests'));
    }
    next();
  };

  // ------------------------------------------------------------ health
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.get('/api/stats', (_req, res) => res.json({ instance: config.instanceId, wsConnections: hub.size }));

  // ------------------------------------------------------------ auth
  app.post('/api/auth/signup', ipLimit('auth', 120, 60_000), async (req, res) => {
    const { email, password, name } = parse(signupSchema, req.body);
    try {
      const { rows: [u] } = await query(
        `INSERT INTO users (email, name, password_hash, role) VALUES ($1,$2,$3,'fan') RETURNING id, email, name, role`,
        [email, name, await hashPassword(password)]);
      res.status(201).json({ token: signToken(u), user: publicUser(u) });
    } catch (e) {
      if (e.code === '23505') throw conflict('Email already registered', 'email_taken');
      throw e;
    }
  });

  app.post('/api/auth/login', ipLimit('auth', 120, 60_000), async (req, res) => {
    const { email, password } = parse(loginSchema, req.body);
    const { rows: [u] } = await query('SELECT * FROM users WHERE email = $1', [email]);
    if (!u || !(await checkPassword(password, u.password_hash))) {
      throw new HttpError(401, 'invalid_credentials', 'Invalid email or password');
    }
    res.json({ token: signToken(u), user: publicUser(u) });
  });

  app.get('/api/auth/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

  // ------------------------------------------------------------ matches
  app.get('/api/matches', async (_req, res) => res.json({ matches: await ms.listMatches() }));

  app.post('/api/matches', requireAuth, requireRole('admin'), async (req, res) => {
    const b = parse(createMatchSchema, req.body);
    if (await ms.matchExists(b.id)) throw conflict('Match id already exists');
    await ms.ensureMatch(b.id, { title: b.title, oversLimit: b.overs, loop: b.loop });
    res.status(201).json({ match: await ms.matchView(await ms.requireMatch(b.id)) });
  });

  app.get('/api/matches/:id', async (req, res) => {
    const m = await ms.requireMatch(req.params.id);
    const view = await ms.matchView(m);
    const { stats } = await ms.statsForMatch(m);
    res.json({ match: view, scorecard: stats.innings, summaries: await ms.listSummaries(m.id) });
  });

  app.get('/api/matches/:id/balls', async (req, res) => {
    await ms.requireMatch(req.params.id);
    const q = z.object({
      since: z.coerce.number().int().min(0).default(0),
      limit: z.coerce.number().int().min(1).max(20000).default(20000),
      tail: z.coerce.number().int().min(1).max(500).optional(),
    }).safeParse(req.query);
    if (!q.success) throw badRequest('since/limit/tail must be non-negative integers', 'validation_error');
    const balls = q.data.tail
      ? await ms.ballsTail(req.params.id, q.data.tail)
      : await ms.ballsAfter(req.params.id, q.data.since, q.data.limit);
    res.json({ balls, lastSeq: balls.length ? balls[balls.length - 1].seq : q.data.since });
  });

  app.post('/api/matches/:id/simulate', requireAuth, requireRole('admin'), async (req, res) => {
    const m = await ms.requireMatch(req.params.id);
    const body = parse(simSchema, req.body || {});
    if (body.action) {
      await query('UPDATE matches SET autoplay = $2 WHERE id = $1', [m.id, body.action === 'start']);
      return res.json({ ok: true, autoplay: body.action === 'start' });
    }
    if (m.status === 'completed') throw conflict('Match already completed', 'match_completed');
    const balls = await live.bowlMany(m.id, body.balls ?? 1);
    res.json({ ok: true, balls });
  });

  // ------------------------------------------------------------ predictions
  app.post('/api/matches/:id/predictions', requireAuth, async (req, res) => {
    const b = parse(predictionSchema, req.body);
    const p = await ms.createPrediction(req.params.id, req.user.id, b);
    res.status(201).json({ prediction: p });
  });
  app.get('/api/matches/:id/predictions/mine', requireAuth, async (req, res) => {
    await ms.requireMatch(req.params.id);
    res.json({ predictions: await ms.myPredictions(req.params.id, req.user.id) });
  });
  app.get('/api/matches/:id/leaderboard', async (req, res) => {
    await ms.requireMatch(req.params.id);
    res.json({ leaderboard: await ms.leaderboard(req.params.id, 50) });
  });

  // ------------------------------------------------------------ chat
  app.get('/api/matches/:id/chat', async (req, res) => {
    await ms.requireMatch(req.params.id);
    const limit = Math.max(1, Math.min(Math.trunc(Number(req.query.limit)) || 50, 200));
    res.json({ messages: await ms.chatHistory(req.params.id, { limit, afterId: Math.max(0, Math.trunc(Number(req.query.after)) || 0) }) });
  });

  app.post('/api/matches/:id/chat', requireAuth, async (req, res) => {
    await ms.requireMatch(req.params.id);
    // 5 messages / 10 s per user. Counted before moderation so spam cannot burn LLM calls.
    const rl = await limiter.hit(`chat:${req.user.id}`, 5, 10_000);
    if (!rl.ok) {
      res.set('Retry-After', String(Math.ceil(rl.retryAfterMs / 1000)));
      throw new HttpError(429, 'rate_limited', 'Slow down: max 5 messages per 10 seconds',
        { retryAfterMs: rl.retryAfterMs });
    }
    const { text } = parse(chatSchema, req.body);
    const verdict = await moderate(text);
    if (!verdict.allowed) {
      throw new HttpError(422, 'message_blocked', 'Your message was blocked by moderation', { reason: verdict.reason });
    }
    const message = await ms.insertChat(req.params.id, req.user, text);
    bus.publish(req.params.id, { type: 'chat', matchId: req.params.id, message });
    res.status(201).json({ message });
  });

  // ------------------------------------------------------------ ask the match
  app.post('/api/matches/:id/ask', optionalAuth, async (req, res) => {
    const m = await ms.requireMatch(req.params.id);
    const { question } = parse(askSchema, req.body);
    const rl = await limiter.hit(`ask:${req.user ? 'u' + req.user.id : req.ip}`, 20, 60_000);
    if (!rl.ok) {
      res.set('Retry-After', String(Math.ceil(rl.retryAfterMs / 1000)));
      throw new HttpError(429, 'rate_limited', 'Too many questions, try again shortly');
    }
    const { stats, balls } = await ms.statsForMatch(m);
    const view = await ms.matchView(m);
    const out = await answerQuestion(question, { stats, match: { ...view, title: m.title }, view, recent: balls.slice(-12) });
    res.json({ answer: out.answer, source: out.source });
  });

  // ------------------------------------------------------------ summaries & push
  app.get('/api/matches/:id/innings/:n/summary', async (req, res) => {
    await ms.requireMatch(req.params.id);
    const n = parse(z.coerce.number().int().min(1).max(1_000_000), req.params.n);
    const s = await ms.getSummary(req.params.id, n);
    if (!s) throw notFound('Summary not available yet (innings still in progress)');
    res.json({ summary: s });
  });
  app.get('/api/push/key', (_req, res) => res.json({ enabled: pushEnabled, key: pushEnabled ? config.vapidPublic : null }));
  app.post('/api/matches/:id/push', async (req, res) => {
    if (!pushEnabled) throw new HttpError(501, 'push_disabled', 'Push notifications are not configured');
    await ms.requireMatch(req.params.id);
    const sub = parse(z.object({ endpoint: z.string().url(), keys: z.object({ p256dh: z.string(), auth: z.string() }) }), req.body);
    await saveSubscription(req.params.id, sub);
    res.status(201).json({ ok: true });
  });

  // ------------------------------------------------------------ static client + errors
  app.use('/api', (_req, _res, next) => next(notFound('Unknown API route')));
  const dir = config.clientDir && path.resolve(config.clientDir);
  if (dir && fs.existsSync(path.join(dir, 'index.html'))) {
    app.use(express.static(dir, { index: 'index.html', maxAge: '1h', setHeaders: (r, f) => { if (f.endsWith('sw.js') || f.endsWith('index.html')) r.setHeader('Cache-Control', 'no-cache'); } }));
    app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(path.join(dir, 'index.html')) : next()));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: { code: err.code, message: err.message, ...err.extra } });
    }
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: { code: 'bad_json', message: 'Invalid JSON body' } });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: { code: 'too_large', message: 'Body too large' } });
    console.error('[error]', err);
    res.status(500).json({ error: { code: 'internal', message: 'Internal server error' } });
  });

  return app;
}
console.log(`link: http://localhost:${PORT}`);
export { TEAMS };

// Always-on ball simulator. One instance at a time is the "leader" (Postgres advisory lock) and drives
// every match with autoplay=true, one ball per interval, forever for looping matches.
import pg from 'pg';
import { config } from './config.js';
import { pool, query } from './db.js';

const LOCK_ID = 727001;

export class Simulator {
  constructor({
    live,
    intervalMinMs = config.ballIntervalMinMs,
    intervalMaxMs = config.ballIntervalMaxMs,
    random = Math.random,
  }) {
    this.live = live;
    this.intervalMinMs = intervalMinMs;
    this.intervalMaxMs = intervalMaxMs;
    this.random = random;
    this.leader = null; // dedicated connection holding the advisory lock
    this.stopped = false;
    this.timer = null;
  }

  nextIntervalMs() {
    return this.intervalMinMs + Math.floor(this.random() * (this.intervalMaxMs - this.intervalMinMs + 1));
  }

  start() {
    this.stopped = false;
    this.campaign();
  }

  async campaign() {
    if (this.stopped) return;
    try {
      if (!this.leader) await this.tryLead();
    } catch (e) { console.error('[sim] election error', e.message); }
    if (!this.stopped && !this.leader) this.timer = setTimeout(() => this.campaign(), 5000);
  }

  async tryLead() {
    const client = new pg.Client({
      connectionString: config.databaseUrl, ssl: config.pgSsl ? { rejectUnauthorized: false } : undefined,
    });
    client.on('error', () => this.loseLeadership());
    await client.connect();
    const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS ok', [LOCK_ID]);
    if (!rows[0].ok) { await client.end().catch(() => {}); return; }
    this.leader = client;
    console.log(`[sim] instance ${config.instanceId} is simulator leader, ${this.intervalMinMs}-${this.intervalMaxMs}ms per ball`);
    this.loop();
  }

  loseLeadership() {
    const c = this.leader;
    this.leader = null;
    c?.end().catch(() => {});
    if (!this.stopped) this.timer = setTimeout(() => this.campaign(), 2000);
  }

  async loop() {
    while (this.leader && !this.stopped) {
      const intervalMs = this.nextIntervalMs();
      const started = Date.now();
      try {
        const { rows } = await query('SELECT id FROM matches WHERE autoplay = true AND status <> \'completed\'');
        await Promise.all(rows.map((r) => this.live.bowl(r.id).catch((e) => console.error('[sim] bowl failed', r.id, e.message))));
      } catch (e) { console.error('[sim] tick failed', e.message); }
      const remainingMs = Math.max(0, intervalMs - (Date.now() - started));
      await new Promise((r) => { this.timer = setTimeout(r, remainingMs); });
    }
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    const c = this.leader;
    this.leader = null;
    if (c) await c.end().catch(() => {});
  }
}
export { pool };

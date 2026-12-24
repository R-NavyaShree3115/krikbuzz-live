import fs from 'node:fs';
import pg from 'pg';
import { config } from './config.js';

// BIGINT / COUNT(*) come back as JS numbers (our values stay far below 2^53).
pg.types.setTypeParser(20, (v) => parseInt(v, 10));

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  max: config.pgPool,
  ssl: config.pgSsl ? { rejectUnauthorized: false } : undefined,
});
pool.on('error', (e) => console.error('[pg] idle client error', e.message));

export const query = (text, params) => pool.query(text, params);

export async function tx(fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

export async function migrate() {
  const sql = fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
  const c = await pool.connect();
  try {
    // two instances booting together must not race on CREATE TABLE
    await c.query('SELECT pg_advisory_lock(727000)');
    await c.query(sql);
    await c.query('SELECT pg_advisory_unlock(727000)');
  } finally {
    c.release();
  }
}

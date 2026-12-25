import { randomBytes } from 'node:crypto';
import { hashPassword } from './auth.js';
import { config } from './config.js';
import { tx } from './db.js';
import { initialState } from './engine.js';
import { scorePrediction, BUCKETS } from './predictionLogic.js';
import { gameInnings, gameOfInnings } from './stats.js';
import { openOver } from './matchService.js';

const FANS = [
  { email: 'demo-fan-1@example.invalid', name: 'Demo: Maya' },
  { email: 'demo-fan-2@example.invalid', name: 'Demo: Arjun' },
  { email: 'demo-fan-3@example.invalid', name: 'Demo: Nia' },
  { email: 'demo-fan-4@example.invalid', name: 'Demo: Kabir' },
];

const WELCOME_CHAT = [
  'Welcome to the match! Who are you backing?',
  'Big game energy — let’s see how this over goes.',
  'A close chase makes every run count.',
  'Good luck to both teams!',
];

async function ensureFans(c) {
  const fans = [];
  for (const fan of FANS) {
    const { rows: [existing] } = await c.query('SELECT id, name FROM users WHERE email = $1', [fan.email]);
    if (existing) {
      fans.push(existing);
      continue;
    }
    const passwordHash = await hashPassword(randomBytes(32).toString('hex'));
    const { rows: [created] } = await c.query(
      `INSERT INTO users (email, name, password_hash, role)
       VALUES ($1, $2, $3, 'fan') RETURNING id, name`,
      [fan.email, fan.name, passwordHash],
    );
    fans.push(created);
  }
  return fans;
}

async function seedPredictions(c, matchId, match, fans) {
  const state = match.sim_state || initialState(match.overs_limit);
  if (state.finished) return;

  const [firstInnings] = gameInnings(gameOfInnings(state.innings));
  const finalInnings = state.innings + 1;
  const { rows } = await c.query(
    `SELECT innings, over_no, COUNT(*) FILTER (WHERE legal)::int AS legal_balls,
            COALESCE(SUM(total_runs), 0)::int AS runs
     FROM balls WHERE match_id = $1 AND innings BETWEEN $2 AND $3
     GROUP BY innings, over_no`,
    [matchId, firstInnings, finalInnings],
  );
  const overData = new Map(rows.map((r) => [`${r.innings}:${r.over_no}`, r]));
  // like real fans, demo fans only ever predict the next over; completed overs are back-filled with scores
  const open = await openOver(c, match, state);

  for (let innings = firstInnings; innings <= finalInnings; innings += 1) {
    for (let over = 0; over < match.overs_limit; over += 1) {
      const data = overData.get(`${innings}:${over}`);
      if (innings < state.innings && !data) continue;
      const isOpen = open?.innings === innings && open.over === over;
      const completed = Boolean(data) && (innings < state.innings || over < state.over);
      if (!isOpen && !completed) continue;

      const actualRuns = completed ? data.runs : null;
      for (const [index, fan] of fans.entries()) {
        const bucket = BUCKETS[(index + innings + over) % BUCKETS.length];
        const points = actualRuns == null ? null : scorePrediction(bucket, actualRuns);
        await c.query(
          `INSERT INTO predictions (match_id, user_id, innings, over_no, bucket, points, actual_runs, scored_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $6::int IS NULL THEN NULL ELSE now() END)
           ON CONFLICT (match_id, user_id, innings, over_no) DO NOTHING`,
          [matchId, fan.id, innings, over, bucket, points, actualRuns],
        );
      }
    }
  }
}

async function insertChat(c, matchId, fan, text) {
  const { rows: [row] } = await c.query(
    `INSERT INTO chat_messages (match_id, user_id, text) VALUES ($1, $2, $3)
     RETURNING id, created_at`,
    [matchId, fan.id, text],
  );
  return { id: row.id, user: { id: fan.id, name: fan.name }, text, createdAt: row.created_at };
}

// Called once an over completes, so demo fans keep playing on the over that opens next.
export async function addDemoPredictions(matchId) {
  if (!config.demoActivity) return;
  await tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['balls:' + matchId]);
    const { rows: [match] } = await c.query('SELECT * FROM matches WHERE id = $1', [matchId]);
    const open = match?.sim_state && await openOver(c, match, match.sim_state);
    if (!open) return;
    const fans = await ensureFans(c);
    for (const [index, fan] of fans.entries()) {
      await c.query(
        `INSERT INTO predictions (match_id, user_id, innings, over_no, bucket) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (match_id, user_id, innings, over_no) DO NOTHING`,
        [matchId, fan.id, open.innings, open.over, BUCKETS[(index + open.innings + open.over) % BUCKETS.length]],
      );
    }
  });
}

export async function seedDemoActivity(matchId) {
  if (!config.demoActivity) return;
  await tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`demo-activity:${matchId}`]);
    const { rows: [match] } = await c.query('SELECT * FROM matches WHERE id = $1', [matchId]);
    if (!match) throw new Error(`Cannot seed demo activity: match ${matchId} not found`);

    const fans = await ensureFans(c);
    await seedPredictions(c, matchId, match, fans);

    const { rowCount } = await c.query(
      'SELECT 1 FROM chat_messages WHERE match_id = $1 AND user_id = ANY($2::int[]) LIMIT 1',
      [matchId, fans.map((fan) => fan.id)],
    );
    if (!rowCount) {
      for (const [index, text] of WELCOME_CHAT.entries()) {
        await insertChat(c, matchId, fans[index], text);
      }
    }
  });
}


export async function addDemoOverChat(matchId, { innings, over, runs }) {
  if (!config.demoActivity) return null;

  // Post only after overs 2 and 4.
  const completedOver = over + 1;
  if (completedOver % 2 !== 0) return null;

  return tx(async (c) => {
    await c.query(
      'SELECT pg_advisory_xact_lock(hashtext($1))',
      [`demo-activity:${matchId}`],
    );

    const { rows: [fan] } = await c.query(
      'SELECT id, name FROM users WHERE email = $1',
      [FANS[(innings + Math.floor(over / 2)) % FANS.length].email],
    );

    if (!fan) return null;

    let messages;

    if (runs === 0) {
      messages = [
        'No runs conceded! Excellent bowling.',
        'A quiet over. The pressure is building.',
      ];
    } else if (runs <= 3) {
      messages = [
        'Just a few runs added to the total.',
        'The batters are rotating the strike.',
      ];
    } else if (runs <= 6) {
      messages = [
        'A steady over for the batting side.',
        'Useful runs on the board.',
      ];
    } else if (runs <= 10) {
      messages = [
        'A productive over! The batting side is finding momentum.',
        'Good scoring in that over!',
      ];
    } else {
      messages = [
        'Big over! The crowd is getting louder.',
        'The bowlers need a response.',
        'That over could change the momentum!',
      ];
    }

    const index = (innings + completedOver) % messages.length;

    return insertChat(
      c,
      matchId,
      fan,
      `Over ${completedOver}: ${messages[index]}`,
    );
  });
}

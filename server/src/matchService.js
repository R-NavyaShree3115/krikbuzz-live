// All match persistence: sequenced ball storage (transactional), scorecard reads, prediction rules.
import { query, tx } from './db.js';
import { bowl, initialState, TEAMS, battingKey, bowlingKey } from './engine.js';
import { BUCKETS, scorePrediction, bucketOf } from './predictionLogic.js';
import { conflict, HttpError, notFound } from './errors.js';
import { gameInnings, gameOfInnings, gameStats } from './stats.js';

export function rowToBall(r) {
  return {
    type: 'ball',
    matchId: r.match_id,
    seq: r.seq,
    innings: r.innings,
    over: r.over_no,
    ball: r.ball,
    overLabel: `${r.over_no}.${r.ball}`,
    legal: r.legal,
    batter: r.batter,
    bowler: r.bowler,
    runs: r.runs_bat,
    extras: r.extras,
    extraType: r.extra_type,
    totalRuns: r.total_runs,
    wicket: r.wicket,
    wicketKind: r.wicket_kind,
    dismissed: r.dismissed,
    score: r.score,
    commentary: r.commentary,
    commentarySource: r.commentary_source,
    ts: r.ts_ms,
  };
}

const matchRowToApi = (m) => ({
  id: m.id, title: m.title, status: m.status, oversLimit: m.overs_limit,
  teams: { a: m.team_a, b: m.team_b }, loop: m.loop, autoplay: m.autoplay, result: m.result,
});

export async function ensureMatch(id, { title, oversLimit, loop = false, autoplay = false }) {
  await query(
    `INSERT INTO matches (id, title, team_a, team_b, overs_limit, loop, autoplay, status, sim_state)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
    [id, title, TEAMS.A.name, TEAMS.B.name, oversLimit, loop, autoplay, autoplay ? 'live' : 'scheduled',
      JSON.stringify(initialState(oversLimit))],
  );
}

export async function getMatchRow(id) {
  const { rows } = await query('SELECT * FROM matches WHERE id = $1', [id]);
  return rows[0] || null;
}
export async function requireMatch(id) {
  const m = await getMatchRow(id);
  if (!m) throw notFound('Match not found');
  return m;
}
export async function matchExists(id) {
  const { rowCount } = await query('SELECT 1 FROM matches WHERE id = $1', [id]);
  return rowCount > 0;
}
export async function maxSeq(matchId) {
  const { rows } = await query('SELECT COALESCE(MAX(seq),0) AS s FROM balls WHERE match_id = $1', [matchId]);
  return rows[0].s;
}

// ------------------------------------------------------------------ ball writes
/**
 * Bowl and persist exactly one delivery. One transaction, serialised per match by an advisory lock,
 * so `seq` is gap-free and strictly increasing even with several writers (two instances, admin + autoplay).
 */
export async function appendBall(matchId, { rng = Math.random, now = Date.now } = {}) {
  return tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['balls:' + matchId]);
    const { rows: [m] } = await c.query('SELECT * FROM matches WHERE id = $1', [matchId]);
    if (!m) throw notFound('Match not found');
    const state = m.sim_state || initialState(m.overs_limit);
    if (state.finished) return null;

    const { rows: [last] } = await c.query(
      'SELECT seq FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT 1', [matchId]);
    const seq = (last?.seq || 0) + 1;
    const step = bowl(state, rng, { loop: m.loop });
    const b = step.ball;

    const { rows: [row] } = await c.query(
      `INSERT INTO balls (match_id, seq, innings, over_no, ball, legal, batter, bowler, runs_bat, extras,
         extra_type, total_runs, wicket, wicket_kind, dismissed, score, ts_ms)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING *`,
      [matchId, seq, b.innings, b.over, b.ball, b.legal, b.batter, b.bowler, b.runs, b.extras,
        b.extraType, b.totalRuns, b.wicket, b.wicketKind, b.dismissed, JSON.stringify(b.score), now()],
    );

    let overResult = null;
    let inningsVoided = false;
    if (step.events.overDone) {
      overResult = await scoreOver(c, matchId, b.innings, step.events.completedOver);
    }
    if (step.events.inningsEnd) {
      // overs that will never be bowled: predictions on them score 0 instead of hanging forever
      await c.query(
        `UPDATE predictions SET points = 0, scored_at = now()
         WHERE match_id = $1 AND innings = $2 AND points IS NULL`, [matchId, b.innings]);
      inningsVoided = true;
    }

    await c.query(
      `UPDATE matches SET sim_state = $2, status = $3, result = COALESCE($4, result) WHERE id = $1`,
      [matchId, JSON.stringify(step.state), step.events.matchEnd ? 'completed' : 'live', step.events.result]);

    return { ball: rowToBall(row), events: { ...step.events, overResult, inningsVoided }, matchId };
  });
}

async function scoreOver(c, matchId, innings, over) {
  const { rows: [r] } = await c.query(
    `SELECT COALESCE(SUM(total_runs),0)::int AS runs FROM balls
     WHERE match_id = $1 AND innings = $2 AND over_no = $3`, [matchId, innings, over]);
  const { rows: preds } = await c.query(
    `SELECT id, bucket FROM predictions
     WHERE match_id = $1 AND innings = $2 AND over_no = $3 AND points IS NULL`, [matchId, innings, over]);
  if (preds.length) {
    await c.query(
      `UPDATE predictions p SET points = v.points, actual_runs = $3::int, scored_at = now()
       FROM unnest($1::bigint[], $2::int[]) AS v(id, points) WHERE p.id = v.id`,
      [preds.map((p) => p.id), preds.map((p) => scorePrediction(p.bucket, r.runs)), r.runs]);
  }
  return { innings, over, runs: r.runs, bucket: bucketOf(r.runs), scored: preds.length };
}

export async function setCommentary(matchId, seq, text, source) {
  await query('UPDATE balls SET commentary = $3, commentary_source = $4 WHERE match_id = $1 AND seq = $2',
    [matchId, seq, text, source]);
}

// ------------------------------------------------------------------ ball reads
export async function ballsAfter(matchId, since, limit = 20000) {
  const { rows } = await query(
    'SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC LIMIT $3', [matchId, since, limit]);
  return rows.map(rowToBall);
}
export async function ballsTail(matchId, n) {
  const { rows } = await query(
    'SELECT * FROM (SELECT * FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT $2) t ORDER BY seq ASC',
    [matchId, n]);
  return rows.map(rowToBall);
}
export async function lastBall(matchId) {
  const { rows } = await query('SELECT * FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT 1', [matchId]);
  return rows[0] ? rowToBall(rows[0]) : null;
}
export async function gameBalls(matchId, innings) {
  const [lo, hi] = gameInnings(gameOfInnings(innings));
  const { rows } = await query(
    'SELECT * FROM balls WHERE match_id = $1 AND innings BETWEEN $2 AND $3 ORDER BY seq ASC', [matchId, lo, hi]);
  return rows.map(rowToBall);
}

// ------------------------------------------------------------------ views
export async function matchView(m) {
  const state = m.sim_state || initialState(m.overs_limit);
  const last = await lastBall(m.id);
  const innings = state.innings;
  let firstInnings = null;
  if (innings % 2 === 0) {
    const { rows } = await query(
      'SELECT score FROM balls WHERE match_id = $1 AND innings = $2 ORDER BY seq DESC LIMIT 1', [m.id, innings - 1]);
    firstInnings = rows[0]?.score || null;
  }
  const lastOfCurrent = last && last.innings === innings ? last : null;
  const bat = TEAMS[battingKey(innings)];
  const bwl = TEAMS[bowlingKey(innings)];

  // the over fans may predict next: the first over of the current innings with no delivery yet
  let predictionOpen = null;
  if (!state.finished) {
    let over = state.over;
    const { rowCount } = await query(
      'SELECT 1 FROM balls WHERE match_id=$1 AND innings=$2 AND over_no=$3 LIMIT 1', [m.id, innings, over]);
    if (rowCount) over += 1;
    if (over < m.overs_limit) predictionOpen = { innings, over };
  }

  return {
    ...matchRowToApi(m),
    lastSeq: last?.seq || 0,
    innings,
    battingTeam: bat.name,
    bowlingTeam: bwl.name,
    score: lastOfCurrent?.score || {
      innings, team: bat.name, runs: 0, wickets: 0, legalBalls: 0, overs: '0.0', runRate: 0, target: state.target,
    },
    target: state.target,
    firstInnings,
    current: state.finished ? null : {
      striker: bat.players[state.striker],
      nonStriker: bat.players[state.nonStriker],
      bowler: bwl.players[6 + (state.over % 5)],
    },
    predictionOpen,
  };
}

export async function listMatches() {
  const { rows } = await query('SELECT * FROM matches ORDER BY (id = \'demo\') DESC, created_at DESC');
  return Promise.all(rows.map(matchView));
}

export async function statsForMatch(m) {
  const state = m.sim_state || initialState(m.overs_limit);
  const innings = state.finished ? state.innings : state.innings;
  const balls = await gameBalls(m.id, innings);
  return { stats: gameStats(balls, matchRowToApi(m)), balls, state };
}

// ------------------------------------------------------------------ predictions
export async function createPrediction(matchId, userId, { innings, over, bucket }) {
  return tx(async (c) => {
    // same lock as appendBall: a prediction can never slip in after the first ball of its over
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['balls:' + matchId]);
    const { rows: [m] } = await c.query('SELECT * FROM matches WHERE id = $1', [matchId]);
    if (!m) throw notFound('Match not found');
    const state = m.sim_state || initialState(m.overs_limit);
    if (state.finished) throw new HttpError(423, 'prediction_locked', 'This match is over');
    if (over >= m.overs_limit) throw new HttpError(400, 'bad_request', `over must be 0-${m.overs_limit - 1}`);
    // a one-off match has no innings after the second, so never accept a prediction that cannot be scored
    const lastInnings = m.loop ? state.innings + 1 : 2;
    if (innings < state.innings || innings > Math.min(state.innings + 1, lastInnings)) {
      throw new HttpError(423, 'prediction_locked', 'That innings is not open for predictions');
    }
    const started = await c.query(
      'SELECT 1 FROM balls WHERE match_id=$1 AND innings=$2 AND over_no=$3 LIMIT 1', [matchId, innings, over]);
    if (started.rowCount || (innings === state.innings && over < state.over)) {
      throw new HttpError(423, 'prediction_locked', 'This over has already started — predictions are locked');
    }
    try {
      const { rows: [p] } = await c.query(
        `INSERT INTO predictions (match_id, user_id, innings, over_no, bucket) VALUES ($1,$2,$3,$4,$5)
         RETURNING id, innings, over_no AS over, bucket, points, created_at AS "createdAt"`,
        [matchId, userId, innings, over, bucket]);
      return p;
    } catch (e) {
      if (e.code === '23505') throw conflict('You already predicted this over', 'duplicate_prediction');
      throw e;
    }
  });
}

export async function myPredictions(matchId, userId, limit = 50) {
  const { rows } = await query(
    `SELECT id, innings, over_no AS over, bucket, points, actual_runs AS "actualRuns", created_at AS "createdAt"
     FROM predictions WHERE match_id = $1 AND user_id = $2 ORDER BY innings DESC, over_no DESC LIMIT $3`,
    [matchId, userId, limit]);
  return rows;
}

export async function leaderboard(matchId, limit = 50) {
  const { rows } = await query(
    `SELECT u.id AS "userId", u.name, COALESCE(SUM(p.points),0)::int AS points,
            COUNT(*)::int AS predictions, (COUNT(*) FILTER (WHERE p.points = 10))::int AS correct
     FROM predictions p JOIN users u ON u.id = p.user_id
     WHERE p.match_id = $1 GROUP BY u.id, u.name
     ORDER BY points DESC, correct DESC, MIN(p.created_at) ASC LIMIT $2`, [matchId, limit]);
  let rank = 0;
  let prev = null;
  return rows.map((r, i) => {
    if (!prev || prev.points !== r.points || prev.correct !== r.correct) rank = i + 1;
    prev = r;
    return { rank, ...r };
  });
}

// ------------------------------------------------------------------ chat
export async function insertChat(matchId, user, text) {
  const { rows: [r] } = await query(
    'INSERT INTO chat_messages (match_id, user_id, text) VALUES ($1,$2,$3) RETURNING id, created_at', [matchId, user.id, text]);
  return { id: r.id, user: { id: user.id, name: user.name }, text, createdAt: r.created_at };
}
export async function chatHistory(matchId, { limit = 50, afterId = 0 } = {}) {
  const { rows } = await query(
    `SELECT * FROM (
       SELECT c.id, c.text, c.created_at AS "createdAt", u.id AS uid, u.name FROM chat_messages c
       JOIN users u ON u.id = c.user_id WHERE c.match_id = $1 AND c.id > $2 ORDER BY c.id DESC LIMIT $3
     ) t ORDER BY id ASC`, [matchId, afterId, limit]);
  return rows.map((r) => ({ id: r.id, text: r.text, createdAt: r.createdAt, user: { id: r.uid, name: r.name } }));
}

// ------------------------------------------------------------------ summaries
export async function saveSummary(matchId, innings, summary, source) {
  await query(
    `INSERT INTO innings_summaries (match_id, innings, summary, source) VALUES ($1,$2,$3,$4)
     ON CONFLICT (match_id, innings) DO NOTHING`, [matchId, innings, JSON.stringify(summary), source]);
}
export async function getSummary(matchId, innings) {
  const { rows } = await query(
    'SELECT summary, source FROM innings_summaries WHERE match_id=$1 AND innings=$2', [matchId, innings]);
  return rows[0] ? { innings, ...rows[0].summary, source: rows[0].source } : null;
}
export async function listSummaries(matchId, limit = 4) {
  const { rows } = await query(
    `SELECT innings, summary, source FROM innings_summaries WHERE match_id=$1 ORDER BY innings DESC LIMIT $2`,
    [matchId, limit]);
  return rows.map((r) => ({ innings: r.innings, ...r.summary, source: r.source }));
}

export { BUCKETS };

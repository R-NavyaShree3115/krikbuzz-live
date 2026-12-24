import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bowl, initialState, mulberry32, TEAMS } from '../src/engine.js';
import { BUCKETS, bucketOf, scorePrediction } from '../src/predictionLogic.js';
import { inningsStats } from '../src/stats.js';

function playInnings(seed, overs = 5) {
  const rng = mulberry32(seed);
  let state = initialState(overs);
  const balls = [];
  for (;;) {
    const step = bowl(state, rng, { loop: false });
    balls.push(step.ball);
    if (step.events.inningsEnd) return { balls, final: step.ball.score };
    state = step.state;
  }
}

test('overs count legal balls only; innings ends at limit, 10 wickets or target', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const { balls, final } = playInnings(seed);
    const legal = balls.filter((b) => b.legal).length;
    assert.ok(legal <= 30);
    assert.ok(final.wickets === 10 || legal === 30);
    assert.equal(final.legalBalls, legal);
    assert.equal(final.runs, balls.reduce((s, b) => s + b.totalRuns, 0));
    assert.equal(final.overs, `${Math.floor(legal / 6)}.${legal % 6}`);
    for (const b of balls) {
      assert.ok(b.legal || ['wide', 'noball'].includes(b.extraType));
      assert.equal(b.totalRuns, b.runs + b.extras);
    }
  }
});

test('same seed gives the same innings (deterministic)', () => {
  assert.deepEqual(playInnings(42).balls, playInnings(42).balls);
});

test('chase stops as soon as the target is reached and produces a result', () => {
  const rng = mulberry32(7);
  let state = { ...initialState(5, 2, 5) };
  for (let i = 0; i < 200; i++) {
    const s = bowl(state, rng, { loop: false });
    if (s.events.inningsEnd) {
      assert.ok(s.events.result);
      assert.ok(s.events.matchEnd);
      return;
    }
    state = s.state;
  }
  assert.fail('chase never ended');
});

test('looping match rolls into a fresh innings; target set for the chase', () => {
  let state = initialState(1);
  const rng = mulberry32(3);
  for (;;) {
    const s = bowl(state, rng, { loop: true });
    state = s.state;
    if (s.events.inningsEnd) { assert.equal(state.innings, 2); assert.equal(state.target, s.ball.score.runs + 1); break; }
  }
});

test('bucket + prediction scoring: 10 exact, 3 adjacent, 0 otherwise', () => {
  assert.deepEqual([0, 5, 6, 10, 11, 30].map(bucketOf), ['0-5', '0-5', '6-10', '6-10', '11+', '11+']);
  assert.equal(scorePrediction('0-5', 3), 10);
  assert.equal(scorePrediction('6-10', 3), 3);
  assert.equal(scorePrediction('11+', 3), 0);
  assert.equal(scorePrediction('6-10', 14), 3);
  assert.equal(scorePrediction('0-5', 14), 0);
  assert.deepEqual(BUCKETS, ['0-5', '6-10', '11+']);
});

test('stats: batter/bowler figures reconcile with the totals', () => {
  const { balls } = playInnings(11);
  const full = balls.map((b, i) => ({ ...b, seq: i + 1 }));
  const s = inningsStats(full);
  const batRuns = s.batters.reduce((a, b) => a + b.runs, 0);
  assert.equal(batRuns + s.extras, s.runs);
  assert.equal(s.bowlers.reduce((a, b) => a + b.balls, 0), s.legalBalls);
  assert.ok(s.batters.every((b) => TEAMS.A.players.includes(b.name)));
});

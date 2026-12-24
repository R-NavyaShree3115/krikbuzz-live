import { test } from 'node:test';
import assert from 'node:assert/strict';

test('simulator interval range defaults to realistic gaps and validates overrides', async () => {
  const previousMin = process.env.BALL_INTERVAL_MIN_MS;
  const previousMax = process.env.BALL_INTERVAL_MAX_MS;
  try {
    for (const [min, max, expectedMin, expectedMax] of [
      ['40000', '60000', 40000, 60000],
      ['3000', '3000', 3000, 3000],
    ]) {
      process.env.BALL_INTERVAL_MIN_MS = min;
      process.env.BALL_INTERVAL_MAX_MS = max;
      const url = new URL('../src/config.js', import.meta.url);
      url.searchParams.set('interval-test', `${min}-${max}`);
      const { config } = await import(url.href);
      assert.equal(config.ballIntervalMinMs, expectedMin);
      assert.equal(config.ballIntervalMaxMs, expectedMax);
    }

    process.env.BALL_INTERVAL_MIN_MS = '60000';
    process.env.BALL_INTERVAL_MAX_MS = '40000';
    await assert.rejects(import(new URL('../src/config.js?interval-test=invalid-range', import.meta.url).href),
      /BALL_INTERVAL_MAX_MS must be greater than or equal to BALL_INTERVAL_MIN_MS/);
  } finally {
    if (previousMin === undefined) delete process.env.BALL_INTERVAL_MIN_MS;
    else process.env.BALL_INTERVAL_MIN_MS = previousMin;
    if (previousMax === undefined) delete process.env.BALL_INTERVAL_MAX_MS;
    else process.env.BALL_INTERVAL_MAX_MS = previousMax;
  }
});

test('simulator picks a random delivery interval within the inclusive configured range', async () => {
  const { Simulator } = await import('../src/simulator.js');
  const simulator = new Simulator({ live: {}, intervalMinMs: 40_000, intervalMaxMs: 60_000, random: () => 0 });
  assert.equal(simulator.nextIntervalMs(), 40_000);
  simulator.random = () => 0.999999;
  assert.equal(simulator.nextIntervalMs(), 60_000);
});

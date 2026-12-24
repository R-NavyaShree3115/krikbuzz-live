import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ruleCheck, normalize } from '../src/moderation.js';
import { MemoryLimiter } from '../src/limiter.js';
import { numbersGrounded } from '../src/llm.js';
import { templateCommentary, validCommentary } from '../src/commentary.js';
import { answerQuestion } from '../src/ask.js';
import { gameStats } from '../src/stats.js';

test('moderation blocks abuse, evasions and threats; allows banter', () => {
  for (const t of ['you are an idiot', 'fuuuuck this', 'f.u.c.k', 'sh1t umpire', 'kys', 'I will kill you', 'bhenchod', 'ur such a loser']) {
    assert.equal(ruleCheck(t).blocked, true, t);
  }
  for (const t of ['What a six!', 'bowler is class', 'Come on lions!!', 'that was a classic assist', 'Dismissed for a duck, brutal', 'Scunthorpe is a town']) {
    assert.equal(ruleCheck(t).blocked, false, t);
  }
  assert.equal(normalize('F U C K'), 'fuck');
});

test('sliding-window limiter: 5 per 10s', async () => {
  const l = new MemoryLimiter();
  const t = 1_000_000;
  for (let i = 0; i < 5; i++) assert.equal((await l.hit('k', 5, 10_000, t + i)).ok, true);
  const r = await l.hit('k', 5, 10_000, t + 5);
  assert.equal(r.ok, false);
  assert.ok(r.retryAfterMs > 9000 && r.retryAfterMs <= 10_000);
  assert.equal((await l.hit('k', 5, 10_000, t + 10_001)).ok, true); // window slid
  assert.equal((await l.hit('other', 5, 10_000, t)).ok, true);
  l.timer.unref();
});

test('numbersGrounded rejects invented stats', () => {
  const facts = '{"score":"56/2","overs":"3.4"}';
  assert.equal(numbersGrounded('They are 56/2 after 3.4 overs', facts), true);
  assert.equal(numbersGrounded('They are 57/2 after 3.4 overs', facts), false);
  assert.equal(numbersGrounded('Strike rate is 163.5', facts), false);
});

test('commentary comes only from ball data', () => {
  const ball = { seq: 4, matchId: 'x', over: 0, ball: 4, overLabel: '0.4', legal: true, batter: 'Aarav Menon', bowler: 'Zayan Mirza',
    runs: 6, extras: 0, extraType: null, totalRuns: 6, wicket: false, wicketKind: null,
    score: { team: 'Krik Lions', runs: 12, wickets: 1, overs: '0.4', legalBalls: 4, innings: 1 } };
  const line = templateCommentary(ball);
  assert.match(line, /Menon|Mirza/);
  assert.equal(validCommentary(line, ball), true);
  assert.equal(validCommentary('Menon smashes his 50th six of the season', ball), false);
});

test('ask: answers from match data and refuses everything else', async () => {
  const balls = [
    { innings: 1, over: 0, ball: 1, legal: true, batter: 'Aarav Menon', bowler: 'Zayan Mirza', runs: 4, extras: 0, extraType: null, totalRuns: 4, wicket: false, wicketKind: null, dismissed: null, seq: 1, overLabel: '0.1' },
    { innings: 1, over: 0, ball: 2, legal: true, batter: 'Aarav Menon', bowler: 'Zayan Mirza', runs: 6, extras: 0, extraType: null, totalRuns: 6, wicket: false, wicketKind: null, dismissed: null, seq: 2, overLabel: '0.2' },
  ];
  const match = { id: 'm', title: 't', status: 'live', result: null };
  const view = { oversLimit: 5, target: null, current: null };
  const ctx = { stats: gameStats(balls, match), match, view, recent: balls };
  const ask = (q) => answerQuestion(q, ctx);

  assert.match((await ask('who is the top scorer?')).answer, /Aarav Menon .* with 10 off 2 balls/);
  assert.match((await ask('how many runs has Menon scored?')).answer, /scored 10 off 2/);
  assert.match((await ask('how many runs in this over?')).answer, /10 runs/);
  assert.match((await ask('who has hit the most sixes?')).answer, /Aarav Menon with 1/);
  assert.match((await ask("what's the Tigers score?")).answer, /have not batted yet/);
  for (const q of ["what is Rohit Sharma's strike rate in IPL", 'how many runs did Kohli score?', 'What is a no-ball?',
    'who will win?', 'what was the score in 2011?', 'is Menon on 99?']) {
    assert.equal((await ask(q)).source, 'refusal', q);
  }
});

test('ask: chase figures use the innings in progress, including before its first ball', async () => {
  const balls = [{ innings: 1, over: 0, ball: 1, legal: true, batter: 'Aarav Menon', bowler: 'Zayan Mirza', runs: 4, extras: 0, extraType: null, totalRuns: 4, wicket: false, seq: 1 }];
  const match = { id: 'm', status: 'live', result: null };
  const view = { oversLimit: 5, target: 5, score: { team: 'Krik Tigers', runs: 0, legalBalls: 0 } };
  const r = await answerQuestion('how many runs are needed?', { stats: gameStats(balls, match), match, view, recent: balls });
  assert.equal(r.answer, 'Krik Tigers need 5 more runs from 30 balls (target 5).');
});

test('moderation: trailing punctuation does not hide abuse; criticising play is allowed', () => {
  for (const t of ['you are an idiot!', 'kys!', 'he is a clown!!']) assert.equal(ruleCheck(t).blocked, true, t);
  for (const t of ['that shot is garbage', 'this bowling is pathetic', 'what a shot!']) assert.equal(ruleCheck(t).blocked, false, t);
});

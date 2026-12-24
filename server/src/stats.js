// Pure scorecard maths over ball records. Everything the UI, Ask-the-match and summaries
// know about a match is derived here, from stored deliveries only.
import { oversLabel, runRate, TEAMS, battingKey } from './engine.js';

export function inningsStats(balls) {
  const bat = new Map();
  const bowl = new Map();
  const fow = [];
  let runs = 0, wickets = 0, legalBalls = 0, extras = 0, fours = 0, sixes = 0;

  for (const b of balls) {
    runs += b.totalRuns;
    extras += b.extras;
    if (b.legal) legalBalls += 1;

    let bt = bat.get(b.batter);
    if (!bt) bat.set(b.batter, (bt = { name: b.batter, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, dismissal: null }));
    bt.runs += b.runs;
    if (b.extraType !== 'wide') bt.balls += 1;
    if (b.runs === 4) { bt.fours += 1; fours += 1; }
    if (b.runs === 6) { bt.sixes += 1; sixes += 1; }

    let bw = bowl.get(b.bowler);
    if (!bw) bowl.set(b.bowler, (bw = { name: b.bowler, balls: 0, runs: 0, wickets: 0 }));
    if (b.legal) bw.balls += 1;
    bw.runs += b.runs + (b.extraType === 'wide' || b.extraType === 'noball' ? b.extras : 0);

    if (b.wicket) {
      wickets += 1;
      const who = b.dismissed || b.batter;
      const dt = bat.get(who);
      if (dt) { dt.out = true; dt.dismissal = b.wicketKind; }
      if (b.wicketKind !== 'run out') bw.wickets += 1;
      fow.push({ wicket: wickets, runs, batter: who, kind: b.wicketKind, over: `${b.over}.${b.ball}` });
    }
  }

  return {
    runs, wickets, legalBalls, extras, fours, sixes,
    overs: oversLabel(legalBalls), runRate: runRate(runs, legalBalls),
    batters: [...bat.values()],
    bowlers: [...bowl.values()].map((x) => ({ ...x, overs: oversLabel(x.balls) })),
    fallOfWickets: fow,
  };
}

/** balls: every ball of the current game (two innings), ascending. */
export function gameStats(balls, match) {
  const byInnings = new Map();
  for (const b of balls) {
    if (!byInnings.has(b.innings)) byInnings.set(b.innings, []);
    byInnings.get(b.innings).push(b);
  }
  const innings = [...byInnings.entries()].sort((a, b) => a[0] - b[0]).map(([n, list]) => ({
    innings: n,
    team: TEAMS[battingKey(n)].name,
    ...inningsStats(list),
  }));
  return { match: { id: match.id, status: match.status, result: match.result }, innings };
}

export const gameOfInnings = (innings) => Math.ceil(innings / 2);
export const gameInnings = (game) => [game * 2 - 1, game * 2];

const topBy = (arr, key, tieKey) =>
  arr.slice().sort((a, b) => b[key] - a[key] || (tieKey ? a[tieKey] - b[tieKey] : 0));

export function topScorers(stats) {
  const all = [];
  for (const inn of stats.innings) for (const b of inn.batters) all.push({ ...b, team: inn.team, innings: inn.innings });
  return topBy(all, 'runs', 'balls');
}
export function topBowlers(stats) {
  const all = [];
  for (const inn of stats.innings) {
    const bowlingTeam = inn.team === TEAMS.A.name ? TEAMS.B.name : TEAMS.A.name;
    for (const b of inn.bowlers) all.push({ ...b, team: bowlingTeam, innings: inn.innings });
  }
  return all.sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);
}

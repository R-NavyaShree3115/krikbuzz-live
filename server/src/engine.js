// Pure cricket engine: no I/O, deterministic given an rng. Drives the ball simulator.
export const TEAMS = {
  A: {
    name: 'Krik Lions',
    players: ['Aarav Menon', 'Rohan Iyer', 'Kabir Sethi', 'Vihaan Rao', 'Ishaan Gill', 'Dev Malhotra',
      'Arjun Nair', 'Sahil Bedi', 'Yash Thakur', 'Neil Chopra', 'Om Pillai'],
  },
  B: {
    name: 'Krik Tigers',
    players: ['Rudra Shah', 'Tanay Bose', 'Kian Desai', 'Aditya Roy', 'Veer Khanna', 'Parth Joshi',
      'Zayan Mirza', 'Mihir Kulkarni', 'Samar Sood', 'Reyansh Das', 'Hrithik Naidu'],
  },
};
export const ALL_PLAYERS = [...TEAMS.A.players, ...TEAMS.B.players];

/** Odd innings: team A bats, even innings: team B bats. */
export const battingKey = (innings) => (innings % 2 === 1 ? 'A' : 'B');
export const bowlingKey = (innings) => (innings % 2 === 1 ? 'B' : 'A');

export function initialState(oversLimit, innings = 1, target = null) {
  return {
    innings, overs: oversLimit, over: 0, legalInOver: 0, legalBalls: 0,
    runs: 0, wickets: 0, striker: 0, nonStriker: 1, nextBatter: 2, target, finished: false,
  };
}

const OUTCOMES = [
  ['dot', 30], ['1', 28], ['2', 8], ['3', 1], ['4', 11], ['6', 7],
  ['W', 5], ['wd', 4], ['nb', 2], ['bye', 2],
];
const WICKETS = [['bowled', 30], ['caught', 45], ['lbw', 15], ['run out', 10]];

function pick(table, rng) {
  const total = table.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [v, w] of table) {
    if ((r -= w) < 0) return v;
  }
  return table[table.length - 1][0];
}

export const oversLabel = (legalBalls) => `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
export const runRate = (runs, legalBalls) => (legalBalls ? Math.round((runs * 600) / legalBalls) / 100 : 0);

export function snapshot(s) {
  return {
    innings: s.innings,
    team: TEAMS[battingKey(s.innings)].name,
    runs: s.runs,
    wickets: s.wickets,
    legalBalls: s.legalBalls,
    overs: oversLabel(s.legalBalls),
    runRate: runRate(s.runs, s.legalBalls),
    target: s.target,
  };
}

export function resultText(firstRuns, chase) {
  const first = TEAMS.A.name;
  const second = TEAMS.B.name;
  const target = firstRuns + 1;
  if (chase.runs >= target) return `${second} won by ${10 - chase.wickets} wickets`;
  if (chase.runs === firstRuns) return 'Match tied';
  return `${first} won by ${firstRuns - chase.runs} runs`;
}

/**
 * Bowl one delivery.
 * Returns { ball, state, events } where `state` is what must be bowled next.
 * When the innings ends `state` is already the next innings (or finished=true).
 */
export function bowl(state, rng = Math.random, { loop = false } = {}) {
  if (state.finished) throw new Error('match finished');
  const s = { ...state };
  const bat = TEAMS[battingKey(s.innings)];
  const bwl = TEAMS[bowlingKey(s.innings)];
  const batter = bat.players[s.striker];
  const bowler = bwl.players[6 + (s.over % 5)];
  const kind = pick(OUTCOMES, rng);

  let runsBat = 0;
  let extras = 0;
  let extraType = null;
  let legal = true;
  let wicket = false;
  let wicketKind = null;

  switch (kind) {
    case 'dot': break;
    case '1': case '2': case '3': case '4': case '6': runsBat = Number(kind); break;
    case 'W': wicket = true; wicketKind = pick(WICKETS, rng); break;
    case 'wd':
      legal = false; extraType = 'wide';
      extras = 1 + (rng() < 0.15 ? 1 + Math.floor(rng() * 4) : 0);
      break;
    case 'nb':
      legal = false; extraType = 'noball'; extras = 1;
      runsBat = pick([[0, 40], [1, 25], [2, 10], [4, 15], [6, 10]], rng);
      break;
    case 'bye':
      extraType = 'bye'; extras = rng() < 0.7 ? 1 : 2;
      break;
    default: break;
  }

  const total = runsBat + extras;
  s.runs += total;
  if (legal) { s.legalBalls += 1; s.legalInOver += 1; }

  // strike changes on odd runs actually run (not on wides)
  const ran = runsBat + (extraType === 'bye' ? extras : 0);
  if (ran % 2 === 1) [s.striker, s.nonStriker] = [s.nonStriker, s.striker];

  if (wicket) {
    s.wickets += 1;
    if (s.wickets < 10) s.striker = s.nextBatter++;
  }

  const ballInOver = s.legalInOver;
  const ballOver = s.over;
  const overRolled = legal && s.legalInOver === 6;
  const inningsEnd = s.wickets >= 10 || s.legalBalls >= s.overs * 6 || (s.target != null && s.runs >= s.target);

  const ball = {
    innings: s.innings, over: ballOver, ball: ballInOver, legal,
    batter, bowler, runs: runsBat, extras, extraType, totalRuns: total,
    wicket, wicketKind, dismissed: wicket ? batter : null,
    score: snapshot(s),
  };

  const events = {
    overDone: overRolled || inningsEnd,
    completedOver: overRolled || inningsEnd ? ballOver : null,
    inningsEnd, matchEnd: false, result: null, endedInnings: inningsEnd ? s.innings : null,
  };

  if (overRolled) {
    s.over += 1; s.legalInOver = 0;
    [s.striker, s.nonStriker] = [s.nonStriker, s.striker];
  }

  let next = s;
  if (inningsEnd) {
    if (s.innings % 2 === 0) {
      // chase finished: we need the first innings total for the result
      const firstRuns = s.target - 1;
      events.result = resultText(firstRuns, s);
      if (loop) next = initialState(s.overs, s.innings + 1, null);
      else { next = { ...s, finished: true }; events.matchEnd = true; }
    } else {
      next = initialState(s.overs, s.innings + 1, s.runs + 1);
    }
  }
  return { ball, state: next, events };
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

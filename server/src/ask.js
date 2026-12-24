// "Ask the match" answers only from stored deliveries. Every sentence a fan sees is written by this file.
// An LLM, when configured, is used only to map an unusual phrasing onto one of the intents below:
// none of its text or numbers is ever shown, so it cannot invent a stat.
import { ALL_PLAYERS, TEAMS } from './engine.js';
import { llmChat, llmEnabled, parseJson } from './llm.js';
import { topBowlers, topScorers } from './stats.js';

export const REFUSAL = "I don't have that information. I can only answer from this match's recorded data.";

const has = (q, re) => re.test(q);
const plural = (n, w) => `${n} ${n === 1 ? w : w.endsWith('x') ? w + 'es' : w + 's'}`;

function playerLine(name, stats) {
  const parts = [];
  for (const inn of stats.innings) {
    const b = inn.batters.find((x) => x.name === name);
    if (b) parts.push(`${name} has scored ${b.runs} off ${b.balls} balls (${plural(b.fours, 'four')}, ${plural(b.sixes, 'six')})${b.out ? `, out ${b.dismissal}` : ', not out'}`);
    const w = inn.bowlers.find((x) => x.name === name);
    if (w) parts.push(`${name} has bowled ${w.overs} overs, conceding ${w.runs} runs and taking ${plural(w.wickets, 'wicket')}`);
  }
  return parts.length ? parts.join('; ') + '.' : null;
}

function findPlayer(q) {
  const lower = q.toLowerCase();
  for (const full of ALL_PLAYERS) {
    const [first, ...rest] = full.toLowerCase().split(' ');
    const sur = rest.join(' ');
    if (lower.includes(full.toLowerCase()) || new RegExp(`\\b${sur}\\b`).test(lower)
      || (first.length >= 3 && new RegExp(`\\b${first}\\b`).test(lower))) return full;
  }
  return null;
}

// Words a question about this match can be made of. Anything else (another player, place, tournament,
// year) means the rules might answer a different question from the one asked, so they stay silent.
const VOCAB = new Set(`a about all am an and any are as at away back bat bats batted batter batters batting batsman
batsmen been best boundaries boundary bowl bowled bowler bowlers bowling bowls by can chase chasing could crease crr
current currently delivery did dismissal dismissed do does doing done down equation extras fall fallen far fell first
for four fours from game gave get given going got had happened has have he her highest him his hit hits how i in
innings is it its just last latest lead leading left lions live lost made make many match me more most much need
needed needs no noball noballs now number of off on out over overs please previous rate recent required requirement
result rr run runner runs s score scored scorer scorers scoreboard scoring scores second sixes six so status strike
striker striking summary take taken taker takes target team tell that the their them there these they this tigers
times to top total up was we were what whats wicket wickets wide wides who whos whose win winner winning with won
yet you krik right faced balls ball end other our us`.split(/\s+/));

const NAME_PARTS = new Set(ALL_PLAYERS.flatMap((n) => n.toLowerCase().split(' ')));
const words = (q) => q.toLowerCase().replace(/['’]s\b/g, '').match(/[\p{L}\p{N}]+/gu) || [];
const inScope = (q) => words(q).every((w) => VOCAB.has(w) || NAME_PARTS.has(w))
  && !/\b(what(?:'s| is| are)? an? (?!score|result|target)|will|next)\b/i.test(q);
const teamIn = (q) => (/\blions\b/i.test(q) ? TEAMS.A.name : /\btigers\b/i.test(q) ? TEAMS.B.name : null);

export function answerFromRules(question, ctx) {
  if (!inScope(question)) return null;
  const q = question.toLowerCase();
  const { stats, match, view, recent } = ctx;
  const inns = stats.innings;
  if (!inns.length) return 'No balls have been bowled in this match yet.';

  const player = findPlayer(question);
  if (player) return playerLine(player, stats) || `${player} has not batted or bowled yet in the current game.`;

  const team = teamIn(q);
  let cur = inns[inns.length - 1];
  if (/first innings/.test(q)) cur = inns[0];
  else if (/second innings/.test(q)) {
    if (inns.length < 2) return 'The second innings has not started yet.';
    cur = inns[1];
  } else if (team) cur = inns.find((i) => i.team === team);

  if (has(q, /top.?scor|highest.?scor|highest score|most runs|best bat|leading (run|bat)|run.?scorer/)) {
    const list = topScorers(stats).filter((x) => !team || x.team === team);
    const top = list[0];
    if (!top || top.runs === 0) return 'Nobody has scored a run yet.';
    const tied = list.filter((x) => x.runs === top.runs && x.balls === top.balls);
    return `Top scorer: ${tied.map((t) => `${t.name} (${t.team})`).join(' and ')} with ${top.runs} off ${top.balls} balls `
      + `(${plural(top.fours, 'four')}, ${plural(top.sixes, 'six')}).`;
  }
  if (has(q, /most wickets|top.?wicket|wicket.?taker|best bowl|leading (wicket|bowl)/)) {
    const top = topBowlers(stats).filter((x) => !team || x.team === team)[0];
    if (!top || top.balls === 0) return 'No bowling figures yet.';
    return `Best bowler: ${top.name} (${top.team}) with ${plural(top.wickets, 'wicket')} for ${top.runs} runs in ${top.overs} overs.`;
  }
  const boundary = /who.*\b(six|sixes|fours?)\b/.exec(q);
  if (boundary) {
    const key = boundary[1].startsWith('six') ? 'sixes' : 'fours';
    const list = topScorers(stats).filter((x) => !team || x.team === team);
    const max = Math.max(0, ...list.map((x) => x[key]));
    if (!max) return `Nobody has hit any ${key} yet.`;
    return `Most ${key}: ${list.filter((x) => x[key] === max).map((x) => x.name).join(' and ')} with ${max}.`;
  }
  if (has(q, /who (won|is winning)|result|winner/)) {
    if (match.status === 'completed') return `Result: ${match.result}.`;
    return `The match is still in progress, so there is no result yet.${match.result ? ` Last game: ${match.result}.` : ''}`;
  }
  if (has(q, /\b(need|needs|needed|require|required|requirement|target|to win|chase|chasing|equation)\b/)) {
    if (match.status === 'completed') return `The match is over. Result: ${match.result}.`;
    const now = view.score || cur;
    const target = view.target;
    if (!target) return `${now.team} are batting first, so there is no target yet.`;
    const left = target - now.runs;
    const ballsLeft = view.oversLimit * 6 - now.legalBalls;
    if (left <= 0) return `${now.team} have reached the target of ${target}.`;
    if (has(q, /rate/)) return `${now.team} need ${(left * 6 / ballsLeft).toFixed(2)} runs an over: ${left} from ${ballsLeft} balls.`;
    return `${now.team} need ${left} more runs from ${ballsLeft} balls (target ${target}).`;
  }
  if (has(q, /\b(last|this|current|previous) over\b/)) {
    const lastBall = recent[recent.length - 1];
    if (!lastBall) return 'No ball has been bowled yet.';
    let { innings, over } = lastBall;
    if (has(q, /(last|previous) over/)) over -= 1;
    const balls = recent.filter((b) => b.innings === innings && b.over === over);
    if (!balls.length) return 'No over has been completed yet in this innings.';
    return `Over ${over + 1}: ${balls.reduce((s, b) => s + b.totalRuns, 0)} runs (${balls.map(describeBall).join(', ')}).`;
  }
  if (has(q, /last ball|previous ball|latest ball|what just happened|last delivery/)) {
    const b = recent[recent.length - 1];
    if (!b) return 'No ball has been bowled yet.';
    return `Ball ${b.overLabel}: ${b.bowler} to ${b.batter}, ${describeBall(b)}.`;
  }
  if (has(q, /who(?:'s| is| are)? (batting|on strike|at the crease)|striker|batters? now/)) {
    return view.current ? `${view.current.striker} is on strike, with ${view.current.nonStriker} at the other end.` : 'The match is over.';
  }
  if (has(q, /who(?:'s| is)? bowling|current bowler|bowling now/)) return view.current ? `${view.current.bowler} is bowling.` : 'The match is over.';

  // everything below describes one innings
  if (!cur) return `${team} have not batted yet in this game.`;
  if (has(q, /run.?rate|\brr\b|\bcrr\b/)) return `${cur.team}'s run rate is ${cur.runRate.toFixed(2)} after ${cur.overs} overs.`;
  if (has(q, /sixes|six|fours?|boundar/)) {
    if (has(q, /six/)) return `${cur.team} have hit ${plural(cur.sixes, 'six')} in their innings.`;
    if (has(q, /four/)) return `${cur.team} have hit ${plural(cur.fours, 'four')} in their innings.`;
    return `${cur.team} have hit ${plural(cur.fours, 'four')} and ${plural(cur.sixes, 'six')} in their innings.`;
  }
  if (has(q, /extras|wides|no.?balls/)) return `${cur.team} have received ${plural(cur.extras, 'extra')} in their innings.`;
  if (has(q, /fall of wicket|last wicket|who (got|was) (out|dismissed)|dismissed/)) {
    const f = cur.fallOfWickets[cur.fallOfWickets.length - 1];
    return f ? `Last wicket: ${f.batter} (${f.kind}) at ${f.runs} in over ${f.over}. ${cur.team} are ${cur.runs}/${cur.wickets}.`
      : 'No wicket has fallen yet in this innings.';
  }
  if (has(q, /wickets?/)) return `${cur.team} have lost ${plural(cur.wickets, 'wicket')}.`;
  if (has(q, /overs/)) return `${cur.overs} overs bowled in this innings (limit ${view.oversLimit}).`;
  if (has(q, /score|runs|how are .* doing|status|summary/)) {
    const first = inns.length > 1 && cur !== inns[0] ? ` ${inns[0].team} made ${inns[0].runs}/${inns[0].wickets}.` : '';
    return `${cur.team} are ${cur.runs}/${cur.wickets} after ${cur.overs} overs (run rate ${cur.runRate.toFixed(2)}).${first}`;
  }
  return null;
}

export function describeBall(b) {
  if (b.wicket) return `WICKET, ${b.wicketKind}`;
  if (b.extraType === 'wide') return `wide (${b.extras} extra)`;
  if (b.extraType === 'noball') return `no-ball, ${b.runs} off the bat`;
  if (b.extraType === 'bye') return `${b.extras} bye${b.extras > 1 ? 's' : ''}`;
  if (b.runs === 0) return 'no run';
  return b.runs === 4 ? 'FOUR' : b.runs === 6 ? 'SIX' : `${b.runs} run${b.runs > 1 ? 's' : ''}`;
}

const INTENTS = {
  score: 'score', top_scorer: 'top scorer', top_bowler: 'most wickets', result: 'result', target: 'target',
  required_rate: 'required run rate', run_rate: 'run rate', sixes: 'sixes', fours: 'fours', extras: 'extras',
  last_wicket: 'last wicket', wickets: 'wickets', overs: 'overs', last_ball: 'last ball', last_over: 'last over',
  striker: 'who is batting', bowler: 'who is bowling', player: '',
};

/** Ask the LLM which intent a question means. Returns a canonical question, never an answer. */
async function classify(question) {
  if (!llmEnabled('ask')) return null;
  try {
    const out = await llmChat({
      purpose: 'ask',
      system: `Classify a fan's question about the cricket match in progress. Intents: ${Object.keys(INTENTS).join(', ')}, unsupported. `
        + `Use "unsupported" for predictions, rules, history, other matches, or anyone not in this list: ${ALL_PLAYERS.join(', ')}. `
        + 'Reply ONLY with JSON: {"intent": string, "player": string|null, "team": "Lions"|"Tigers"|null}.',
      user: question, timeoutMs: 5000, maxTokens: 80, json: true,
    });
    const j = parseJson(out);
    if (!j || !Object.hasOwn(INTENTS, j.intent)) return null;
    if (j.intent === 'player') return ALL_PLAYERS.includes(j.player) ? j.player : null;
    return `${['Lions', 'Tigers'].includes(j.team) ? `${j.team} ` : ''}${INTENTS[j.intent]}`;
  } catch (e) {
    console.error('[ask] AI provider request failed:', e.message);
    return null;
  }
}

export async function answerQuestion(question, ctx) {
  let answer = answerFromRules(question, ctx);
  if (!answer) {
    const canonical = await classify(question);
    if (canonical) answer = answerFromRules(canonical, ctx);
  }
  return answer ? { answer, source: 'data' } : { answer: REFUSAL, source: 'refusal' };
}

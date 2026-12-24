// G2: innings summary with exactly 3 highlights. Built deterministically from stats; the LLM may only reword.
import { llmChat, llmEnabled, numbersGrounded, parseJson } from './llm.js';
import { inningsStats } from './stats.js';
import { TEAMS, battingKey } from './engine.js';

const n = (c, one, many = one + 's') => `${c} ${c === 1 ? one : many}`;

export function buildHighlights(balls, innings) {
  const s = inningsStats(balls);
  const team = TEAMS[battingKey(innings)].name;
  const bowlTeam = battingKey(innings) === 'A' ? TEAMS.B.name : TEAMS.A.name;
  const bestBat = s.batters.slice().sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const bestBowl = s.bowlers.slice().sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];

  // best over by runs
  const perOver = new Map();
  for (const b of balls) perOver.set(b.over, (perOver.get(b.over) || 0) + b.totalRuns);
  const [bigOver, bigRuns] = [...perOver.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0] || [0, 0];

  return {
    headline: `${team} finished on ${s.runs}/${s.wickets} in ${s.overs} overs (run rate ${s.runRate.toFixed(2)}).`,
    highlights: [
      `${bestBat.name} top-scored with ${bestBat.runs} off ${bestBat.balls} balls (${n(bestBat.fours, 'four')}, ${n(bestBat.sixes, 'six', 'sixes')}).`,
      bestBowl.wickets > 0
        ? `${bestBowl.name} (${bowlTeam}) was the pick of the bowlers: ${bestBowl.wickets} for ${bestBowl.runs} in ${bestBowl.overs} overs.`
        : `${bowlTeam} bowlers took no wickets; ${bestBowl.name} was the most economical with ${bestBowl.runs} runs in ${bestBowl.overs} overs.`,
      `Over ${bigOver + 1} was the most expensive, yielding ${bigRuns} runs; the innings had ${n(s.fours, 'four')} and ${n(s.sixes, 'six', 'sixes')} in total.`,
    ],
  };
}

export async function makeSummary(balls, innings) {
  const base = buildHighlights(balls, innings);
  if (llmEnabled('summary')) {
    try {
      const facts = JSON.stringify(base);
      const out = await llmChat({
        system: 'Rewrite this cricket innings summary to be punchier. Keep the same facts and EXACTLY 3 highlights. '
          + 'Do not add or change any number or name. Reply ONLY with JSON: {"headline": string, "highlights": [string,string,string]}.',
        purpose: 'summary', user: facts, timeoutMs: 6000, maxTokens: 300, json: true,
      });
      const j = parseJson(out);
      if (j && Array.isArray(j.highlights) && j.highlights.length === 3 && typeof j.headline === 'string'
        && numbersGrounded(`${j.headline} ${j.highlights.join(' ')}`, facts)) {
        return { summary: { headline: j.headline, highlights: j.highlights }, source: 'ai' };
      }
    } catch { /* deterministic version below */ }
  }
  return { summary: base, source: 'rules' };
}

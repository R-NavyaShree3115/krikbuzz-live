// One line of commentary per ball. Generated from the ball record only; never on the critical path.
import { llmChat, llmEnabled, numbersGrounded } from './llm.js';
import { setCommentary } from './matchService.js';

const last = (n) => n.split(' ').pop();

export function templateCommentary(b) {
  const bat = b.batter;
  const bwl = b.bowler;
  const v = b.seq % 3;
  const pick = (a) => a[v];
  if (b.wicket) {
    const how = { bowled: `bowled by ${last(bwl)}`, caught: `caught off ${last(bwl)}`, lbw: `trapped lbw by ${last(bwl)}`, 'run out': 'run out' }[b.wicketKind] || 'out';
    return pick([`OUT! ${bat} is ${how}. ${b.score.runs}/${b.score.wickets}.`,
      `Gone! ${bat} ${how}, and ${b.score.team} are ${b.score.runs}/${b.score.wickets}.`,
      `Wicket! ${bat} departs, ${how}. ${b.score.runs}/${b.score.wickets} after ${b.score.overs}.`]);
  }
  if (b.extraType === 'wide') return `Wide from ${last(bwl)}, ${b.extras} extra${b.extras > 1 ? 's' : ''} to the total.`;
  if (b.extraType === 'noball') {
    return `No-ball from ${last(bwl)}${b.runs ? `, and ${bat} takes ${b.runs}` : ''}.`;
  }
  if (b.extraType === 'bye') return `Beaten! The keeper misses it and they scamper ${b.extras} bye${b.extras > 1 ? 's' : ''}.`;
  switch (b.runs) {
    case 6: return pick([`SIX! ${bat} launches ${last(bwl)} into the stands!`, `Huge! ${bat} clears the rope off ${last(bwl)}.`, `Maximum! ${bat} sends it sailing.`]);
    case 4: return pick([`FOUR! ${bat} finds the gap off ${last(bwl)}.`, `Cracked away by ${bat} for four.`, `Timed beautifully by ${bat}, four runs.`]);
    case 3: return `${bat} pushes hard and gets three.`;
    case 2: return `${bat} places it into the gap and comes back for two.`;
    case 1: return pick([`${bat} nudges a single.`, `Worked away for one by ${bat}.`, `Quick single taken by ${bat}.`]);
    default: return pick([`Dot ball. ${last(bwl)} beats ${bat}.`, `${bat} defends solidly. No run.`, `Good length from ${last(bwl)}, ${bat} lets it go.`]);
  }
}

export function validCommentary(text, ball) {
  if (!text || text.length > 180 || text.includes('\n')) return false;
  // numbers must come from what the model was shown, not from internal fields such as seq or timestamps
  return numbersGrounded(text, JSON.stringify(commentaryFacts(ball)));
}

function commentaryFacts(ball) {
  return {
    over: ball.overLabel, batter: ball.batter, bowler: ball.bowler, batRuns: ball.runs, extras: ball.extras,
    extraType: ball.extraType, totalRuns: ball.totalRuns, wicket: ball.wicket, wicketKind: ball.wicketKind,
    score: `${ball.score.runs}/${ball.score.wickets} after ${ball.score.overs} overs`, team: ball.score.team,
  };
}

async function generate(ball) {
  if (llmEnabled('commentary')) {
    try {
      const record = commentaryFacts(ball);
      const text = await llmChat({
        system: 'You are a lively cricket commentator. Write ONE line (max 140 characters) about this single delivery, '
          + 'using ONLY the facts in the JSON. Do not mention any player, number or event that is not in the JSON. '
          + 'No hashtags, no quotes.',
        purpose: 'commentary', user: JSON.stringify(record), timeoutMs: 3000, maxTokens: 60,
      });
      const line = text.replace(/^["']|["']$/g, '').trim();
      if (validCommentary(line, ball)) return { text: line, source: 'ai' };
    } catch { /* fall through */ }
  }
  return { text: templateCommentary(ball), source: 'template' };
}

/** Bounded queue: if the LLM is slow we skip straight to templates instead of building a backlog. */
let inflight = 0;
const MAX_INFLIGHT = 4;

export function scheduleCommentary(ball, publish) {
  const run = async () => {
    let out;
    if (inflight >= MAX_INFLIGHT) out = { text: templateCommentary(ball), source: 'template' };
    else {
      inflight += 1;
      try { out = await generate(ball); } finally { inflight -= 1; }
    }
    try {
      await setCommentary(ball.matchId, ball.seq, out.text, out.source);
      publish({ type: 'commentary', matchId: ball.matchId, seq: ball.seq, text: out.text, source: out.source });
    } catch (e) { console.error('[commentary]', e.message); }
  };
  setImmediate(run); // after the ball has already been broadcast
}

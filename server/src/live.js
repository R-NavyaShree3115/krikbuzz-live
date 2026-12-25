// Glue: bowl a ball, then broadcast + trigger async side effects (commentary, summaries, pushes).
import { appendBall, gameBalls, getSummary, requireMatch, saveSummary, leaderboard } from './matchService.js';
import { scheduleCommentary } from './commentary.js';
import { makeSummary } from './summary.js';
import { notifyWicket } from './push.js';
import { addDemoOverChat, addDemoPredictions, seedDemoActivity } from './demoActivity.js';

export function createLive({ bus }) {
  async function afterCommit(res) {
    const { ball, events, matchId } = res;
    // 1. the ball itself goes out first, nothing else may delay it
    bus.publish(matchId, ball);

    // 2. everything below is off the critical path
    scheduleCommentary(ball, (p) => bus.publish(matchId, p));
    if (ball.wicket) notifyWicket(ball).catch((e) => console.error('[push]', e.message));

    if (events.overResult) {
      bus.publish(matchId, { type: 'over_result', matchId, ...events.overResult });
      addDemoPredictions(matchId).catch((e) => console.error('[demo predictions]', e.message));
      addDemoOverChat(matchId, { innings: ball.innings, over: events.overResult.over, runs: events.overResult.runs })
        .then((message) => {
          if (message) bus.publish(matchId, { type: 'chat', matchId, message });
        })
        .catch((e) => console.error('[demo chat]', e.message));
      if (events.overResult.scored) {
        leaderboard(matchId, 20)
          .then((rows) => bus.publish(matchId, { type: 'leaderboard', matchId, leaderboard: rows }))
          .catch((e) => console.error('[leaderboard]', e.message));
      }
    }
    if (events.inningsEnd) {
      seedDemoActivity(matchId).catch((e) => console.error('[demo activity]', e.message));
      (async () => {
        const innings = events.endedInnings;
        if (await getSummary(matchId, innings)) return;
        const balls = (await gameBalls(matchId, innings)).filter((b) => b.innings === innings);
        const { summary, source } = await makeSummary(balls, innings);
        await saveSummary(matchId, innings, summary, source);
        bus.publish(matchId, { type: 'innings_summary', matchId, innings, ...summary, source });
      })().catch((e) => console.error('[summary]', e.message));
    }
    if (events.result) bus.publish(matchId, { type: 'match_result', matchId, result: events.result });
  }

  return {
    async bowl(matchId, opts) {
      const res = await appendBall(matchId, opts);
      if (res) await afterCommit(res);
      return res;
    },
    async bowlMany(matchId, n) {
      const out = [];
      for (let i = 0; i < n; i++) {
        const r = await this.bowl(matchId);
        if (!r) break;
        out.push(r.ball);
      }
      return out;
    },
  };
}
export { requireMatch };

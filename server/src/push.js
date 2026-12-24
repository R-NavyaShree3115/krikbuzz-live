// Bonus: Web Push notifications for wickets.
import * as webpush from 'web-push';
import { config } from './config.js';
import { query } from './db.js';

export const pushEnabled = Boolean(config.vapidPublic && config.vapidPrivate);
if (pushEnabled) webpush.setVapidDetails(config.vapidSubject, config.vapidPublic, config.vapidPrivate);

export async function saveSubscription(matchId, sub) {
  await query(
    `INSERT INTO push_subscriptions (endpoint, match_id, sub) VALUES ($1,$2,$3)
     ON CONFLICT (endpoint) DO UPDATE SET match_id = EXCLUDED.match_id, sub = EXCLUDED.sub`,
    [sub.endpoint, matchId, JSON.stringify(sub)]);
}

export async function notifyWicket(ball) {
  if (!pushEnabled) return;
  const { rows } = await query('SELECT endpoint, sub FROM push_subscriptions WHERE match_id = $1', [ball.matchId]);
  const payload = JSON.stringify({
    title: `WICKET! ${ball.batter} is out`,
    body: `${ball.score.team} ${ball.score.runs}/${ball.score.wickets} (${ball.score.overs})`,
    matchId: ball.matchId,
  });
  await Promise.allSettled(rows.map(async (r) => {
    try { await webpush.sendNotification(r.sub, payload, { TTL: 60 }); } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await query('DELETE FROM push_subscriptions WHERE endpoint=$1', [r.endpoint]);
    }
  }));
}

// Event bus: local delivery is immediate; Redis pub/sub (when REDIS_URL is set) carries events to other instances.
import { EventEmitter } from 'node:events';
import Redis from 'ioredis';

export function createBus({ redisUrl, instanceId }) {
  const local = new EventEmitter();
  local.setMaxListeners(0);
  let pub = null;
  let sub = null;

  if (redisUrl) {
    const opts = { maxRetriesPerRequest: 2, retryStrategy: (n) => Math.min(n * 200, 3000) };
    pub = new Redis(redisUrl, opts);
    sub = new Redis(redisUrl, opts);
    pub.on('error', (e) => console.error('[redis:pub]', e.message));
    sub.on('error', (e) => console.error('[redis:sub]', e.message));
    sub.psubscribe('krik:m:*').catch((e) => console.error('[redis] psubscribe failed', e.message));
    sub.on('pmessage', (_pattern, channel, raw) => {
      try {
        const { o, d } = JSON.parse(raw);
        if (o === instanceId) return; // we already delivered locally
        local.emit('event', channel.slice('krik:m:'.length), d);
      } catch (e) { console.error('[redis] bad message', e.message); }
    });
  }

  return {
    redis: pub,
    publish(matchId, payload) {
      local.emit('event', matchId, payload);
      if (pub) {
        pub.publish('krik:m:' + matchId, JSON.stringify({ o: instanceId, d: payload }))
          .catch((e) => console.error('[redis] publish failed', e.message));
      }
    },
    onEvent(fn) { local.on('event', fn); },
    async close() { await Promise.allSettled([pub?.quit(), sub?.quit()]); },
  };
}

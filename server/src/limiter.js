// Sliding-window rate limiter. Redis-backed when available (shared across instances), memory otherwise.
export class MemoryLimiter {
  constructor() {
    this.m = new Map();
    this.timer = setInterval(() => {
      const cutoff = Date.now() - 120_000;
      for (const [k, arr] of this.m) if (!arr.length || arr[arr.length - 1] < cutoff) this.m.delete(k);
    }, 60_000);
    this.timer.unref();
  }
  async hit(key, limit, windowMs, now = Date.now()) {
    const arr = (this.m.get(key) || []).filter((t) => t > now - windowMs);
    if (arr.length >= limit) {
      this.m.set(key, arr);
      return { ok: false, retryAfterMs: Math.max(1, arr[0] + windowMs - now) };
    }
    arr.push(now);
    this.m.set(key, arr);
    return { ok: true, remaining: limit - arr.length };
  }
}

const LUA = `
local key, now, win, limit = KEYS[1], tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
redis.call('ZREMRANGEBYSCORE', key, 0, now - win)
local n = redis.call('ZCARD', key)
if n >= limit then
  local first = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  return {0, tonumber(first[2]) + win - now}
end
redis.call('ZADD', key, now, ARGV[4])
redis.call('PEXPIRE', key, win)
return {1, limit - n - 1}
`;

export class RedisLimiter {
  constructor(redis) {
    this.redis = redis;
    this.fallback = new MemoryLimiter();
  }
  async hit(key, limit, windowMs) {
    try {
      const now = Date.now();
      const member = `${now}-${Math.random().toString(36).slice(2)}`;
      const [ok, x] = await this.redis.eval(LUA, 1, 'rl:' + key, now, windowMs, limit, member);
      return ok ? { ok: true, remaining: x } : { ok: false, retryAfterMs: Math.max(1, x) };
    } catch {
      return this.fallback.hit(key, limit, windowMs); // Redis hiccup must not take chat down
    }
  }
}

export const createLimiter = (redis) => (redis ? new RedisLimiter(redis) : new MemoryLimiter());

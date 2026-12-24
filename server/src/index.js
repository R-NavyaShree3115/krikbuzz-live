import http from 'node:http';
import { config } from './config.js';
import { migrate, pool } from './db.js';
import { seedAdmin } from './auth.js';
import { seedDemoActivity } from './demoActivity.js';
import { ensureMatch } from './matchService.js';
import { createBus } from './bus.js';
import { createLimiter } from './limiter.js';
import { Hub } from './hub.js';
import { createLive } from './live.js';
import { Simulator } from './simulator.js';
import { createApp } from './app.js';

export async function start({ port = config.port, simulator = config.simulatorEnabled, instanceId = config.instanceId, redisUrl = config.redisUrl } = {}) {
  await migrate();
  await ensureMatch('demo', { title: 'Krik Lions vs Krik Tigers (Live Demo)', oversLimit: config.demoOvers, loop: true, autoplay: true });
  await seedDemoActivity('demo');
  await seedAdmin();

  const bus = createBus({ redisUrl, instanceId });
  const limiter = createLimiter(bus.redis);
  const hub = new Hub({ bus });
  const live = createLive({ bus });
  const app = createApp({ bus, hub, limiter, live });
  const server = http.createServer(app);
  hub.attach(server);
  server.keepAliveTimeout = 65_000;

  const sim = new Simulator({ live });
  if (simulator) sim.start();

  await new Promise((r) => server.listen(port, r));
  const actual = server.address().port;
  console.log(`[krikbuzz] instance ${instanceId} listening on :${actual} (redis: ${redisUrl ? 'on' : 'off'}, llm: ${config.llmKey ? config.llmModel : 'rules-only'})`);

  async function stop() {
    await sim.stop();
    await hub.close();
    await new Promise((r) => server.close(r));
    await bus.close();
    await pool.end();
  }
  return { server, hub, bus, sim, live, stop, port: actual };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const app = await start();
  const shutdown = async () => { await app.stop().catch(() => {}); process.exit(0); };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

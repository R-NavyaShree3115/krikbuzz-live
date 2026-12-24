const env = process.env;
const isProd = env.NODE_ENV === 'production';
function readPositiveInteger(name, fallback) {
  const value = env[name];
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return parsed;
}

const ballIntervalMinMs = readPositiveInteger('BALL_INTERVAL_MIN_MS', 2_000);
const ballIntervalMaxMs = readPositiveInteger('BALL_INTERVAL_MAX_MS', 2_800);
if (ballIntervalMaxMs < ballIntervalMinMs) {
  throw new Error('BALL_INTERVAL_MAX_MS must be greater than or equal to BALL_INTERVAL_MIN_MS');
}

if (isProd && !env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set in production');
}

export const config = {
  isProd,
  port: Number(env.PORT) || 3000,
  databaseUrl: env.DATABASE_URL || 'postgres://postgres@localhost:5432/krikbuzz',
  pgSsl: env.PGSSL === 'true',
  pgPool: Number(env.PG_POOL) || 20,
  redisUrl: env.REDIS_URL || '',
  jwtSecret: env.JWT_SECRET || 'dev-only-secret-change-me',
  adminEmail: (env.ADMIN_EMAIL || '').toLowerCase(),
  adminPassword: env.ADMIN_PASSWORD || '',
  // simulator
  ballIntervalMinMs,
  ballIntervalMaxMs,
  demoOvers: Number(env.DEMO_OVERS) || 5,
  simulatorEnabled: env.SIMULATOR !== 'off',
  demoActivity: env.DEMO_ACTIVITY === 'true',
  // llm (any OpenAI-compatible endpoint: Groq, Gemini, OpenRouter ...)
  llmKey: env.LLM_API_KEY || '',
  llmBaseUrl: env.LLM_BASE_URL || 'https://api.groq.com/openai/v1',
  llmModel: env.LLM_MODEL || 'openai/gpt-oss-20b',
  // web push
  vapidPublic: env.VAPID_PUBLIC_KEY || '',
  vapidPrivate: env.VAPID_PRIVATE_KEY || '',
  vapidSubject: env.VAPID_SUBJECT || 'mailto:admin@krikbuzz.live',
  clientDir: env.CLIENT_DIR || '',
  instanceId: Math.random().toString(36).slice(2, 10),
};

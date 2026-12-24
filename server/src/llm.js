// Thin client for any OpenAI-compatible chat-completions endpoint (Groq, Gemini, OpenRouter, ...).
// Has a circuit breaker so a slow/down provider never piles up requests or delays the live feed.
import { config } from './config.js';

// One breaker per purpose: commentary failing must not switch chat moderation off.
const breakers = new Map();
const breaker = (p) => breakers.get(p) || breakers.set(p, { failures: 0, openUntil: 0 }).get(p);

export const llmConfigured = () => Boolean(config.llmKey);
export const llmEnabled = (purpose = 'default') => llmConfigured() && Date.now() >= breaker(purpose).openUntil;

export async function llmChat({ system, user, timeoutMs = 4000, maxTokens = 200, json = false, purpose = 'default' }) {
  if (!llmEnabled(purpose)) throw new Error('llm disabled');
  const b = breaker(purpose);
  // gpt-oss models reason first, and reasoning counts against max_tokens: leave room or the reply is empty
  const reasoning = /gpt-oss/i.test(config.llmModel);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${config.llmBaseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${config.llmKey}` },
      body: JSON.stringify({
        model: config.llmModel,
        temperature: 0.2,
        max_tokens: reasoning ? maxTokens + 500 : maxTokens,
        ...(reasoning ? { reasoning_effort: 'low' } : {}),
        ...(json ? { response_format: { type: 'json_object' } } : {}),
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
    });
    if (!res.ok) throw new Error(`llm http ${res.status}`);
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content?.trim();
    if (!text) throw new Error('llm empty');
    b.failures = 0;
    return text;
  } catch (e) {
    if (++b.failures >= 3) { b.openUntil = Date.now() + 30_000; b.failures = 0; }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export function parseJson(text) {
  try {
    const m = /\{[\s\S]*\}/.exec(text);
    return m ? JSON.parse(m[0]) : null;
  } catch { return null; }
}

/** Every number in `answer` must already exist in the facts (or the question). Blocks invented stats. */
export function numbersGrounded(answer, ...sources) {
  const allowed = new Set();
  for (const s of sources) for (const n of String(s).match(/\d+(?:\.\d+)?/g) || []) allowed.add(Number(n));
  for (const n of String(answer).match(/\d+(?:\.\d+)?/g) || []) if (!allowed.has(Number(n))) return false;
  return true;
}

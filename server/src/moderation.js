// Chat moderation. Layer 1: deterministic rules (always on, instant). Layer 2: LLM classifier (if configured).
import { llmChat, llmEnabled, parseJson } from './llm.js';

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };

export function normalize(text) {
  let t = String(text).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  t = t.replace(/!+(?![a-z0-9])/g, ' '); // "idiot!" is punctuation, "sh!t" is leetspeak
  t = t.replace(/[01345 7@$!]/g, (c) => (c === ' ' ? ' ' : LEET[c] ?? c));
  t = t.replace(/\b(?:[a-z][\s._*-]){2,}[a-z]\b/g, (m) => m.replace(/[\s._*-]/g, '')); // f u c k -> fuck
  t = t.replace(/([a-z])\1{2,}/g, '$1$1'); // fuuuuck -> fuuck
  return t.replace(/[^a-z\s']/g, ' ').replace(/\s+/g, ' ').trim();
}

const WORDS = [
  'fuck\\w*', 'fuuck\\w*', 'shit\\w*', 'bitch\\w*', 'bastard\\w*', 'asshole\\w*', 'arsehole\\w*', 'dickhead', 'cunt\\w*',
  'whore\\w*', 'slut\\w*', 'retard\\w*', 'nigg\\w*', 'faggot\\w*', 'wanker', 'twat', 'motherfuck\\w*', 'dumbass',
  'madarchod', 'bhenchod', 'behenchod', 'chutiya\\w*', 'chutiye', 'gandu', 'harami\\w*', 'haramzade', 'bhosd\\w*',
  'randi', 'lauda', 'lund', 'mc', 'bc',
];
const WORD_RE = new RegExp(`\\b(?:${WORDS.join('|')})\\b`);
const INSULT = '(idiot|moron|loser|clown|scum|trash|garbage|imbecile|pathetic|useless|dumb|stupid|bastard|donkey)';
// about a third person or thing: only words aimed at people, so "that shot is garbage" stays allowed
const PERSON_INSULT = '(idiot|moron|loser|clown|scum|imbecile|bastard|donkey)';
const PATTERNS = [
  new RegExp(`\\b(you|u|ur|youre|you're|you are|you r)\\s+(?:an?\\s+|such\\s+an?\\s+|the\\s+|so\\s+|total\\s+|complete\\s+)*${INSULT}\\b`),
  new RegExp(`\\b(is|are)\\s+(?:an?\\s+|such\\s+an?\\s+|a\\s+complete\\s+|a\\s+total\\s+)*${PERSON_INSULT}\\b`),
  /\b(kill|murder|hurt|beat|stab|shoot|rape)\s+(you|yourself|him|her|them|u|ya)\b/,
  /\bi(?:'ll| will| am going to| gonna|m gonna)\s+(?:kill|find|hurt|beat|stab|rape)\b/,
  /\b(kys|kill yourself|go die|hope you die|drop dead)\b/,
  /\bgo to hell\b/,
  /\bgo back to your country\b/,
];

export function ruleCheck(text) {
  const t = normalize(text);
  if (WORD_RE.test(t)) return { blocked: true, reason: 'profanity or slur' };
  for (const re of PATTERNS) if (re.test(t)) return { blocked: true, reason: 'abusive language or threat' };
  return { blocked: false };
}

export async function moderate(text) {
  const rule = ruleCheck(text);
  if (rule.blocked) return { allowed: false, reason: rule.reason, source: 'rules' };
  if (llmEnabled('moderation')) {
    try {
      const out = await llmChat({
        system: 'You moderate a live cricket fan chat. Block harassment, hate, slurs, threats, sexual content and '
          + 'personal attacks. Allow normal banter, criticism of play, and mild passion about the game. '
          + 'Reply ONLY with JSON: {"abusive": boolean, "reason": string}.',
        purpose: 'moderation', user: text, timeoutMs: 2500, maxTokens: 60, json: true,
      });
      const j = parseJson(out);
      if (j?.abusive === true) return { allowed: false, reason: String(j.reason || 'abusive'), source: 'llm' };
    } catch { /* fail open: rules already passed */ }
  }
  return { allowed: true, source: llmEnabled('moderation') ? 'rules+llm' : 'rules' };
}

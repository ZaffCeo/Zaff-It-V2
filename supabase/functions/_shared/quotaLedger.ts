/**
 * Per-model daily caps, enforced *before* a provider call rather than by its 429.
 *
 * ── WHY BEFORE ──────────────────────────────────────────────────────────────
 * Every free tier Zaffy runs on is metered per model, not per provider, and the
 * numbers differ by an order of magnitude inside one provider:
 *
 *   Gemini 3.8 Flash        20 requests/day   ← the quality pool
 *   Gemini 3.5 Flash-Lite  500 requests/day   ← the cheap pool, same key
 *   Groq gpt-oss-*         100 requests/day
 *   OpenRouter :free        50 requests/day
 *   Cloudflare Workers AI   10,000 neurons/day (≈128 turns at the quality rate)
 *
 * Discovering that ceiling with a 429 costs a full round-trip and, worse, it is
 * discovered *in front of the customer*: the reply is already late by then. The
 * counter is checked first, so an exhausted pool is skipped in one indexed
 * upsert and the next provider answers immediately.
 *
 * ── WHY A COUNTER KEYED BY DAY ──────────────────────────────────────────────
 * `check_rate_limit(p_key, p_max, p_window_sec)` already exists (006/078) and
 * does exactly this: increment, compare, return whether we are inside the
 * budget. A key of `ai:<provider>:<model>:<utc-day>` with a 24h window is a
 * daily budget with no schema change and no new table, shared by every isolate
 * (an in-memory counter would be per-instance and would lie).
 *
 * The window is 86,400s from first use rather than midnight-aligned, so it can
 * be slightly generous at a day boundary. That is deliberate: over-counting
 * would refuse a working pool, and a pool that resets early costs nothing.
 *
 * ── FAIL-OPEN, ALWAYS ───────────────────────────────────────────────────────
 * If the counter cannot be read, the call is allowed. A database hiccup must
 * never be the reason Zaffy answers nothing; the provider's own 429 is the
 * backstop, and `providerCooldown.ts` handles that.
 */

/** Requests per UTC day, per provider+model, from each provider's own limits page. */
export interface DailyCap {
  cap: number;
  /** Why this number, so a change is a review and not a guess. */
  note: string;
}

/**
 * How a cap is looked up, in order:
 *
 *   1. provider rows that meter *compute*, not requests (Cloudflare's neurons),
 *      because those win over any model name they happen to share with Groq —
 *      `gpt-oss-120b` exists on both, at 128 turns and 100 requests;
 *   2. model rows, because Gemini's two models are one key with 20 and 500 a
 *      day, and reading the provider row for both is how the quality pool used
 *      to be spent 25× faster than intended;
 *   3. provider defaults, for a model nobody has costed yet;
 *   4. `UNKNOWN_CAP`.
 */
const PROVIDER_FIRST: Array<{ match: RegExp; cap: DailyCap }> = [
  {
    match: /^cloudflare$/,
    cap: {
      cap: 128,
      note: '10,000 neurons/day ÷ 78 neurons per 2,000-in/200-out turn — conservative, so a cheap-model day could do 238',
    },
  },
  {
    match: /^openrouter$/,
    cap: { cap: 50, note: 'OpenRouter :free models: 20 RPM / 50 RPD' },
  },
];

const MODEL_ROWS: Array<{ match: RegExp; cap: DailyCap }> = [
  {
    match: /flash-lite/i,
    cap: { cap: 500, note: 'Gemini 3.5 Flash-Lite free tier: 15 RPM / 500 RPD' },
  },
  {
    match: /gemini/i,
    cap: { cap: 20, note: 'Gemini 3.8 Flash free tier: 5 RPM / 20 RPD — the scarcest pool' },
  },
  {
    match: /gpt-oss-120b/i,
    cap: { cap: 100, note: 'Groq gpt-oss-120b free tier: 10 RPM / 100 RPD' },
  },
  {
    match: /gpt-oss-20b/i,
    cap: { cap: 100, note: 'Groq gpt-oss-20b free tier: 10 RPM / 100 RPD' },
  },
];

const PROVIDER_DEFAULTS: Array<{ match: RegExp; cap: DailyCap }> = [
  { match: /^groq$/, cap: { cap: 100, note: 'Groq free tier: 10 RPM / 100 RPD per organisation' } },
  {
    match: /^gemini$/,
    cap: { cap: 20, note: 'uncosted Gemini model: assume the Flash pool, not Flash-Lite' },
  },
];

/** Unknown provider/model: assume a small pool, because guessing high is how a key dies. */
export const UNKNOWN_CAP: DailyCap = {
  cap: 20,
  note: 'unrecognised provider/model — assume the smallest published pool until someone costs it',
};

/** The daily cap for a provider+model pair. */
export function dailyCap(provider: string, model: string): DailyCap {
  for (const row of PROVIDER_FIRST) {
    if (row.match.test(provider)) return row.cap;
  }
  for (const row of MODEL_ROWS) {
    if (row.match.test(model)) return row.cap;
  }
  for (const row of PROVIDER_DEFAULTS) {
    if (row.match.test(provider)) return row.cap;
  }
  return UNKNOWN_CAP;
}

/** UTC day, so the key rolls over at the same moment the providers' pools do. */
export function utcDay(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** The counter key. One per provider+model+day. */
export function quotaKey(provider: string, model: string, now: Date = new Date()): string {
  return `ai:${provider}:${model}:${utcDay(now)}`;
}

/** Seconds in the counter window: one day. */
export const QUOTA_WINDOW_SEC = 86_400;

/** What is left of a pool, 0..1, from a used-count. */
export function remainingFraction(provider: string, model: string, used: number): number {
  const { cap } = dailyCap(provider, model);
  return Math.max(0, Math.min(1, 1 - used / cap));
}

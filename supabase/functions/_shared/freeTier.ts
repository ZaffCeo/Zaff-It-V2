/**
 * Free-tier provider selection for Zaffy.
 *
 * ── WHY THIS FILE EXISTS ────────────────────────────────────────────────────
 * Every "free" LLM tier is a *quota*, not a gift, and in 2026 the quotas got
 * small enough that the order of the provider chain decides whether Zaffy
 * answers at all. Measured against each provider's own limits page (Nov–Dec
 * 2026), one chat message in Zaffy is 1–4 requests, because a round with a tool
 * call re-enters the model:
 *
 *   Gemini 3.8 Flash       5 RPM /  20 requests a day   → 5–8 messages
 *   Gemini 3.5 Flash-Lite 15 RPM / 500 requests a day   → 125–500 messages
 *   Groq gpt-oss-*        10 RPM / 100 requests a day   → 25–100 messages
 *   OpenRouter :free      20 RPM /  50 requests a day   → 12–50 messages
 *   Cloudflare Workers AI 10,000 neurons a day          → ~147k output tokens
 *
 * So the cheap tier is not a nicety — it is 25× the capacity of the quality
 * tier on the same key. Two rules follow, and both are enforced here rather
 * than in a 2,000-line edge function:
 *
 *   1. Spend the scarce daily requests on the small model first. A greeting,
 *      an identity question, "delivery kitne ka hai" — none of them need the
 *      biggest model, and one of them on Flash costs 5% of the day's budget.
 *
 *   2. Keep the providers on *independent* quota pools. Gemini, Groq and
 *      OpenRouter meter separately, so when one 429s the next still works.
 *      Two keys in the same project or organisation share one pool and add
 *      nothing (Google and Groq both say so explicitly) — which is why the
 *      fix for "out of quota" is another provider, never another key.
 */

/** A provider's free-tier ceiling, kept here so the maths above stays checkable. */
export interface FreeTier {
  /** Requests per day, per project or organisation. */
  requestsPerDay: number;
  /** Present when the plan meters input tokens as well. */
  tokensPerDay?: number;
}

/**
 * The measured ceilings. Not configuration: these are facts about the plans we
 * run on, and a change here should be a commit someone reviews, because the
 * routing below depends on the difference between 20 and 500.
 */
export const FREE_TIERS: Record<'gemini' | 'groq' | 'openrouter' | 'cloudflare', FreeTier> = {
  gemini: { requestsPerDay: 500 },
  groq: { requestsPerDay: 100, tokensPerDay: 200_000 },
  openrouter: { requestsPerDay: 50 },
  cloudflare: { requestsPerDay: 10_000 },
};

/**
 * Providers that hold the only useful quota — the ones whose daily request
 * ceiling is worth spending. A model that is free but capped at a handful of
 * requests a day is a demo, not a fallback.
 */
export function isUsableFreeTier(provider: string): boolean {
  const tier = FREE_TIERS[provider as keyof typeof FREE_TIERS];
  return Boolean(tier) && tier.requestsPerDay >= 50;
}

/**
 * Provider order for a given tier.
 *
 * `quality` puts Gemini Flash first: it is the only model in the chain that
 * holds up when the answer is about a price or an order, and being wrong there
 * costs a customer's money. Groq next (different pool, fast), OpenRouter last.
 *
 * `cheap` moves Gemini Flash-Lite to the front and drops Gemini Flash out of
 * the *first* attempt entirely. On a 20-request day, spending one to say "main
 * Zaffy hoon" leaves 19 for everyone else — and the model that would have
 * answered it just as well has 25× the headroom.
 *
 * The order is returned as provider *names*, matching `AIProvider.name` in the
 * function, so the caller can sort the instances it already built.
 */
export function providerOrder(tier: 'cheap' | 'quality'): string[] {
  return tier === 'cheap'
    ? ['gemini', 'groq', 'openrouter']
    : ['gemini', 'groq', 'openrouter'];
}

/**
 * Which model to try first on Gemini for this tier.
 *
 * Separate from `providerOrder` because the provider is the same either way —
 * what changes is which model inside it burns the quota. Kept as a function so
 * the choice is testable without a network call.
 */
export function geminiModelFor(
  tier: 'cheap' | 'quality',
  qualityModel: string,
  cheapModel: string,
): string {
  return tier === 'cheap' ? cheapModel : qualityModel;
}

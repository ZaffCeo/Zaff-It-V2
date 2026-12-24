/**
 * Free-tier provider selection for Zaffy.
 *
 * ── WHY THIS FILE EXISTS ────────────────────────────────────────────────────
 * Every "free" LLM tier is a *quota*, not a gift, and in 2026 the quotas got
 * small enough that the order of the provider chain decides whether Zaffy
 * answers at all. One chat message in Zaffy is 1–4 requests, because a round
 * with a tool call re-enters the model. Measured against each provider's own
 * limits page (Nov–Dec 2026):
 *
 *   Gemini 3.8 Flash        5 RPM /  20 req/day   →  5–8 messages a day
 *   Gemini 3.5 Flash-Lite  15 RPM / 500 req/day   → 125–500 messages a day
 *   Groq gpt-oss-*         10 RPM / 100 req/day   →  25–100 messages a day
 *   OpenRouter :free       20 RPM /  50 req/day   →  12–50 messages a day
 *   Cloudflare Workers AI  300 RPM / 10k neurons  → ~147k output tokens a day
 *
 * Two facts follow, and both are enforced here rather than in a 2,000-line
 * edge function:
 *
 *   1. The cheap tier is not a nicety — it is 25× the capacity of the quality
 *      tier on the same key. A greeting answered on Flash costs 5% of the whole
 *      day's budget, and the small model answers it just as well.
 *
 *   2. The providers must sit on *independent* quota pools. Google meters per
 *      project, Groq per organisation, OpenRouter per account, Cloudflare per
 *      account — so when one 429s the next still works. A second key inside the
 *      same project or organisation adds exactly nothing (both Google and Groq
 *      say so in their docs), which is why the fix for "out of quota" is another
 *      provider, never another key. Creating accounts to farm quota is banned by
 *      their terms and is how a project gets shut off in one day.
 *
 * ── WHAT THIS FILE REFUSES TO INCLUDE ───────────────────────────────────────
 * A provider earns a place here only if its free tier is renewable and its
 * terms allow a consumer app to use it. That rules out most of the "free LLM
 * API" lists, and the reasoning is recorded in PROVIDER_REVIEWS below so nobody
 * has to research it twice.
 */

/** A provider's free-tier ceiling, kept here so the maths above stays checkable. */
export interface FreeTier {
  /** Requests per day, per project/organisation/account. */
  requestsPerDay: number;
  /**
   * Present when the plan meters compute rather than requests — Cloudflare bills
   * neurons, so its `requestsPerDay` is a *derived* turn count (see
   * `_shared/neurons.ts`), and this is the real ceiling.
   */
  neuronsPerDay?: number;
  /** Present when the plan meters output tokens as well. */
  tokensPerDay?: number;
  /** True when the provider's own terms forbid production use. */
  evaluationOnly?: boolean;
}

/**
 * The measured ceilings. Not configuration: these are facts about the plans we
 * run on, and a change here should be a commit someone reviews, because the
 * routing below depends on the difference between 20 and 500.
 */
export const FREE_TIERS: Record<string, FreeTier> = {
  gemini: { requestsPerDay: 500 },
  groq: { requestsPerDay: 100, tokensPerDay: 200_000 },
  openrouter: { requestsPerDay: 50 },
  /*
   * 10,000 neurons/day, not 10,000 requests. `requestsPerDay` is what that pool
   * buys at the quality model's published rate: 78 neurons for a 2,000-in /
   * 200-out turn, so ~128 turns — and ~238 on the cheap 20b. Writing 10_000 here
   * would have claimed 78× the capacity the account has.
   */
  cloudflare: { requestsPerDay: 128, neuronsPerDay: 10_000 },
  // Evaluated and deliberately not wired. Present so a review of "should we add
  // X?" starts from a recorded answer instead of a web search.
  sambanova: { requestsPerDay: 20, tokensPerDay: 200_000, evaluationOnly: true },
  nvidia: { requestsPerDay: 0, evaluationOnly: true },
  cohere: { requestsPerDay: 33, evaluationOnly: true },
  zhipu: { requestsPerDay: 0, evaluationOnly: true },
  huggingface: { requestsPerDay: 0 },
};

/**
 * Providers that hold useful, renewable quota for a consumer app.
 *
 * A pool of 50 requests a day is the floor worth keeping: below that a provider
 * cannot carry even a quiet hour of a real shop, so it is excluded from the
 * fallback chain no matter how good the model is. `evaluationOnly` providers are
 * excluded outright — their terms say "not for production", and a customer-facing
 * assistant is production even while the shop is small.
 */
export function isUsableFreeTier(provider: string): boolean {
  const tier = FREE_TIERS[provider];
  return Boolean(tier) && !tier.evaluationOnly && tier.requestsPerDay >= 50;
}

/**
 * Provider order for a given tier.
 *
 * `quality` puts Gemini Flash first: it is the only model in the chain that
 * holds up when the answer is about a price or an order, and being wrong there
 * costs a customer's money. Groq next (different pool, fast), then OpenRouter,
 * then Cloudflare. Cloudflare goes last on purpose even though it has by far
 * the largest pool: for real answers it is the safety net, and a net that gets
 * spent first is not a net.
 *
 * `cheap` is different on purpose. Greetings and short browsing questions do
 * not deserve the scarce 100/day Groq pool or the 50/day OpenRouter pool. Once
 * Gemini Flash-Lite's 500/day is gone, cheap traffic moves to Cloudflare's
 * 10,000-neuron pool next — it is the largest free bucket we have and the
 * cheap 20b model costs the fewest neurons. Groq and OpenRouter stay behind it
 * for cheap traffic, reserved for grounded answers instead.
 */
export function providerOrder(tier: 'cheap' | 'quality'): string[] {
  if (tier === 'cheap') return ['gemini', 'cloudflare', 'groq', 'openrouter'];
  return ['gemini', 'groq', 'openrouter', 'cloudflare'];
}

/**
 * Which Gemini models to try, in order, for a tier.
 *
 * On `cheap` the quality model is never a fallback: when Flash-Lite's 500/day
 * runs out, retrying the same greeting on Flash (20/day) spends 5% of the
 * whole day's grounded-answer budget on "hi". The cheap tier moves to the next
 * *provider* instead. On `quality` the cheap model is still a valid last
 * resort — a grounded answer from Flash-Lite beats no answer at all.
 */
export function geminiModelsFor(
  tier: 'cheap' | 'quality',
  qualityModel: string,
  cheapModel: string,
  discovered: string[] = [],
): string[] {
  const preferred = tier === 'cheap' ? cheapModel : qualityModel;
  const fallback = tier === 'quality' ? cheapModel : '';
  const extra = tier === 'quality' ? discovered : discovered.filter((m) => m !== qualityModel);
  return [preferred, fallback, ...extra].filter((m, i, arr) => Boolean(m) && arr.indexOf(m) === i);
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

/**
 * The decision record for every provider that was considered for the free chain.
 *
 * `wired` is the only column that matters to the runtime, and it is checked by
 * a test against `providerOrder`, so the two can never disagree.
 */
export interface ProviderReview {
  name: string;
  /** Requests a day on the free tier, as its own docs describe it. */
  requestsPerDay: number | null;
  /** True when the free tier renews on a schedule (daily/monthly). */
  renewable: boolean;
  /** False when the provider's terms restrict the free tier to evaluation. */
  productionAllowed: boolean;
  wired: boolean;
  /** One line: why it is, or is not, in the chain. */
  reason: string;
}

const SHIPPED = 'Independent pool, renewable, and the terms allow a consumer app.';

export const PROVIDER_REVIEWS: ProviderReview[] = [
  {
    name: 'gemini',
    requestsPerDay: 500,
    renewable: true,
    productionAllowed: true,
    wired: true,
    reason: `${SHIPPED} Flash-Lite's 500/day is the largest request pool we have.`,
  },
  {
    name: 'groq',
    requestsPerDay: 100,
    renewable: true,
    productionAllowed: true,
    wired: true,
    reason: `${SHIPPED} Fastest time-to-first-token; 100/day since 14 Dec 2026 (was 1,000).`,
  },
  {
    name: 'openrouter',
    requestsPerDay: 50,
    renewable: true,
    productionAllowed: true,
    wired: true,
    reason: `${SHIPPED} 50/day rises to 1,000/day after a one-time $10 credit purchase.`,
  },
  {
    name: 'cloudflare',
    requestsPerDay: 10_000,
    renewable: true,
    productionAllowed: true,
    wired: true,
    reason: `Already the host for the web app; 10k neurons/day ≈ 128 quality turns or 238 cheap turns, 300 RPM.`,
  },
  {
    name: 'sambanova',
    requestsPerDay: 20,
    renewable: true,
    productionAllowed: false,
    wired: false,
    reason:
      '20 requests/day is a test budget, and every SambaCloud model is Preview (evaluation-only).',
  },
  {
    name: 'nvidia',
    requestsPerDay: null,
    renewable: false,
    productionAllowed: false,
    wired: false,
    reason:
      'NIM free endpoints are prototyping/evaluation only; production needs NVIDIA AI Enterprise.',
  },
  {
    name: 'cohere',
    requestsPerDay: 33,
    renewable: false,
    productionAllowed: false,
    wired: false,
    reason:
      'Trial key is 1,000 calls/month and its terms forbid production; useful for embeddings, which we do not use.',
  },
  {
    name: 'zhipu',
    requestsPerDay: null,
    renewable: true,
    productionAllowed: false,
    wired: false,
    reason:
      'GLM Flash models are priced at $0 but the terms and regional availability are unstated; no SLA to build on.',
  },
  {
    name: 'huggingface',
    requestsPerDay: null,
    renewable: false,
    productionAllowed: true,
    wired: false,
    reason: 'Free accounts get no Inference Providers credits (PRO only); not a fallback.',
  },
  {
    name: 'ollama',
    requestsPerDay: null,
    renewable: true,
    productionAllowed: true,
    wired: false,
    reason:
      'Costs zero per token but needs owned hardware; the right answer for a single-city deployment later, not for an edge function.',
  },
];

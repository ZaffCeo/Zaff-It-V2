/**
 * What a Zaffy answer costs on Cloudflare Workers AI, in the unit Cloudflare
 * actually bills: **neurons**.
 *
 * ── WHY THIS FILE EXISTS ────────────────────────────────────────────────────
 * The free plan is not 10,000 requests a day, it is **10,000 neurons a day**,
 * reset at 00:00 UTC. A neuron is roughly a token-times-model-rate unit, so the
 * number of answers that pool buys depends entirely on *which* model answered:
 * the same 300-token reply costs 8 neurons on gpt-oss-20b and 61,441 on
 * llama-3.3-70b-fp8-fast. Without this table, "we have Cloudflare as a
 * fallback" is a sentence nobody can check, and a single unlucky fallback can
 * spend the whole day's pool — including the pool the web app shares.
 *
 * ── WHERE THE NUMBERS COME FROM ─────────────────────────────────────────────
 * `https://developers.cloudflare.com/workers-ai/platform/pricing/`, read
 * 2026-12-24 (page last updated 2026-12-23). They are *published* rates, not
 * measurements, so they can be re-read in one request; `cloudflare-neurons.test`
 * pins them so a silent change shows up as a failing test rather than a
 * surprise invoice or a 429 at 9pm.
 *
 * Prices in dollars are included only to make the neuron column checkable:
 * $0.011 per 1,000 neurons is the paid rate, so neurons ≈ dollars × 90,909.
 *
 * ── WHAT THIS IS NOT ────────────────────────────────────────────────────────
 * Not a budget tracker. It answers "how many turns does the free pool buy" and
 * "which of these two models is cheaper", which is what routing needs. Actual
 * spend is visible in the Cloudflare dashboard; a local counter would drift the
 * moment two isolates or a second app share the account.
 */

/** Cloudflare's free allocation, per account, per UTC day. */
export const CLOUDFLARE_FREE_NEURONS_PER_DAY = 10_000;

/** Paid rate above the free allocation. */
export const NEURONS_PER_USD = (1 / 0.011) * 1_000;

export interface ModelRate {
  /** Neurons per million input tokens. */
  input: number;
  /** Neurons per million output tokens. */
  output: number;
  /** What this model is for, in one line. */
  use: string;
}

/**
 * The models this app may route to, with their published neuron rates.
 *
 * A model is only listed if it is usable on the free plan: `@cf/moonshotai/*`,
 * `@cf/zai-org/glm-5*` and the DeepSeek v4 line require a paid billing method
 * per Cloudflare's own note, so they are absent by design rather than forgotten.
 */
export const CLOUDFLARE_MODEL_RATES: Record<string, ModelRate> = {
  '@cf/openai/gpt-oss-20b': {
    input: 18_182,
    output: 27_273,
    use: 'cheap tier: greetings, browsing, short factual answers',
  },
  '@cf/google/gemma-4-26b-a4b-it': {
    input: 9_091,
    output: 27_273,
    use: 'cheapest input of the capable models; long-context fallback',
  },
  '@cf/openai/gpt-oss-120b': {
    input: 31_818,
    output: 68_182,
    use: 'quality tier: prices, orders, anything a customer may act on',
  },
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast': {
    input: 26_668,
    output: 204_805,
    use: 'last resort only: 3× the output cost of gpt-oss-120b, 7.5× of the 20b',
  },
};

/**
 * A Zaffy turn, measured from the prompt this app actually sends: the system
 * prompt and tool schemas are ~2,000 tokens, and answers run ~200 tokens.
 *
 * These two numbers are the ones to change when the prompt changes, and
 * `cloudflare-neurons.test` fails if the cost table and the routing disagree.
 */
export const TYPICAL_TURN = { inputTokens: 2_000, outputTokens: 200 } as const;

/** Neurons for one call, rounded up: Cloudflare bills whole neurons. */
export function neuronCost(model: string, inputTokens: number, outputTokens: number): number {
  const rate = CLOUDFLARE_MODEL_RATES[model];
  if (!rate) throw new Error(`no published neuron rate for ${model}`);
  return Math.ceil((inputTokens * rate.input + outputTokens * rate.output) / 1_000_000);
}

/** How many turns of `TYPICAL_TURN` the free daily pool buys on this model. */
export function turnsPerFreeDay(model: string): number {
  return Math.floor(
    CLOUDFLARE_FREE_NEURONS_PER_DAY /
      neuronCost(model, TYPICAL_TURN.inputTokens, TYPICAL_TURN.outputTokens),
  );
}

/** Voice search: Whisper bills per audio minute, so a 10-second note is a fraction. */
export const WHISPER_NEURONS_PER_MINUTE = 41.14;

export function transcriptionCostNeurons(seconds: number): number {
  return Math.ceil((seconds / 60) * WHISPER_NEURONS_PER_MINUTE);
}

/**
 * Order models cheapest-output-first.
 *
 * Output dominates the bill (a 200-token answer costs more than a 2,000-token
 * prompt on every model here), so a fallback chain sorted by output rate is the
 * one that degrades gracefully instead of spending a week of quota on one reply.
 * Unknown models sort last: they still run, they just do not pre-empt a known
 * cheap one.
 */
export function cheapestFirst(models: string[]): string[] {
  return [...models].sort((a, b) => {
    const ra = CLOUDFLARE_MODEL_RATES[a];
    const rb = CLOUDFLARE_MODEL_RATES[b];
    if (!ra) return 1;
    if (!rb) return -1;
    return ra.output - rb.output || ra.input - rb.input;
  });
}

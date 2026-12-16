/**
 * Short per-model cooldown after a quota refusal (HTTP 429).
 *
 * Without this, a model whose daily quota is gone is tried again on every
 * request until the quota resets — each of those requests pays a round-trip
 * and a failure before the fallback answers. The cooldown remembers the 429
 * for a few minutes and skips that model, so the next request goes straight to
 * the provider that can answer.
 *
 * Keyed by `provider:model`, not by provider: Gemini's Flash (20/day) can be
 * empty while Flash-Lite (500/day) still has capacity, and marking the whole
 * provider down would throw away the larger pool.
 *
 * In-memory, per edge isolate, like the rate limiter in `rateLimit.ts`: it
 * resets on a cold start and is not shared between isolates. That is good
 * enough because the cost of a miss is one failed request, not a wrong answer.
 * The durable trail stays in `zaffy_usage_logs` (status = 'quota').
 */
export class ProviderCooldown {
  private readonly until = new Map<string, number>();
  private readonly cooldownMs: number;
  private readonly now: () => number;

  /* Plain fields, not constructor parameter properties: the strip-only
   * TypeScript loader used by the node tests rejects those. */
  constructor(cooldownMs = 5 * 60_000, now: () => number = () => Date.now()) {
    this.cooldownMs = cooldownMs;
    this.now = now;
  }

  /** True while this model is inside its cooldown window. */
  isCoolingDown(key: string): boolean {
    const at = this.until.get(key);
    if (at === undefined) return false;
    if (this.now() >= at) {
      this.until.delete(key);
      return false;
    }
    return true;
  }

  /** Record a quota refusal (429) for this model. */
  markQuota(key: string): void {
    this.until.set(key, this.now() + this.cooldownMs);
  }

  /** The model answered — forget any earlier refusal. */
  clear(key: string): void {
    this.until.delete(key);
  }

  /** How many models are cooling down right now. For tests and logs. */
  size(): number {
    for (const key of [...this.until.keys()]) this.isCoolingDown(key);
    return this.until.size;
  }
}

/** Key format shared with the assistant so both sides cannot disagree. */
export function modelKey(provider: string, model: string): string {
  return `${provider}:${model}`;
}

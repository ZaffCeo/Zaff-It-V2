/**
 * Two guards for the network calls an Edge Function makes to somebody else.
 *
 * ── WHY ────────────────────────────────────────────────────────────────────
 * `await fetch('https://api.razorpay.com/v1/orders', ...)` has no timeout in
 * Deno, and it throws when the connection dies. In `checkout-create-order` that
 * throw skipped the compensating cancel, so the order and its payment row stayed
 * `created` with stock reserved and the customer got a generic 500 — the same
 * end state as the four orphaned razorpay payments, reached by a different road
 * (a network reset instead of an HTTP error).
 *
 * So: every external call gets a deadline (`fetchWithTimeout`), and a provider
 * that has failed repeatedly is skipped for a short window instead of being
 * retried by every request (`CircuitBreaker`).
 *
 * The breaker is in-memory and per edge isolate, exactly like
 * `providerCooldown.ts` and `rateLimit.ts`: it resets on a cold start and is not
 * shared between isolates. That is good enough here because the cost of a miss
 * is one slow request, not a wrong answer — and the durable trail is the log
 * line and the `payments` row.
 *
 * No Deno APIs, so `node --test` can pin it
 * (`apps/mobile/__tests__/edge-resilience.test.ts`).
 */

export class TimeoutError extends Error {
  readonly timeoutMs: number;

  constructor(timeoutMs: number) {
    super(`request timed out after ${timeoutMs}ms`);
    this.name = 'TimeoutError';
    this.timeoutMs = timeoutMs;
  }
}

export class CircuitOpenError extends Error {
  readonly retryAfterMs: number;

  constructor(name: string, retryAfterMs: number) {
    super(`${name} is unavailable; retry in ${Math.ceil(retryAfterMs / 1000)}s`);
    this.name = 'CircuitOpenError';
    this.retryAfterMs = retryAfterMs;
  }
}

export type BreakerState = 'closed' | 'open' | 'half-open';

export interface BreakerOptions {
  /** Consecutive failures that open the circuit. */
  failureThreshold?: number;
  /** How long it stays open before one trial request is allowed through. */
  cooldownMs?: number;
  now?: () => number;
}

export class CircuitBreaker {
  readonly name: string;
  private failures = 0;
  private openedAt = 0;
  private trialInFlight = false;
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private readonly now: () => number;

  constructor(name: string, options: BreakerOptions = {}) {
    this.name = name;
    this.failureThreshold = options.failureThreshold ?? 5;
    this.cooldownMs = options.cooldownMs ?? 30_000;
    this.now = options.now ?? (() => Date.now());
  }

  get state(): BreakerState {
    if (this.openedAt === 0) return 'closed';
    return this.now() - this.openedAt >= this.cooldownMs ? 'half-open' : 'open';
  }

  /** False while open, and while a half-open trial is already in flight. */
  allow(): boolean {
    const state = this.state;
    if (state === 'closed') return true;
    if (state === 'open') return false;
    if (this.trialInFlight) return false;
    this.trialInFlight = true;
    return true;
  }

  recordSuccess(): void {
    this.failures = 0;
    this.openedAt = 0;
    this.trialInFlight = false;
  }

  recordFailure(): void {
    this.trialInFlight = false;
    if (this.state === 'half-open') {
      /* The trial failed: a full cooldown again, not another immediate probe. */
      this.openedAt = this.now();
      return;
    }
    this.failures += 1;
    if (this.failures >= this.failureThreshold) this.openedAt = this.now();
  }

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (!this.allow()) {
      const remaining = Math.max(0, this.cooldownMs - (this.now() - this.openedAt));
      throw new CircuitOpenError(this.name, remaining || this.cooldownMs);
    }
    try {
      const out = await fn();
      this.recordSuccess();
      return out;
    } catch (err) {
      this.recordFailure();
      throw err;
    }
  }
}

/**
 * `fetch` with a deadline. Any caller-supplied `signal` is replaced, because two
 * abort sources on one request is a race nobody debugs well.
 */
export async function fetchWithTimeout(
  input: string | URL | Request,
  init: RequestInit = {},
  timeoutMs = 8_000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted) throw new TimeoutError(timeoutMs);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

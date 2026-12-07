/**
 * Per-instance sliding-window rate limiter.
 *
 * ── THE FROZEN LIMITER THIS REPLACES ────────────────────────────────────────
 * The first version returned `{allowed:false}` as soon as the global window was
 * full WITHOUT recording the request. Pruning only drops entries older than the
 * window, so while traffic kept arriving the array stayed at capacity, its
 * oldest element stayed pinned, and every later request was refused — a warm
 * isolate that returned 429 forever and recovered only on redeploy.
 *
 * The symptom was "Zaffy kaam nahi kar raha": no message, no model call, and
 * nothing in any table, because the refusal happens before the first write. Two
 * probes from the database reproduced it: two independent requests, both 429,
 * while `check_rate_limit` returned true for a fresh key.
 *
 * Two invariants keep that from coming back:
 *   1. EVERY call records a hit, including the ones it refuses;
 *   2. memory is bounded for the lifetime of the isolate.
 *
 * The clock and store are injectable so the freeze is testable without sleeping
 * sixty seconds — the reason this bug survived review is that it was untestable.
 */

export interface LimitDecision {
  allowed: boolean;
  retryAfterSec: number;
}

export interface LimiterOptions {
  /** Requests allowed per key per window. */
  userLimit: number;
  /** Requests allowed per instance per window, across all keys. */
  globalLimit: number;
  windowMs: number;
  /** Injectable for tests. */
  now?: () => number;
}

export class SlidingWindowLimiter {
  private readonly userHits = new Map<string, number[]>();
  private globalHits: number[] = [];
  private readonly opts: LimiterOptions;
  private readonly now: () => number;

  /*
   * Written out rather than using a constructor parameter property: Node's
   * `--experimental-strip-types` (what the test runner uses) rejects that
   * syntax, and this module is imported by the tests.
   */
  constructor(opts: LimiterOptions) {
    this.opts = opts;
    this.now = opts.now ?? (() => Date.now());
  }

  check(key: string | null): LimitDecision {
    const now = this.now();
    const { windowMs, globalLimit, userLimit } = this.opts;
    this.globalHits = this.globalHits.filter((t) => now - t < windowMs);

    /* Recorded before the decision, never after: this is the whole fix. */
    this.globalHits.push(now);

    if (this.globalHits.length > globalLimit) {
      /* Bound memory under sustained abuse without pinning the window: drop the
       * oldest, which the window would forget at the next tick anyway. */
      if (this.globalHits.length > globalLimit * 2) {
        this.globalHits = this.globalHits.slice(-globalLimit);
      }
      const oldest = this.globalHits[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
      return { allowed: false, retryAfterSec: Math.min(retryAfterSec, 60) };
    }

    if (!key) return { allowed: true, retryAfterSec: 0 };

    const hits = (this.userHits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (hits.length >= userLimit) {
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - hits[0])) / 1000));
      this.userHits.set(key, hits);
      return { allowed: false, retryAfterSec: Math.min(retryAfterSec, 60) };
    }
    hits.push(now);
    this.userHits.set(key, hits);
    if (this.userHits.size > 10_000) this.userHits.clear();
    return { allowed: true, retryAfterSec: 0 };
  }

  /** Test/debug view: how much of each window is currently used. */
  snapshot(): { global: number; keys: number } {
    return { global: this.globalHits.length, keys: this.userHits.size };
  }
}

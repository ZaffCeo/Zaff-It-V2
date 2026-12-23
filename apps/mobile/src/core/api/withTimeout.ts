/**
 * A network promise, but with an end.
 *
 * ## The bug this exists to prevent
 *
 * The ReUse hub shipped with a spinner that never stopped: it awaited a PostgREST
 * query with no bound, and a host that never answers (a dead connection, a blocked
 * domain, a captive portal) resolves *nothing*. The screen had two states after the
 * spinner — rows, or "nothing is listed yet" — and neither of them is true while
 * the answer is still missing.
 *
 * `fetch` has no default timeout in the runtime we ship, and the Supabase client
 * passes that through. So every call that gates a loading state needs a clock.
 *
 * ## Contract
 *
 * It resolves with the work's own value, or rejects with a `TimeoutError` after
 * `ms`. It never leaves the caller waiting and never swallows the work's own
 * rejection — so a screen can distinguish *failed*, *slow* and *done*, which is
 * exactly the distinction the spinner bug was missing.
 *
 * ```ts
 * const reply = await withTimeout(query, LOAD_MS).catch(() => null);
 * if (!reply) return setFailed(true);   // slow or failed — say so, don't spin
 * ```
 *
 * The timer is cleared when the work wins, so a fast reply does not leave a timer
 * holding the JS thread awake for the rest of its window.
 */

/** Thrown when the work did not answer in time. Named so a caller can branch on it. */
export class TimeoutError extends Error {
  /* A plain field, not a constructor parameter property: `readonly afterMs` in the
   * signature is the one TypeScript form node's strip-only loader refuses, and it
   * is what stopped `__tests__/use-async-data.test.ts` from importing this file. */
  readonly afterMs: number;

  constructor(afterMs: number) {
    super(`no answer in ${afterMs} ms`);
    this.name = 'TimeoutError';
    this.afterMs = afterMs;
  }
}

/** How long a screen may show a spinner before it has to admit something is wrong. */
export const SCREEN_LOAD_TIMEOUT_MS = 8000;

export async function withTimeout<T>(
  work: PromiseLike<T>,
  ms: number = SCREEN_LOAD_TIMEOUT_MS,
): Promise<T> {
  if (!Number.isFinite(ms) || ms <= 0) return work;

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(work),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new TimeoutError(ms)), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

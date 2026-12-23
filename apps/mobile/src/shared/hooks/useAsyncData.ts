/**
 * The screen data-loading contract, in one place.
 *
 * ## Why this exists
 *
 * A sweep of `apps/mobile/src/screens` found 26 screens each hand-rolling the
 * same triple:
 *
 *     const [data, setData]       = useState([]);
 *     const [loading, setLoading] = useState(true);
 *     const [error, setError]     = useState(null);
 *
 *     const load = useCallback(async () => {
 *       setLoading(true);
 *       setError(null);
 *       try { ...; setData(x); }
 *       catch { setError('...'); }
 *       finally { setLoading(false); }
 *     }, []);
 *     useEffect(() => { void load(); }, [load]);
 *
 * Every copy gets a slightly different answer to the same three questions, and
 * two of them are easy to get wrong in a way nobody notices:
 *
 *   - **Unmount.** `setLoading(false)` after the screen is gone is a warning at
 *     best and a leak at worst. Most copies do not guard it.
 *   - **Out-of-order responses.** Two reloads in flight (pull-to-refresh while
 *     the first is still pending) can resolve in either order, so the *older*
 *     payload can overwrite the newer one. `CustomerHomeScreen` had to hand-roll
 *     a `loadSeqRef` for exactly this.
 *
 * ## What it does NOT do
 *
 * It is not a query cache. There is no dedupe, no stale-while-revalidate, no
 * shared cache between screens — that is what TanStack Query is for, and adding
 * it is a product decision that has not been taken. This hook only removes the
 * duplicated state machine so that whichever decision is made later lands in one
 * file instead of twenty-six.
 *
 * ## Contract
 *
 * `data` starts as `initial`, and only ever becomes what `load` returned.
 * `error` is whatever `load` threw; a thrown value that is an `Error` is
 * narrowed to its message, anything else keeps its own text via `String()`.
 * `reload` is stable across renders when `load` is stable, so it is safe as an
 * effect dependency or a `RefreshControl` handler.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
/* Relative with an explicit extension: `apps/mobile/__tests__` runs these files
 * under node's strip-only loader, which resolves neither the `@/` alias nor an
 * extensionless path. */
import {
  SCREEN_LOAD_TIMEOUT_MS,
  TimeoutError,
  withTimeout,
} from '../../core/api/withTimeout.ts';

import { humanizeError, OFFLINE_MESSAGE } from '../../core/errors/userFacingErrors.ts';

/** What a caller sees. `T` is the shape of a successful load. */
export type AsyncData<T> = {
  data: T;
  loading: boolean;
  error: string | null;
  /** Re-run `load`. Never throws: failures land in `error`. */
  reload: () => Promise<void>;
  /**
   * Replace `data` locally (optimistic update) without touching the loader.
   *
   * Accepts an updater function the same way `useState` does, because the
   * screens this replaced used `setRows((prev) => [row, ...prev])` — appending a
   * just-saved record. Taking the previous value from state instead of from the
   * render's closure keeps that append correct when the save resolves after
   * another render has already changed the list.
   */
  setData: (next: T | ((prev: T) => T)) => void;
  /** Clear the error without reloading — for dismissible banners. */
  clearError: () => void;
};

export type UseAsyncDataOptions<T> = {
  /**
   * The loader. Should be wrapped in `useCallback` by the caller, or declared
   * with no dependencies — otherwise `reload` changes every render.
   */
  load: () => Promise<T>;
  /** Shown before the first successful load, and after a failed one. */
  initial: T;
  /**
   * Set false to skip loading entirely (e.g. a guest with no session). The hook
   * then reports `loading: false` and leaves `data` at `initial`.
   */
  enabled?: boolean;
  /**
   * How long the loader may run before the screen is told it failed.
   *
   * A spinner is a promise to resolve. `fetch` has no default deadline, so a
   * host that never answers (dead connection, captive portal, blocked domain)
   * leaves `loading` true forever — the category page in the 2026-12 audit sat
   * on six skeleton rows for as long as it was watched. Every screen that shows
   * a spinner therefore needs a clock, and this hook is where they all get one.
   */
  timeoutMs?: number;
};

/**
 * Turn a thrown value into the string a screen should show.
 *
 * The object branch matters more than it looks: Supabase does not reject with
 * `Error`, it rejects with `{ message, details, hint, code }`. Reading `.message`
 * there is the only way to see the underlying line at all, and `String({})` would
 * print "[object Object]".
 *
 * ## Why it then goes through `humanizeError`
 *
 * Reading the line and *showing* it are different questions, and this function
 * used to answer only the first. Supabase's message for a policy violation is
 * `new row violates row-level security policy for table "orders"` — useful to us,
 * meaningless and slightly alarming to a customer. `humanizeError` keeps the raw
 * text for the console and returns a sentence for the screen, and it leaves
 * genuinely specific messages ("This store is closed right now") alone.
 */
export function errorMessage(thrown: unknown): string {
  /*
   * A deadline is not a server message. "no answer in 8000 ms" is a sentence the
   * customer cannot act on, so a timeout becomes the one line that tells them
   * what to do about it.
   */
  if (thrown instanceof TimeoutError) return OFFLINE_MESSAGE;

  const raw =
    thrown instanceof Error && thrown.message
      ? thrown.message
      : typeof thrown === 'string' && thrown.trim().length > 0
        ? thrown
        : typeof thrown === 'object' && thrown !== null
          ? (thrown as { message?: unknown }).message
          : undefined;

  if (typeof raw === 'string' && raw.trim().length > 0) {
    return humanizeError(raw, 'Something went wrong. Please try again.');
  }
  return 'Something went wrong. Please try again.';
}

export function useAsyncData<T>({
  load,
  initial,
  enabled = true,
  timeoutMs = SCREEN_LOAD_TIMEOUT_MS,
}: UseAsyncDataOptions<T>): AsyncData<T> {
  const [data, setDataState] = useState<T>(initial);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);

  /**
   * Monotonic id for the newest request. A response is only allowed to write if
   * it still owns the newest id, which is what stops a slow first load from
   * overwriting a fast second one.
   */
  const seqRef = useRef(0);
  /** False once unmounted, so late responses do not touch state. */
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    if (!enabled) {
      setLoading(false);
      return;
    }

    const seq = ++seqRef.current;
    setLoading(true);
    setError(null);

    try {
      const next = await withTimeout(load(), timeoutMs);
      if (!mountedRef.current || seq !== seqRef.current) return;
      setDataState(next);
    } catch (thrown) {
      if (!mountedRef.current || seq !== seqRef.current) return;
      setError(errorMessage(thrown));
    } finally {
      if (mountedRef.current && seq === seqRef.current) setLoading(false);
    }
  }, [load, enabled, timeoutMs]);

  useEffect(() => {
    void reload();
    // `reload` already depends on `load` and `enabled`; depending on it here is
    // what makes a re-created loader (a new `userId`, say) refetch.
  }, [reload]);

  const setData = useCallback((next: T | ((prev: T) => T)) => {
    setDataState((prev) => (typeof next === 'function' ? (next as (p: T) => T)(prev) : next));
  }, []);
  const clearError = useCallback(() => setError(null), []);

  return { data, loading, error, reload, setData, clearError };
}

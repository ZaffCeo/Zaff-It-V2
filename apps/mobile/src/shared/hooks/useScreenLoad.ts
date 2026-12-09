/**
 * The loading half and the acting half of a screen, kept apart.
 *
 * ## Why this is a second hook and not more options on useAsyncData
 *
 * Six screens could not be converted to `useAsyncData` because they multiplex
 * one `errorMsg` across two unrelated failures:
 *
 *     const [errorMsg, setErrorMsg] = useState<string | null>(null);
 *
 *     // (a) the page did not load
 *     catch { setErrorMsg(t.errorGeneric); }
 *
 *     // (b) a BUTTON failed — buy, cancel, refund, pay, create
 *     catch { setErrorMsg('Payment failed'); }
 *
 * One string meant "the page is broken" and "the last tap failed" at the same
 * time, so `errorMsg !== null` could not be read as either. Converting them as
 * they were would have baked that ambiguity into the hook's API, where every
 * future screen inherits it.
 *
 * Splitting it is the fix, and it is not cosmetic: the two have different
 * lifetimes.
 *
 *   - `load.error` is owned by the loader. It is set when a read fails and
 *     cleared when `reload()` starts, because the retry supersedes it.
 *   - `action.error` is owned by the screen. It appears when the user does
 *     something and stays until they do something else — a failed refund must
 *     NOT vanish because a background refetch started.
 *
 * They render differently too. A load failure usually replaces the content
 * (skeleton → error state with retry); an action failure is a banner above or
 * below content that is otherwise fine.
 *
 * ## Contract
 *
 * `loading` is false when there is no `load` (a purely action-driven screen).
 * `reload()` never throws; `run()` rethrows nothing either — it captures into
 * `action.error` and returns `{ ok, value }` so callers can branch without a
 * try/catch on every button.
 */
import { useCallback, useState } from 'react';
import { errorMessage, useAsyncData, type AsyncData } from './useAsyncData';

export type ScreenLoad<T> = AsyncData<T> & {
  /** Error from the last action. Independent of `load.error`. */
  actionError: string | null;
  /** Clear the action error without running anything (dismissible banner). */
  clearActionError: () => void;
  /** True while an action is in flight. */
  actionBusy: boolean;
  /**
   * Run an action, capturing its failure into `actionError`.
   *
   * Returns `{ ok: true, value }` on success and `{ ok: false, value: undefined }`
   * on failure, so a caller can `if (!result.ok) return;` instead of nesting the
   * whole handler in try/catch. The thrown value is narrowed with the same rules
   * as the loader (`errorMessage`), so a Supabase `{ message }` rejection keeps
   * its text.
   */
  run: <R>(action: () => Promise<R>) => Promise<{ ok: boolean; value: R | undefined }>;
};

export type UseScreenLoadOptions<T> = {
  /** The page loader. Same rules as `useAsyncData`. */
  load?: () => Promise<T>;
  initial: T;
  /** Set false to skip the initial load (guest with no session, etc.). */
  enabled?: boolean;
};

export function useScreenLoad<T>({
  load,
  initial,
  enabled = true,
}: UseScreenLoadOptions<T>): ScreenLoad<T> {
  /**
   * A screen with no loader still needs a data container, so the hook feeds
   * `useAsyncData` a loader that resolves the initial value. That keeps one
   * state machine instead of branching into two implementations — the rules
   * about unmount and response ordering stay identical either way.
   */
  const noopLoad = useCallback(async () => initial, [initial]);
  const data = useAsyncData<T>({
    load: load ?? noopLoad,
    initial,
    enabled: load !== undefined && enabled,
  });

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const clearActionError = useCallback(() => setActionError(null), []);

  const run = useCallback(
    async <R>(action: () => Promise<R>): Promise<{ ok: boolean; value: R | undefined }> => {
      setActionBusy(true);
      setActionError(null);
      try {
        const value = await action();
        return { ok: true, value };
      } catch (thrown) {
        // Same narrowing as the loader so server messages survive.
        setActionError(errorMessage(thrown));
        return { ok: false, value: undefined };
      } finally {
        setActionBusy(false);
      }
    },
    [],
  );

  return { ...data, actionError, clearActionError, actionBusy, run };
}

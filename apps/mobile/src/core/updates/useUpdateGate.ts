/**
 * Asks the update server whether there is a newer JS bundle, at most every six hours,
 * and then *offers* it. It never reloads on its own.
 *
 * ## Why it is not `checkAutomatically`
 *
 * `expo-updates` already checks on cold start. The gap is a customer who leaves the app
 * open — during a pilot that is most of them — so the check also runs when the app comes
 * back to the foreground. The policy that decides when is `updatePolicy.ts`, which is a
 * pure function with a test; this hook is the part that cannot be tested without a device
 * and is therefore kept as small as possible.
 *
 * ## Why the download is separate from the apply
 *
 * `fetchUpdateAsync` downloads into the cache and the new bundle takes effect on the next
 * launch — unless something calls `reloadAsync`, which throws away every bit of in-memory
 * state: a half-filled cart, a checkout screen, a chat draft. So the download happens
 * quietly and the restart is a tap in Account. That is also why the row only appears when
 * the download has *finished*: an offer that does nothing yet is worse than no offer.
 *
 * ## Why the import is dynamic
 *
 * `expo-updates` is not a no-op on web — its web build reports `isEnabled === true` and
 * stubs `checkForUpdateAsync` — so the platform guard is explicit (`Platform.OS !==
 * 'web'`), and the module is imported only when that guard passes. The web bundle never
 * pays for it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';

import { shouldCheckForUpdate, type UpdateStatus } from './updatePolicy';

type UpdatesModule = typeof import('expo-updates');

export interface UpdateGate {
  status: UpdateStatus;
  /** Reload into the downloaded bundle. Only meaningful when `status === 'ready'`. */
  apply: () => void;
}

export function useUpdateGate(): UpdateGate {
  const [status, setStatus] = useState<UpdateStatus>('idle');
  const checking = useRef(false);
  const lastCheckedAt = useRef<number | null>(null);
  const mounted = useRef(true);
  const moduleRef = useRef<UpdatesModule | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /*
   * "Web cannot receive an OTA" is a *derived* fact, not a state to set.
   *
   * It was `setStatus('unavailable')` at the top of `run`, which runs inside an effect —
   * a synchronous `setState` in an effect body, which this repo's lint rule (rightly)
   * refuses. The rendered status says the same thing without a render pass that exists
   * only to be overwritten.
   */
  const unsupportedPlatform = Platform.OS === 'web';

  const run = useCallback(
    async (appState: AppStateStatus) => {
      // Nothing to do on web; the returned status already reads 'unavailable'.
      if (unsupportedPlatform) return;

      let updates: UpdatesModule;
      try {
        moduleRef.current ??= await import('expo-updates');
        updates = moduleRef.current;
      } catch {
        setStatus('unavailable');
        return;
      }

      const supported = Boolean(updates.isEnabled);
      if (
        !shouldCheckForUpdate({
          supported,
          appState: appState as never,
          now: Date.now(),
          lastCheckedAt: lastCheckedAt.current,
          checking: checking.current,
        })
      ) {
        if (!supported) setStatus('unavailable');
        return;
      }

      checking.current = true;
      setStatus((current) => (current === 'ready' ? current : 'checking'));
      try {
        const available = await updates.checkForUpdateAsync();
        lastCheckedAt.current = Date.now();
        if (!available.isAvailable) {
          if (mounted.current) setStatus('idle');
          return;
        }
        if (mounted.current) setStatus('downloading');
        await updates.fetchUpdateAsync();
        if (mounted.current) setStatus('ready');
      } catch {
        /*
         * A failed check is not an event. The installed bundle keeps working, the next
         * foreground tries again, and nothing is logged to the customer.
         */
        if (mounted.current) setStatus((current) => (current === 'ready' ? current : 'idle'));
      } finally {
        checking.current = false;
      }
    },
    [unsupportedPlatform],
  );

  useEffect(() => {
    /*
     * Scheduled, not awaited.
     *
     * The first check is deferred by a tick for two reasons: the screen that hosts this
     * hook paints before any network work starts, and a `setState` that happens
     * synchronously inside an effect body is exactly what this repo's
     * `react-hooks/set-state-in-effect` rule forbids.
     */
    const first = setTimeout(() => {
      void run((AppState.currentState ?? 'unknown') as AppStateStatus);
    }, 0);
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void run(next);
    });
    return () => {
      clearTimeout(first);
      subscription.remove();
    };
  }, [run]);

  const apply = useCallback(() => {
    void moduleRef.current?.reloadAsync().catch(() => undefined);
  }, []);

  return { status: unsupportedPlatform ? 'unavailable' : status, apply };
}

export default useUpdateGate;

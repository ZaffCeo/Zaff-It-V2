/**
 * `usePendingOrderCount` — the number on the Business tab.
 *
 * A shopkeeper opens this app to answer one question: is anything waiting on me?
 * The Business tab is one tap away from the shopping tabs, so the answer has to
 * be visible *from* the shopping side — otherwise a merchant shopping for his
 * family misses an order that has been sitting for twenty minutes.
 *
 * ## Scope
 *
 * `orders` is RLS-filtered to the stores this user owns (see the policy note in
 * `useMerchantOrders`), so this count is already "my orders" without a client
 * filter. Repeating the ownership rule here is how the two drift apart.
 *
 * ## Why a count query and not `useMerchantOrders().length`
 *
 * The feed fetches 60 full rows with joins to render a list. This runs on the
 * shopping tabs, where the console is not mounted at all, so it must be cheap:
 * `head: true` asks Postgres for a count and returns no rows.
 *
 * ## Staleness
 *
 * Refreshed on mount of the tab navigator and on an interval while the app is
 * foregrounded. Not realtime: a badge that lags a few seconds is fine, and a
 * websocket per app open is not. When the console gets a realtime connection the
 * badge can subscribe to the same channel instead.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { supabase, isSupabaseConfigured } from '@/core/api/supabase';

/**
 * Statuses a merchant still has to act on.
 *
 * `placed` needs accept/reject; `accepted`/`preparing` need the merchant to keep
 * it moving. `picked_up` and beyond belong to the rider, so they are not the
 * shopkeeper's inbox.
 */
const PENDING_STATUSES = ['placed', 'accepted', 'preparing'];

export function usePendingOrderCount(enabled: boolean): number {
  const [count, setCount] = useState(0);
  const mounted = useRef(true);
  const busy = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (!enabled || !isSupabaseConfigured() || busy.current) return;
    busy.current = true;
    try {
      const { count: rows, error } = await supabase
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .in('status', PENDING_STATUSES);
      if (!mounted.current) return;
      if (error) {
        /*
         * A badge is not worth a warning dialog. Leave the last value rather
         * than zeroing it: showing 0 because a request failed would tell a
         * shopkeeper he has nothing to do, which is worse than a stale number.
         */
        return;
      }
      setCount(rows ?? 0);
    } catch {
      /* Same reasoning: silent, keep the last count. */
    } finally {
      busy.current = false;
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setCount(0);
      return;
    }
    void refresh();
    /*
     * Refresh when the app comes back to the foreground — that is the moment a
     * shopkeeper checks his phone, and it is the only moment a stale badge can
     * actually mislead him.
     */
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    const timer = setInterval(() => void refresh(), 60_000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [enabled, refresh]);

  return count;
}

export default usePendingOrderCount;

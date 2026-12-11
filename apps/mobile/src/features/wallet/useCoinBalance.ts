/**
 * The customer's Z-Coin balance, read from the server that owns it.
 *
 * ## Why the header needed a new hook
 *
 * `get_z_coin_summary()` has existed since Wave 17 and the wallet screen calls it,
 * but the home header only showed the coin *token* — a logo where a number belongs.
 * The reference puts the balance in the pill, so the balance has to be real: this
 * reads the same RPC the wallet trusts, and shows nothing at all when it cannot.
 *
 * ## The three states, and why "0" is not one of them by default
 *
 *   loading  → `null`   the pill draws the token and no digits
 *   guest    → `null`   there is no account, so there is no balance to print
 *   loaded   → number   including a real `0`, which is a fact and gets rendered
 *
 * The distinction matters: rendering `0` while loading tells a customer with 240
 * coins that they have none, and rendering `240` for a guest is inventing money.
 */
import { useCallback, useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { useAppStore } from '@/store/useAppStore';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface CoinBalance {
  /** Spendable coins, or null while unknown / signed out. */
  balance: number | null;
  /** True only while a real read is in flight. */
  loading: boolean;
  /** Re-reads the summary; called after the wallet sheet closes. */
  refresh: () => void;
}

export function useCoinBalance(): CoinBalance {
  const userId = useAppStore((state) => state.userId);
  const [balance, setBalance] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    if (!isSupabaseConfigured() || userId === null || !UUID.test(userId)) {
      setBalance(null);
      setLoading(false);
      return () => {
        alive = false;
      };
    }

    setLoading(true);
    /*
     * A rejection handler is not decoration. Supabase resolves with `{ error }` for a
     * PostgREST failure, but it *rejects* when the request never got that far — offline,
     * a DNS failure, a thrown fetch. Without one the rejection skipped
     * `setLoading(false)` and the coin pill showed its loading state for the rest of the
     * session: no balance, no end to the spinner, no retry path. A request either
     * finishes or reports.
     */
    supabase.rpc('get_z_coin_summary').then(
      ({ data, error }) => {
        if (!alive) return;
        if (error) {
          setBalance(null);
        } else {
          const value = Number((data as { balance?: number } | null)?.balance ?? 0);
          setBalance(Number.isFinite(value) ? value : null);
        }
        setLoading(false);
      },
      () => {
        /*
         * The rejection handler is the second argument of `then`, not a `.catch`: a
         * Supabase query builder is a `PromiseLike`, so it has `then` and nothing else.
         *
         * Same end state as an API error: no number, and no spinner left running.
         */
        if (!alive) return;
        setBalance(null);
        setLoading(false);
      },
    );

    return () => {
      alive = false;
    };
  }, [userId, tick]);

  const refresh = useCallback(() => setTick((value) => value + 1), []);

  return { balance, loading, refresh };
}

/** "1,240" — grouped, because a four-digit balance is read as one number, not four. */
export function formatCoinBalance(balance: number): string {
  return balance.toLocaleString('en-IN');
}

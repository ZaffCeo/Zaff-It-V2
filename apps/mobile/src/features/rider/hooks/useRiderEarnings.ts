/**
 * The live half of `RiderEarningsScreen`.
 *
 * One read (`my_rider_earnings`) and one write (`submit_cod_deposit`), both
 * SECURITY DEFINER functions that key off `auth.uid()`. There is deliberately no
 * table access here:
 *
 *   delivery_tasks        the payout lives on the task, priced server-side
 *   rider_cod_deposits    revoked from `authenticated`; only the RPC writes it
 *
 * ## Why the deposit amount is sent, not computed
 *
 * `submit_cod_deposit` compares the amount against its own sum and rejects a
 * mismatch outright, so the client must send the exact figure. `depositCheck()`
 * derives it from the same orders the rider tapped; sending anything else would
 * fail server-side, and inventing a partial deposit is not a thing the schema
 * supports.
 */
import { useCallback, useMemo } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';
import { useScreenLoad } from '@/shared/hooks/useScreenLoad';
import {
  EMPTY_EARNINGS,
  depositCheck,
  parseRiderEarnings,
  type CodOrder,
  type DepositCheck,
  type RiderEarnings,
} from '@/features/rider/earnings-types';

export type RiderEarningsFeed = {
  earnings: RiderEarnings;
  loading: boolean;
  error: string | null;
  actionError: string | null;
  actionBusy: boolean;
  reload: () => Promise<void>;
  /** Derived from the pending orders; the screen never builds its own total. */
  checkDeposit: (selectedIds: Iterable<string>) => DepositCheck;
  /** Submits the selected COD cash. Returns true when ops now has it. */
  submitDeposit: (selectedIds: Iterable<string>) => Promise<boolean>;
};

export function useRiderEarnings(): RiderEarningsFeed {
  const feed = useScreenLoad<RiderEarnings>({
    initial: EMPTY_EARNINGS,
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) throw new Error(OFFLINE_MESSAGE);
      const { data, error } = await supabase.rpc('my_rider_earnings');
      if (error) throw new Error(error.message);
      return parseRiderEarnings(data);
    }, []),
  });

  const checkDeposit = useCallback(
    (selectedIds: Iterable<string>): DepositCheck =>
      depositCheck(feed.data.codOrders, selectedIds),
    [feed.data.codOrders],
  );

  const submitDeposit = useCallback(
    async (selectedIds: Iterable<string>): Promise<boolean> => {
      const check = depositCheck(feed.data.codOrders, selectedIds);
      /* A blocked selection never becomes a network call: the server would answer
       * with an amount mismatch, and the rider would read that as "the app is
       * broken" while holding the cash. */
      if (!check.ok) return false;

      const result = await feed.run(async () => {
        const { error } = await supabase.rpc('submit_cod_deposit', {
          p_order_ids: check.orderIds,
          p_amount_paise: check.amountPaise,
        });
        if (error) throw new Error(error.message);
      });
      if (result.ok) await feed.reload();
      return result.ok;
    },
    [feed],
  );

  return useMemo(
    () => ({
      earnings: feed.data,
      loading: feed.loading,
      error: feed.error,
      actionError: feed.actionError,
      actionBusy: feed.actionBusy,
      reload: feed.reload,
      checkDeposit,
      submitDeposit,
    }),
    [feed.data, feed.loading, feed.error, feed.actionError, feed.actionBusy, feed.reload, checkDeposit, submitDeposit],
  );
}

export type { CodOrder, RiderEarnings };

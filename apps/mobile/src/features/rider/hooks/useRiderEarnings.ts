/**
 * The live half of `RiderEarningsScreen`.
 *
 * Two reads (`my_rider_earnings`, `my_cash_position`) and one write
 * (`submit_cod_deposit`), all SECURITY DEFINER functions that key off `auth.uid()`.
 * There is deliberately no table access here:
 *
 *   delivery_tasks        the payout lives on the task, priced server-side
 *   rider_cod_deposits    revoked from `authenticated`; only the RPC writes it
 *   shield_cod_collections  the shortfall lives here; reachable only through
 *                         `my_cash_position()`.
 *
 * ## Why the cash read is allowed to fail quietly
 *
 * `my_rider_earnings` is the screen: if it fails, the rider gets an error. The cash
 * position only ever *adds* a warning line, so a failed read degrades to silence
 * rather than turning a working earnings screen into a red one. Failing loud here
 * would mean a rider holding real cash sees no amounts at all because a secondary
 * diagnostic was down.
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
  parseCashPosition,
  parseRiderEarnings,
  type CashPosition,
  type CodOrder,
  type DepositCheck,
  type RiderEarnings,
} from '@/features/rider/earnings-types';

export type RiderEarningsFeed = {
  earnings: RiderEarnings;
  /** Ops' view of the cash on the rider; `null` when the read failed. */
  cashPosition: CashPosition | null;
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

type EarningsPayload = { earnings: RiderEarnings; cashPosition: CashPosition | null };

const EMPTY_PAYLOAD: EarningsPayload = { earnings: EMPTY_EARNINGS, cashPosition: null };

export function useRiderEarnings(): RiderEarningsFeed {
  const feed = useScreenLoad<EarningsPayload>({
    initial: EMPTY_PAYLOAD,
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) throw new Error(OFFLINE_MESSAGE);
      /* Both reads go out together: the earnings read decides success, the cash
       * read is a bonus that is allowed to reject without taking the screen down. */
      const [earningsResult, cashResult] = await Promise.all([
        supabase.rpc('my_rider_earnings'),
        Promise.resolve(supabase.rpc('my_cash_position')).catch(() => null),
      ]);
      if (earningsResult.error) throw new Error(earningsResult.error.message);
      return {
        earnings: parseRiderEarnings(earningsResult.data),
        cashPosition:
          cashResult === null || cashResult.error ? null : parseCashPosition(cashResult.data),
      };
    }, []),
  });

  const checkDeposit = useCallback(
    (selectedIds: Iterable<string>): DepositCheck =>
      depositCheck(feed.data.earnings.codOrders, selectedIds),
    [feed.data.earnings.codOrders],
  );

  const submitDeposit = useCallback(
    async (selectedIds: Iterable<string>): Promise<boolean> => {
      const check = depositCheck(feed.data.earnings.codOrders, selectedIds);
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
      earnings: feed.data.earnings,
      cashPosition: feed.data.cashPosition,
      loading: feed.loading,
      error: feed.error,
      actionError: feed.actionError,
      actionBusy: feed.actionBusy,
      reload: feed.reload,
      checkDeposit,
      submitDeposit,
    }),
    [
      feed.data,
      feed.loading,
      feed.error,
      feed.actionError,
      feed.actionBusy,
      feed.reload,
      checkDeposit,
      submitDeposit,
    ],
  );
}

export type { CodOrder, RiderEarnings };

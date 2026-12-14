/**
 * The live half of the vertical queue (`set_laundry_status` / `set_medicine_status`).
 *
 * ## Why table reads and not an RPC
 *
 * Both tables already have an admin SELECT policy (`is_admin()`), and both rows are
 * small. A new "my_vertical_queue" RPC would have to re-implement paging, ordering
 * and the status list, and then drift from the tables it wraps. Reads stay under RLS;
 * every *write* goes through the RPC, because those are the functions that check the
 * transition and write the audit log.
 *
 * ## Why a failed read is loud here
 *
 * The rider-earnings screen lets its secondary read fail quietly: it only adds a
 * warning line. This queue is the opposite — an empty queue *means "nothing to do"*,
 * so a failed read that degraded to `[]` would tell the operator the verticals are
 * clear while orders rot. It throws instead, and the screen shows an error.
 */
import { useCallback, useState } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';
import { useScreenLoad } from '@/shared/hooks/useScreenLoad';
import {
  OPEN_LAUNDRY_STATUSES,
  OPEN_MEDICINE_STATUSES,
  mergeVerticalOrders,
  type VerticalKey,
  type VerticalOrder,
} from '@/features/admin/verticalOrders';

/** One row per order is all a queue entry needs; a 25-deep queue is a bad day. */
const QUEUE_LIMIT = 25;

export type VerticalQueueFeed = {
  orders: VerticalOrder[];
  loading: boolean;
  error: string | null;
  actionError: string | null;
  /** Order id currently being advanced, so its own buttons can spin. */
  busyId: string | null;
  reload: () => Promise<void>;
  /** Moves one order. Returns true when the server accepted the transition. */
  advance: (order: VerticalOrder, nextStatus: string) => Promise<boolean>;
};

const emptyList = (v: unknown): boolean => !Array.isArray(v) || v.length === 0;

export function useVerticalOrders(): VerticalQueueFeed {
  const [busyId, setBusyId] = useState<string | null>(null);
  const feed = useScreenLoad<VerticalOrder[]>({
    initial: [],
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) throw new Error(OFFLINE_MESSAGE);

      const [laundry, medicine] = await Promise.all([
        supabase
          .from('laundry_orders')
          .select('id, status, pickup_slot, item_count, price_paise, created_at')
          .in('status', [...OPEN_LAUNDRY_STATUSES])
          .order('created_at', { ascending: true })
          .limit(QUEUE_LIMIT),
        supabase
          .from('medicine_orders')
          .select('id, status, total_paise, created_at')
          .in('status', [...OPEN_MEDICINE_STATUSES])
          .order('created_at', { ascending: true })
          .limit(QUEUE_LIMIT),
      ]);

      const failure = laundry.error ?? medicine.error;
      if (failure) throw new Error(failure.message);
      if (emptyList(laundry.data) && emptyList(medicine.data)) return [];

      return mergeVerticalOrders(laundry.data, medicine.data);
    }, []),
  });

  const advance = useCallback(
    async (order: VerticalOrder, nextStatus: string): Promise<boolean> => {
      setBusyId(order.id);
      try {
        /* `rpc()` is typed against the generated function list, so the two verticals
         * are dispatched separately rather than through a widened cast: identical
         * argument names today, but the compiler should be able to say so tomorrow
         * if one of them grows a third parameter. */
        const result = await feed.run(async () => {
          const { error } =
            order.vertical === 'laundry'
              ? await supabase.rpc('set_laundry_status', {
                  p_order_id: order.id,
                  p_status: nextStatus,
                })
              : await supabase.rpc('set_medicine_status', {
                  p_order_id: order.id,
                  p_status: nextStatus,
                });
          if (error) throw new Error(error.message);
        });
        if (result.ok) await feed.reload();
        return result.ok;
      } finally {
        setBusyId(null);
      }
    },
    [feed],
  );

  return {
    orders: feed.data,
    loading: feed.loading,
    error: feed.error,
    actionError: feed.actionError,
    busyId,
    reload: feed.reload,
    advance,
  };
}

export type { VerticalKey, VerticalOrder };

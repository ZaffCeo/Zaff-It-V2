/**
 * Rider laundry board — the data half of RiderLaundryScreen (259).
 *
 * One RPC lists both halves of the board: tasks already mine, and the
 * unassigned pickup pool I can claim. Transitions go through
 * claim_laundry_task / rider_set_laundry_status — the RPCs own who may move
 * what (assignee only; pending_pickup→picked_up and out_for_delivery→
 * delivered only). A claim I lose to another rider comes back as
 * TASK_UNAVAILABLE, which callers surface as "already claimed" rather than
 * an error: the race is normal, not a failure.
 */
import { useCallback } from 'react';

import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { useScreenLoad } from '@/shared/hooks/useScreenLoad';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';

export type RiderLaundryTask = {
  orderId: string;
  status: string;
  isMine: boolean;
  pickupSlot: string;
  itemCount: number;
  pricePaise: number;
  notes: string | null;
  recipientName: string | null;
  phone: string | null;
  line1: string | null;
  landmark: string | null;
  city: string | null;
  pincode: string | null;
};

type RiderLaundryRow = {
  order_id: string;
  status: string;
  is_mine: boolean;
  pickup_slot: string;
  item_count: number | null;
  price_paise: number | null;
  notes: string | null;
  recipient_name: string | null;
  phone: string | null;
  line1: string | null;
  landmark: string | null;
  city: string | null;
  pincode: string | null;
} | null;

function mapRow(row: NonNullable<RiderLaundryRow>): RiderLaundryTask {
  return {
    orderId: row.order_id,
    status: row.status,
    isMine: row.is_mine === true,
    pickupSlot: row.pickup_slot,
    itemCount: Math.trunc(row.item_count ?? 0),
    pricePaise: Math.trunc(row.price_paise ?? 0),
    notes: row.notes,
    recipientName: row.recipient_name,
    phone: row.phone,
    line1: row.line1,
    landmark: row.landmark,
    city: row.city,
    pincode: row.pincode,
  };
}

export type RiderLaundryFeed = {
  tasks: RiderLaundryTask[];
  loading: boolean;
  error: string | null;
  actionError: string | null;
  busy: boolean;
  reload: () => Promise<void>;
  clearActionError: () => void;
  claim: (orderId: string) => Promise<'ok' | 'taken' | 'error'>;
  markStatus: (orderId: string, status: 'picked_up' | 'delivered') => Promise<boolean>;
};

export function useRiderLaundryTasks(): RiderLaundryFeed {
  const feed = useScreenLoad<RiderLaundryTask[]>({
    initial: [],
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) {
        throw new Error(OFFLINE_MESSAGE);
      }
      const { data, error } = await supabase.rpc('list_laundry_tasks');
      if (error) throw error;
      return ((data ?? []) as RiderLaundryRow[])
        .filter((row): row is NonNullable<RiderLaundryRow> => row !== null)
        .map(mapRow);
    }, []),
  });

  const claim = useCallback(
    async (orderId: string): Promise<'ok' | 'taken' | 'error'> => {
      // Capture the outcome inside the action: feed.actionError is React
      // state and has not necessarily flushed by the time run() resolves.
      // A holder object, not a let — TS narrows a captured let back to its
      // initializer at the comparison below.
      const holder: { outcome: 'ok' | 'taken' | 'error' } = { outcome: 'error' };
      const result = await feed.run(async () => {
        const { error } = await supabase.rpc('claim_laundry_task', { p_order_id: orderId });
        if (error) {
          holder.outcome = error.message.includes('TASK_UNAVAILABLE') ? 'taken' : 'error';
          throw error;
        }
        holder.outcome = 'ok';
      });
      await feed.reload();
      if (!result.ok && holder.outcome === 'taken') {
        // The pool refreshed without us — a normal race outcome, explained
        // by the screen, not a raw server banner.
        feed.clearActionError();
      }
      return result.ok ? 'ok' : holder.outcome;
    },
    [feed],
  );

  const markStatus = useCallback(
    async (orderId: string, status: 'picked_up' | 'delivered'): Promise<boolean> => {
      const result = await feed.run(async () => {
        const { error } = await supabase.rpc('rider_set_laundry_status', {
          p_order_id: orderId,
          p_status: status,
        });
        if (error) throw error;
      });
      if (!result.ok) return false;
      await feed.reload();
      return true;
    },
    [feed],
  );

  return {
    tasks: feed.data ?? [],
    loading: feed.loading,
    error: feed.error,
    actionError: feed.actionError,
    busy: feed.actionBusy,
    reload: feed.reload,
    clearActionError: feed.clearActionError,
    claim,
    markStatus,
  };
}

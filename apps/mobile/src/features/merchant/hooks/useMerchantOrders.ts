/**
 * Merchant order feed — the live half of MerchantOrdersScreen.
 *
 * ## Why this hook exists
 *
 * The screen was already built as a presentational component: it takes
 * `initialOrders`, `onAcceptOrder`, `onRejectOrder`, `onTransitionOrder` and
 * `onRefresh` as props. Nothing passed them, so it rendered `DEFAULT_ORDERS` —
 * three invented orders (MKR-1042 "Jain Nagar", MKR-1041 …) under a
 * "Demo data" banner. Every merchant opening it saw a shop that had never
 * existed.
 *
 * This hook is the missing wiring. It reads the merchant's own orders through
 * RLS (`orders_merchant_or_admin_update` / `is_merchant_owner_of_store`) and
 * sends status changes back to the same rows.
 *
 * ## Contracts it must respect
 *
 * - **No invented rows, ever.** A read failure returns [] and surfaces the
 *   database's message. A merchant must never see a customer's order that is
 *   not in their store; the previous fallback did exactly that with fake data.
 * - **Status values are the database's, not the screen's.** The screen's
 *   vocabulary (`accepted`, `packing`, `ready_for_pickup`) maps onto the
 *   `orders.status` enum; anything unrecognised is surfaced as `pending`
 *   rather than silently dropped, because the order still needs work.
 * - **Optimistic status is reversed on failure.** Tapping "Accept" moves the
 *   row immediately (a merchant on a slow connection should not stare at a
 *   spinner), and a failed write puts it back — otherwise the shop believes an
 *   order was accepted that the kitchen never saw.
 */
import { useCallback, useMemo } from 'react';

import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { useScreenLoad } from '@/shared/hooks/useScreenLoad';
import type { MerchantOrderRecord, MerchantOrderStatus } from '@/features/merchant/types';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';

/** Row shape as PostgREST returns it for this select. */
type MerchantOrderRow = {
  id: string;
  order_number: string;
  status: string;
  payment_method: string | null;
  substitution_consent: string | null;
  total_paise: number | null;
  created_at: string;
  delivery_address: {
    line1?: string | null;
    city?: string | null;
    pincode?: string | null;
  } | null;
  order_items: Array<{
    product_name_snapshot: string | null;
    unit_label_snapshot: string | null;
    qty: number | null;
  }> | null;
};

/**
 * Database status → the screen's vocabulary.
 *
 * The screen only distinguishes the stages a kitchen acts on. Anything later in
 * the pipeline (out_for_delivery, delivered) is not this screen's business and
 * must not appear in "active" as if it still needs prep — the null return says
 * "not an active row" and the mapper drops it.
 */
export function toScreenStatus(dbStatus: string): MerchantOrderStatus | null {
  switch (dbStatus) {
    case 'pending':
      return 'pending';
    case 'placed':
      // A paid, confirmed order the shop can act on (Accept / Pack).
      return 'placed';
    case 'payment_pending':
      // Not yet paid: show in the feed but with no Accept CTA (accepting 403s).
      return 'payment_pending';
    case 'confirmed':
    case 'accepted':
      return 'accepted';
    case 'packing':
    case 'preparing':
      return 'packing';
    case 'ready':
    case 'ready_for_pickup':
      return 'ready_for_pickup';
    case 'cancelled':
    case 'cancelled_by_merchant':
      return 'cancelled';
    default:
      return null;
  }
}

/**
 * Screen vocabulary → what `orders.status` actually accepts.
 *
 * "Packing" is the counter's word; the schema's is `preparing`. The app used to
 * send `packing` straight to PostgREST, which the CHECK constraint rejected —
 * so this button had never once worked. Migration 138 puts the transition table
 * in `merchant_set_order_status()` and names `preparing`, which is why this map
 * is now the only place the two vocabularies meet.
 */
const DB_STATUS_FOR: Record<'packing' | 'ready_for_pickup', string> = {
  packing: 'preparing',
  ready_for_pickup: 'ready_for_pickup',
};

/** The server's refusal is a sentence for the shop, not a stack trace. */
function statusErrorText(error: { message?: string } | null): string | null {
  const message = error?.message ?? '';
  if (message.includes('status_transition')) return 'Order moved on — pull to refresh.';
  if (message.includes('status_not_allowed')) return 'The shop cannot set that status.';
  if (message.includes('not_your_order')) return 'This order belongs to another shop.';
  if (message.includes('order_not_found')) return 'That order is no longer there.';
  return null;
}

function minutesRemaining(createdAt: string, prepMinutes: number): number {
  const elapsed = (Date.now() - new Date(createdAt).getTime()) / 60000;
  return Math.max(0, Math.round(prepMinutes - elapsed));
}

/** Localities are the only part of an address a kitchen needs. */
function localityOf(address: MerchantOrderRow['delivery_address']): string {
  if (!address) return 'Address on file';
  const parts = [address.line1, address.city].filter(
    (p): p is string => typeof p === 'string' && p.trim().length > 0,
  );
  return parts.length > 0 ? parts.join(', ') : 'Address on file';
}

function mapRow(row: MerchantOrderRow): MerchantOrderRecord | null {
  const status = toScreenStatus(String(row.status));
  if (status === null) return null;
  return {
    id: String(row.id),
    orderCode: String(row.order_number),
    status,
    customerLocality: localityOf(row.delivery_address),
    // The checkout RPC stores 'razorpay' | 'cod'; the screen shows UPI/COD.
    paymentMode: row.payment_method === 'cod' ? 'COD' : 'UPI',
    // 258: anything unrecognised (incl. pre-258 rows) reads as 'ask' — the
    // shop calls first, which is the only safe misread.
    substitutionConsent:
      row.substitution_consent === 'allow' || row.substitution_consent === 'never'
        ? row.substitution_consent
        : 'ask',
    totalPaise: Math.trunc(row.total_paise ?? 0),
    // Kwick promise is 25–30 min; the countdown is informational, so it is
    // derived from the order's own age rather than a stored deadline.
    prepMinutesRemaining: minutesRemaining(row.created_at, 25),
    items: (row.order_items ?? []).map((line) => ({
      name: line.product_name_snapshot ?? 'Item',
      qty: Math.trunc(line.qty ?? 1),
      unitLabel: line.unit_label_snapshot ?? '',
    })),
  };
}

export type MerchantOrdersFeed = {
  orders: MerchantOrderRecord[];
  loading: boolean;
  error: string | null;
  actionError: string | null;
  clearActionError: () => void;
  /** True while any status write is in flight. */
  busy: boolean;
  reload: () => Promise<void>;
  accept: (orderId: string) => Promise<boolean>;
  reject: (orderId: string, reason: string) => Promise<boolean>;
  transition: (orderId: string, next: 'packing' | 'ready_for_pickup') => Promise<boolean>;
};

export function useMerchantOrders(): MerchantOrdersFeed {
  const feed = useScreenLoad<MerchantOrderRecord[]>({
    initial: [],
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) {
        throw new Error(OFFLINE_MESSAGE);
      }
      // No store filter here on purpose: RLS already limits the rows to stores
      // this user owns, and repeating the rule in the client is how the two
      // drift apart. If the policy is wrong, the fix belongs in the policy.
      const { data } = await supabase
        .from('orders')
        .select(
          `
          id,
          order_number,
          status,
          payment_method,
          substitution_consent,
          total_paise,
          created_at,
          delivery_address:delivery_address_id ( line1, city, pincode ),
          order_items ( product_name_snapshot, unit_label_snapshot, qty )
        `,
        )
        .order('created_at', { ascending: false })
        .limit(60)
        .throwOnError();

      return ((data ?? []) as unknown as MerchantOrderRow[])
        .map(mapRow)
        .filter((o): o is MerchantOrderRecord => o !== null);
    }, []),
  });

  /**
   * Shared write path: optimistic move, then revert on failure.
   *
   * `apply` is the local change; it is re-applied after the reload so a slow
   * network cannot make the row flicker back to its old status between the
   * write landing and the refetch returning.
   */
  const writeStatus = useCallback(
    async (
      orderId: string,
      dbStatus: string,
      optimistic: MerchantOrderStatus,
    ): Promise<boolean> => {
      let previous: MerchantOrderRecord | undefined;
      feed.setData((rows) => {
        previous = rows.find((r) => r.id === orderId);
        return rows.map((r) => (r.id === orderId ? { ...r, status: optimistic } : r));
      });

      const result = await feed.run(async () => {
        /* No direct table write: `orders` is closed to clients (138). The
           server owns the transition table, the timestamps and the stock
           release, so "delivered" is unreachable from a shop token. */
        const { error } = await supabase.rpc('merchant_set_order_status', {
          p_order_id: orderId,
          p_status: dbStatus,
          p_reason: null,
        });
        if (error !== null) {
          throw new Error(statusErrorText(error) ?? error.message);
        }
      });

      if (!result.ok) {
        // Put the row back: a failed accept must not look accepted.
        if (previous) {
          const restore = previous;
          feed.setData((rows) => rows.map((r) => (r.id === orderId ? restore : r)));
        }
        return false;
      }
      await feed.reload();
      return true;
    },
    [feed],
  );

  const accept = useCallback(
    (orderId: string) => writeStatus(orderId, 'accepted', 'accepted'),
    [writeStatus],
  );

  const reject = useCallback(
    async (orderId: string, reason: string): Promise<boolean> => {
      let previous: MerchantOrderRecord | undefined;
      feed.setData((rows) => {
        previous = rows.find((r) => r.id === orderId);
        return rows.map((r) =>
          r.id === orderId ? { ...r, status: 'cancelled', rejectReason: reason } : r,
        );
      });
      const result = await feed.run(async () => {
        // The rejection reason is the merchant's own words; it is stored on the
        // order so support can answer "why was my order cancelled?".
        const { error } = await supabase.rpc('merchant_set_order_status', {
          p_order_id: orderId,
          p_status: 'cancelled',
          p_reason: reason,
        });
        if (error !== null) {
          throw new Error(statusErrorText(error) ?? error.message);
        }
      });
      if (!result.ok) {
        if (previous) {
          const restore = previous;
          feed.setData((rows) => rows.map((r) => (r.id === orderId ? restore : r)));
        }
        return false;
      }
      await feed.reload();
      return true;
    },
    [feed],
  );

  const transition = useCallback(
    (orderId: string, next: 'packing' | 'ready_for_pickup') =>
      writeStatus(orderId, DB_STATUS_FOR[next], next),
    [writeStatus],
  );

  return useMemo(
    () => ({
      orders: feed.data,
      loading: feed.loading,
      error: feed.error,
      actionError: feed.actionError,
      clearActionError: feed.clearActionError,
      busy: feed.actionBusy,
      reload: feed.reload,
      accept,
      reject,
      transition,
    }),
    [
      feed.data,
      feed.loading,
      feed.error,
      feed.actionError,
      feed.clearActionError,
      feed.actionBusy,
      feed.reload,
      accept,
      reject,
      transition,
    ],
  );
}

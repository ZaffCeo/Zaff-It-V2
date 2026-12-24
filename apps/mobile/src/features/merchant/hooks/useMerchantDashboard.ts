/**
 * Merchant dashboard — the live half of MerchantDashboardScreen.
 *
 * The screen showed `DEFAULT_METRICS`: 42 orders today, ₹18,452.50 revenue,
 * ₹12,100 UPI / ₹6,352.50 COD, "Makrana Supermart & Kirana · Station Road",
 * 08:42 on a prep SLA timer, and an open/closed switch that was "local too"
 * per its own banner. Every number was invented, and a shop owner opening the
 * app to check the day had no way to tell.
 *
 * ## Where each number comes from
 *
 *   storeName / locality / isOpen   stores row (RLS: owner or active)
 *   today_orders / revenue / avg    get_merchant_daily_insights()
 *   pending / packing / dispatched  orders, grouped by status, today
 *   UPI vs COD                      orders, grouped by payment_method, today
 *   SLA countdown                   oldest un-packed order's age vs 12 min
 *
 * ## Why the status counts are computed here and not in the RPC
 *
 * `get_merchant_daily_insights` returns revenue, top products, low stock and
 * unsold items — it does not break the day down by status or payment method.
 * Adding those to the RPC would mean a migration for a presentation concern;
 * the same counts come from one grouped read of rows the merchant already has
 * RLS access to. If this grows past a handful of aggregates, the projection
 * belongs in SQL instead — this hook is deliberately the smallest version that
 * is honest.
 */
import { useCallback, useMemo } from 'react';

import { istStartOfDayIso } from '@zaff-it/shared/time';

import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { useScreenLoad } from '@/shared/hooks/useScreenLoad';
import type { MerchantDashboardMetrics } from '@/features/merchant/types';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';
import {
  buildMetrics,
  EMPTY_METRICS,
  type DayOrderRow,
  type Insights,
  type StoreRow,
} from '../merchantDashboardMetrics';

export type MerchantDashboardFeed = {
  metrics: MerchantDashboardMetrics;
  loading: boolean;
  error: string | null;
  actionError: string | null;
  reload: () => Promise<void>;
  toggleStore: (nextOpen: boolean) => Promise<boolean>;
};

export function useMerchantDashboard(): MerchantDashboardFeed {
  const feed = useScreenLoad<MerchantDashboardMetrics>({
    initial: EMPTY_METRICS,
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) {
        throw new Error(OFFLINE_MESSAGE);
      }

      // The caller's OWN stores, resolved through their merchant rows. The
      // old discovery scanned the first 20 ACTIVE stores (RLS lets any signed
      // -in user read those) and probed each with the insights RPC — an owner
      // whose shop ranked past the first 20 saw an empty dashboard (row 36).
      const { data: sess } = await supabase.auth.getSession();
      const uid = sess.session?.user?.id;
      if (!uid) return EMPTY_METRICS;
      const { data: merchantRows } = await supabase
        .from('merchants')
        .select('id')
        .eq('owner_user_id', uid)
        .throwOnError();
      const merchantIds = ((merchantRows ?? []) as { id: string }[]).map((m) => m.id);
      if (merchantIds.length === 0) return EMPTY_METRICS;

      const { data: stores } = await supabase
        .from('stores')
        .select('id, name, address_line1, city, is_open')
        .in('merchant_id', merchantIds)
        .throwOnError();

      const candidates = (stores ?? []) as unknown as StoreRow[];
      if (candidates.length === 0) {
        return EMPTY_METRICS;
      }

      let store: StoreRow | null = null;
      let insights: Insights = {};
      for (const c of candidates) {
        const { data, error } = await supabase.rpc('get_merchant_daily_insights', {
          p_store_id: c.id,
        });
        if (error === null) {
          store = c;
          insights = (data ?? {}) as Insights;
          break;
        }
      }
      if (store === null) {
        // No owned store: a freshly approved merchant before their first store
        // row, or a data problem. Either way it is not an error the shop can
        // act on by retrying, so show the empty shell instead of a red banner.
        return EMPTY_METRICS;
      }

      // "Today" is the IST business day (shared/time), not the device's
      // midnight — on a UTC-configured client setHours(0,0,0,0) started the
      // day at 05:30 IST and filed the morning under yesterday (row 36).
      const dayStartIso = istStartOfDayIso();

      const { data: orders } = await supabase
        .from('orders')
        .select('status, payment_method, total_paise, placed_at')
        .eq('store_id', store.id)
        .gte('placed_at', dayStartIso)
        .limit(500)
        .throwOnError();

      const locality = [store.address_line1, store.city]
        .filter((p): p is string => typeof p === 'string' && p.length > 0)
        .join(', ');

      return buildMetrics(store, insights, (orders ?? []) as unknown as DayOrderRow[], locality);
    }, []),
  });

  const toggleStore = useCallback(
    async (nextOpen: boolean): Promise<boolean> => {
      const storeId = feed.data.storeId;
      if (storeId === '') return false;
      const previous = feed.data.isOpen;
      feed.setData((m) => ({ ...m, isOpen: nextOpen }));
      const result = await feed.run(async () => {
        await supabase
          .from('stores')
          .update({ is_open: nextOpen })
          .eq('id', storeId)
          .throwOnError();
      });
      if (!result.ok) {
        feed.setData((m) => ({ ...m, isOpen: previous }));
        return false;
      }
      return true;
    },
    [feed],
  );

  return useMemo(
    () => ({
      metrics: feed.data,
      loading: feed.loading,
      error: feed.error,
      actionError: feed.actionError,
      reload: feed.reload,
      toggleStore,
    }),
    [feed.data, feed.loading, feed.error, feed.actionError, feed.reload, toggleStore],
  );
}

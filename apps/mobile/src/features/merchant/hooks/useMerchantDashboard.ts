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

import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { useScreenLoad } from '@/shared/hooks/useScreenLoad';
import type { MerchantDashboardMetrics } from '@/features/merchant/types';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';

type StoreRow = {
  id: string;
  name: string | null;
  address_line1: string | null;
  is_open: boolean | null;
  city: string | null;
};

type DayOrderRow = {
  status: string;
  payment_method: string | null;
  total_paise: number | null;
  placed_at: string;
};

type Insights = {
  today_orders?: number;
  today_revenue_paise?: number;
  avg_order_paise?: number;
};

/** Statuses that no longer need kitchen attention. */
const TERMINAL = new Set(['delivered', 'cancelled', 'rejected', 'refunded']);

/** 12 minutes is the Kwick prep promise; the countdown is measured against it. */
const TARGET_PREP_MINUTES = 12;

const EMPTY_METRICS: MerchantDashboardMetrics = {
  storeId: '',
  storeName: 'Your store',
  locality: '',
  isOpen: false,
  todayOrdersTotal: 0,
  pendingOrdersCount: 0,
  packingOrdersCount: 0,
  dispatchedOrdersCount: 0,
  deliveredOrdersCount: 0,
  todayRevenuePaise: 0,
  upiRevenuePaise: 0,
  codRevenuePaise: 0,
  activeSlaSecondsRemaining: 0,
  targetPrepMinutes: TARGET_PREP_MINUTES,
  dynamicEtaMin: 22,
  dynamicEtaMax: 28,
  lastUpdatedLabel: 'Never',
};

function buildMetrics(
  store: StoreRow,
  insights: Insights,
  dayOrders: DayOrderRow[],
  addresses: string,
): MerchantDashboardMetrics {
  const counts = { pending: 0, packing: 0, dispatched: 0, delivered: 0 };
  let upi = 0;
  let cod = 0;
  let oldestUnpackedMs: number | null = null;

  for (const o of dayOrders) {
    if (TERMINAL.has(o.status)) {
      if (o.status === 'delivered') counts.delivered += 1;
    } else if (
      o.status === 'pending' ||
      o.status === 'confirmed' ||
      o.status === 'payment_pending'
    ) {
      counts.pending += 1;
    } else if (o.status === 'packing' || o.status === 'preparing') {
      counts.packing += 1;
    } else {
      counts.dispatched += 1;
    }

    const paise = Math.trunc(o.total_paise ?? 0);
    if (o.payment_method === 'cod') cod += paise;
    else upi += paise;

    // The SLA clock is the age of the oldest order that is still waiting to be
    // packed. Using the *newest* order (or an average) would show a healthy
    // timer while one order quietly rotted past its promise.
    if (!TERMINAL.has(o.status) && o.status !== 'packing') {
      const age = Date.now() - new Date(o.placed_at).getTime();
      if (oldestUnpackedMs === null || age > oldestUnpackedMs) oldestUnpackedMs = age;
    }
  }

  const slaRemaining =
    oldestUnpackedMs === null
      ? TARGET_PREP_MINUTES * 60
      : Math.max(0, TARGET_PREP_MINUTES * 60 - Math.floor(oldestUnpackedMs / 1000));

  const deliveredOrTerminal = dayOrders.length;

  return {
    storeId: store.id,
    storeName: store.name ?? 'Your store',
    locality: addresses,
    isOpen: store.is_open ?? false,
    todayOrdersTotal: Math.trunc(insights.today_orders ?? deliveredOrTerminal),
    pendingOrdersCount: counts.pending,
    packingOrdersCount: counts.packing,
    dispatchedOrdersCount: counts.dispatched,
    deliveredOrdersCount: counts.delivered,
    todayRevenuePaise: Math.trunc(insights.today_revenue_paise ?? upi + cod),
    upiRevenuePaise: upi,
    codRevenuePaise: cod,
    activeSlaSecondsRemaining: slaRemaining,
    targetPrepMinutes: TARGET_PREP_MINUTES,
    dynamicEtaMin: 22,
    dynamicEtaMax: 28,
    lastUpdatedLabel: 'Just now',
  };
}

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

      // A merchant owns exactly one store in this product (registration creates
      // one). RLS returns only stores they own, plus every active store — so
      // the owner-scoped RPC below is what proves which one is *theirs*:
      // get_merchant_daily_insights raises NOT_AUTHORIZED for anybody else.
      const { data: stores } = await supabase
        .from('stores')
        .select('id, name, address_line1, city, is_open')
        .eq('is_active', true)
        .limit(20)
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

      const dayStart = new Date();
      dayStart.setHours(0, 0, 0, 0);

      const { data: orders } = await supabase
        .from('orders')
        .select('status, payment_method, total_paise, placed_at')
        .eq('store_id', store.id)
        .gte('placed_at', dayStart.toISOString())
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

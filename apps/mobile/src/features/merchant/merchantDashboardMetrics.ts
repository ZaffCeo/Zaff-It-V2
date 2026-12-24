/**
 * Merchant "Shop Today" metrics (pure) — extracted from `useMerchantDashboard`
 * so the status bucketing can be regression-tested without mounting a hook
 * (`apps/mobile/__tests__/merchant-dashboard-metrics.test.ts`).
 *
 * Row 36 (docs/BUG_SCAN_2026-12-22.md): the bucket mapping had no 'placed',
 * so every brand-new order fell into the final else and was counted as
 * DISPATCHED. Unknown future statuses now bucket as PENDING (awaiting
 * attention), never as dispatched.
 */
import type { MerchantDashboardMetrics } from './types';

export type StoreRow = {
  id: string;
  name: string | null;
  address_line1: string | null;
  is_open: boolean | null;
  city: string | null;
};

export type DayOrderRow = {
  status: string;
  payment_method: string | null;
  total_paise: number | null;
  placed_at: string;
};

export type Insights = {
  today_orders?: number;
  today_revenue_paise?: number;
  avg_order_paise?: number;
};

/** Statuses that no longer need kitchen attention. */
const TERMINAL = new Set(['delivered', 'cancelled', 'rejected', 'refunded']);

/**
 * Kitchen buckets in the real orders.status vocabulary (138). Row 36: the old
 * mapping had no 'placed', so every brand-new order fell into the final else
 * and was counted as DISPATCHED, and 'packing' (which never occurs) was the
 * only packing word.
 */
const PENDING = new Set(['created', 'payment_pending', 'placed', 'pending', 'confirmed']);
const PACKING = new Set(['accepted', 'preparing', 'packing']);
const DISPATCHED = new Set([
  'ready',
  'ready_for_pickup',
  'rider_assigned',
  'picked_up',
  'out_for_delivery',
]);

/** 12 minutes is the Kwick prep promise; the countdown is measured against it. */
const TARGET_PREP_MINUTES = 12;

export const EMPTY_METRICS: MerchantDashboardMetrics = {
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

export function buildMetrics(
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
    } else if (PENDING.has(o.status)) {
      counts.pending += 1;
    } else if (PACKING.has(o.status)) {
      counts.packing += 1;
    } else if (DISPATCHED.has(o.status)) {
      counts.dispatched += 1;
    } else {
      // Unknown future status: awaiting attention is the safe bucket — never
      // present it as already dispatched.
      counts.pending += 1;
    }

    const paise = Math.trunc(o.total_paise ?? 0);
    if (o.payment_method === 'cod') cod += paise;
    else upi += paise;

    // The SLA clock is the age of the oldest order that is still waiting to be
    // packed. Using the *newest* order (or an average) would show a healthy
    // timer while one order quietly rotted past its promise.
    if (!TERMINAL.has(o.status) && !PACKING.has(o.status)) {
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

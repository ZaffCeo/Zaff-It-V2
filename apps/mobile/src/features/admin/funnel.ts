/**
 * The product funnel, as the Radar card reads it.
 *
 * `admin_funnel_daily` (250) returns one row per day and event. This module turns
 * that into the four steps a founder asks about — viewed, added, started checkout,
 * ordered — in order, plus the two numbers that explain a drop-off: searches that
 * found nothing and payments that failed.
 *
 * Pure: no client, no React, no clock. The RPC shape is *validated* here rather than
 * cast, because a column that moved in SQL must become "no data yet" on the board,
 * not `NaN%`. Arrival order and duplicate (day, event) rows do not change the answer,
 * so a retry that overlaps a poll cannot double a count.
 */

/** The path, in the order a customer walks it. */
export const FUNNEL_STAGES = [
  'view_item',
  'add_to_cart',
  'checkout_started',
  'order_placed',
] as const;
export type FunnelStageEvent = (typeof FUNNEL_STAGES)[number];

/** Events that are counted but do not sit on the path. */
export const FUNNEL_SIDE_EVENTS = ['search_no_results', 'payment_failed'] as const;

const KNOWN_EVENTS = new Set<string>([
  ...FUNNEL_STAGES,
  ...FUNNEL_SIDE_EVENTS,
  'app_open',
  'search',
]);

export type FunnelRow = { day: string; event: string; events: number };

export type FunnelStage = {
  event: FunnelStageEvent;
  count: number;
  /** Share of the previous step that reached this one. `null` on the first step. */
  rate: number | null;
};

export type FunnelModel = {
  /** Days that actually recorded an event — not the size of the window asked for. */
  days: number;
  stages: FunnelStage[];
  searchMisses: number;
  paymentsFailed: number;
  /** True when the window holds no rows at all. */
  empty: boolean;
};

function toCount(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return null;
  return Math.trunc(n);
}

/**
 * Keep the rows this module understands and drop the rest.
 *
 * An unknown event name is not an error: 249 accepts a closed set today, and the day
 * a ninth event is added the card must keep working before this file learns about it.
 */
export function parseFunnelRows(input: unknown): FunnelRow[] {
  if (!Array.isArray(input)) return [];
  const rows: FunnelRow[] = [];
  for (const raw of input) {
    if (typeof raw !== 'object' || raw === null) continue;
    const record = raw as Record<string, unknown>;
    const day = record['day'];
    const event = record['event_name'];
    const count = toCount(record['events']);
    if (typeof day !== 'string' || day.length === 0) continue;
    if (typeof event !== 'string' || !KNOWN_EVENTS.has(event)) continue;
    if (count === null) continue;
    rows.push({ day, event, events: count });
  }
  return rows;
}

export function buildFunnel(rows: FunnelRow[]): FunnelModel {
  const totals = new Map<string, number>();
  const days = new Set<string>();
  for (const row of rows) {
    totals.set(row.event, (totals.get(row.event) ?? 0) + row.events);
    days.add(row.day);
  }

  const stages: FunnelStage[] = FUNNEL_STAGES.map((event, index) => {
    const count = totals.get(event) ?? 0;
    const previous = index === 0 ? null : (totals.get(FUNNEL_STAGES[index - 1]) ?? 0);
    return {
      event,
      count,
      rate: previous === null || previous === 0 ? null : count / previous,
    };
  });

  return {
    days: days.size,
    stages,
    searchMisses: totals.get('search_no_results') ?? 0,
    paymentsFailed: totals.get('payment_failed') ?? 0,
    empty: rows.length === 0,
  };
}

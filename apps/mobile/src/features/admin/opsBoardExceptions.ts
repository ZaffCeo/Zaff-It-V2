/**
 * Ops-board exception derivation (pure) — extracted from `useOpsBoard` so the
 * alarm rules can be regression-tested without mounting a hook
 * (`apps/mobile/__tests__/admin-ops-exceptions.test.ts`).
 *
 * Row 35 (docs/BUG_SCAN_2026-12-22.md): this builder used to check
 * 'pending'/'confirmed'/'packing' — statuses orders never carry (the real
 * vocabulary is 138's: 'placed', 'accepted', 'preparing', ...) — so the
 * late-order alarm never fired, and it read the rider off delivery_tasks[0],
 * reporting "no rider" whenever the first task row was an old unassigned one.
 */
import type { OrderExceptionItem } from './types';

const EXC_PREFIX_RE =
  /^(?:sla|rider|cod)_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export function extractOrderIdFromException(exceptionId: string): string | null {
  const match = EXC_PREFIX_RE.exec(exceptionId);
  return match ? match[1] : null;
}

/** The Kwick promise; an order older than this and still unstarted is an incident. */
const PREP_PROMISE_MINUTES = 12;
/** An order with no rider after this long is an incident, not a queue entry. */
const RIDER_GRACE_MINUTES = 6;

export type OpsOrderRow = {
  id: string;
  order_number: string | null;
  status: string;
  payment_method: string | null;
  total_paise: number | null;
  placed_at: string;
  delivery_address: { line1?: string | null; city?: string | null } | null;
  delivery_tasks: Array<{ id: string; rider_id: string | null }> | null;
};

function minutesSince(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
}

function localityOf(address: OpsOrderRow['delivery_address']): string {
  const parts = [address?.line1, address?.city].filter(
    (p): p is string => typeof p === 'string' && p.length > 0,
  );
  return parts.length > 0 ? parts.join(', ') : 'Address on file';
}

export function buildExceptions(rows: OpsOrderRow[]): OrderExceptionItem[] {
  const out: OrderExceptionItem[] = [];
  for (const o of rows) {
    const age = minutesSince(o.placed_at);
    // Any task with a rider counts — the first task row may be an old
    // unassigned/cancelled one while a later task carries the rider, and
    // reading [0] reported "no rider" for orders that had one (row 35).
    const rider = o.delivery_tasks?.find((t) => t.rider_id != null)?.rider_id ?? null;
    const code = o.order_number ?? '—';

    // Real orders.status vocabulary (138): a paid order awaiting the shop is
    // 'placed' — 'pending'/'confirmed' never occur, so the alarm never fired.
    if (o.status === 'placed') {
      if (age >= PREP_PROMISE_MINUTES) {
        out.push({
          id: `sla_${o.id}`,
          orderCode: code,
          type: 'SLA_BREACH',
          severity: age >= PREP_PROMISE_MINUTES * 2 ? 'critical' : 'warning',
          locality: localityOf(o.delivery_address),
          elapsedMinutes: age,
          summary: `Still unaccepted ${age}m after ordering — prep promise is ${PREP_PROMISE_MINUTES}m.`,
        });
      }
    }

    if (
      rider === null &&
      (o.status === 'accepted' || o.status === 'preparing' || o.status === 'ready_for_pickup') &&
      age >= RIDER_GRACE_MINUTES
    ) {
      out.push({
        id: `rider_${o.id}`,
        orderCode: code,
        type: 'RIDER_UNASSIGNED',
        severity: age >= RIDER_GRACE_MINUTES * 3 ? 'critical' : 'warning',
        locality: localityOf(o.delivery_address),
        elapsedMinutes: age,
        summary: 'Prepared but no rider on the task — dispatch has not filled it.',
      });
    }
  }
  // Most urgent first: the operator's eye should land on the oldest problem.
  return out.sort((a, b) => b.elapsedMinutes - a.elapsedMinutes);
}

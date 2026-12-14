/**
 * Vertical fulfilment — the vocabulary for the laundry and medicine queues.
 *
 * ## Why this file exists
 *
 * `set_laundry_status` (036) and `set_medicine_status` (069) were callable and
 * documented, and nothing in the app ever called them. A customer could order a
 * wash-and-fold or a strip of pills, watch it sit at `pending_pickup` forever, and
 * the ops console had no idea the order existed. The backend could move a vertical
 * order; the product could not.
 *
 * ## The two transitions are not the same shape
 *
 * Laundry is a straight line with one branch: `pending_pickup → picked_up → in_wash
 * → out_for_delivery → delivered`. The RPC accepts any of the last four from any
 * state, but the *honest* next step is the next one in the line, so that is all this
 * offers. An admin also cannot cancel a laundry order — there is no server path for
 * it (`cancel_laundry_order` is the customer's, before pickup) — so the queue never
 * pretends to offer one.
 *
 * Medicine is a tree, and the server enumerates it: `placed` can go to `confirmed`,
 * `rejected` or `cancelled`; `confirmed` to `packed` or `cancelled`; `packed` to
 * `picked_up` or `cancelled`. `rejected` exists because a Schedule H prescription can
 * genuinely be missing, and that decision belongs to a pharmacist, not to a customer
 * tapping "no". The options below are copied from that CASE, not invented; a wrong
 * one is refused server-side with `invalid_transition`, which is the right place for
 * the authority to live.
 */
export type VerticalKey = 'laundry' | 'medicine';

export type VerticalOrder = {
  id: string;
  vertical: VerticalKey;
  status: string;
  createdAt: string;
  /** What the customer owes, in paise, as the row priced it. */
  amountPaise: number;
  /** Pieces for laundry, lines for medicine. 0 when the row lacks the column. */
  itemCount: number;
  /** Laundry pickup slot; medicine has none. */
  slot: string | null;
};

export type NextStepKind = 'advance' | 'reject' | 'cancel';

export type NextStep = { status: string; kind: NextStepKind };

/** Every status a row can be in and still need a human. */
export const OPEN_LAUNDRY_STATUSES = [
  'pending_pickup',
  'picked_up',
  'in_wash',
  'out_for_delivery',
] as const;

export const OPEN_MEDICINE_STATUSES = [
  'placed',
  'confirmed',
  'packed',
  'picked_up',
  'out_for_delivery',
] as const;

const STATUS_LABELS: Record<VerticalKey, Record<string, string>> = {
  laundry: {
    pending_pickup: 'Pickup pending',
    picked_up: 'Picked up',
    in_wash: 'In wash',
    out_for_delivery: 'Out for delivery',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
  },
  medicine: {
    placed: 'New order',
    confirmed: 'Confirmed',
    packed: 'Packed',
    picked_up: 'Picked up',
    out_for_delivery: 'Out for delivery',
    delivered: 'Delivered',
    rejected: 'Rejected',
    cancelled: 'Cancelled',
  },
};

export const VERTICAL_LABELS: Record<VerticalKey, string> = {
  laundry: 'Laundry',
  medicine: 'Medicine',
};

/** Human label for a status; the raw key when a vertical grows one we do not know. */
export function statusLabel(vertical: VerticalKey, status: string): string {
  return STATUS_LABELS[vertical][status] ?? status;
}

const LAUNDRY_NEXT: Record<string, NextStep[]> = {
  pending_pickup: [{ status: 'picked_up', kind: 'advance' }],
  picked_up: [{ status: 'in_wash', kind: 'advance' }],
  in_wash: [{ status: 'out_for_delivery', kind: 'advance' }],
  out_for_delivery: [{ status: 'delivered', kind: 'advance' }],
};

/* Mirrors the CASE in `set_medicine_status` exactly. */
const MEDICINE_NEXT: Record<string, NextStep[]> = {
  placed: [
    { status: 'confirmed', kind: 'advance' },
    { status: 'rejected', kind: 'reject' },
    { status: 'cancelled', kind: 'cancel' },
  ],
  confirmed: [
    { status: 'packed', kind: 'advance' },
    { status: 'cancelled', kind: 'cancel' },
  ],
  packed: [
    { status: 'picked_up', kind: 'advance' },
    { status: 'cancelled', kind: 'cancel' },
  ],
  picked_up: [{ status: 'out_for_delivery', kind: 'advance' }],
  out_for_delivery: [{ status: 'delivered', kind: 'advance' }],
};

/** What this screen may offer next. Empty means the row is finished. */
export function nextSteps(vertical: VerticalKey, status: string): NextStep[] {
  return (vertical === 'laundry' ? LAUNDRY_NEXT : MEDICINE_NEXT)[status] ?? [];
}

const nonNegative = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
};

type Row = Record<string, unknown>;

function toOrder(vertical: VerticalKey, row: Row): VerticalOrder {
  const items = row['item_count'];
  return {
    id: String(row['id'] ?? ''),
    vertical,
    status: typeof row['status'] === 'string' ? row['status'] : 'unknown',
    createdAt: typeof row['created_at'] === 'string' ? row['created_at'] : '',
    amountPaise: nonNegative(vertical === 'laundry' ? row['price_paise'] : row['total_paise']),
    itemCount: nonNegative(items),
    slot: typeof row['pickup_slot'] === 'string' ? row['pickup_slot'] : null,
  };
}

/**
 * Merge the two reads into one queue, oldest first.
 *
 * Oldest first because the queue's only purpose is "what has been waiting longest".
 * A row with no parseable id is dropped rather than rendered as a button that cannot
 * work; a row with no timestamp sorts last instead of jumping to the top.
 */
export function mergeVerticalOrders(laundry: unknown, medicine: unknown): VerticalOrder[] {
  const rows = (v: unknown): Row[] =>
    Array.isArray(v) ? (v.filter((r) => r && typeof r === 'object') as Row[]) : [];
  const orders = [
    ...rows(laundry).map((r) => toOrder('laundry', r)),
    ...rows(medicine).map((r) => toOrder('medicine', r)),
  ].filter((o) => o.id.length > 0);

  return orders.sort((a, b) => {
    const at = Date.parse(a.createdAt);
    const bt = Date.parse(b.createdAt);
    if (Number.isNaN(at) && Number.isNaN(bt)) return 0;
    if (Number.isNaN(at)) return 1;
    if (Number.isNaN(bt)) return -1;
    return at - bt;
  });
}

/** Whole hours since the order landed. Never negative, never NaN. */
export function waitingHours(createdAt: string, now: number = Date.now()): number {
  const at = Date.parse(createdAt);
  if (Number.isNaN(at)) return 0;
  return Math.max(0, Math.floor((now - at) / 3_600_000));
}

/** Count per vertical, for the section header. */
export function countByVertical(orders: VerticalOrder[]): Record<VerticalKey, number> {
  const out: Record<VerticalKey, number> = { laundry: 0, medicine: 0 };
  for (const o of orders) out[o.vertical] += 1;
  return out;
}

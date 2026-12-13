/**
 * What `place_order` meant, in a shape the UI can act on.
 *
 * The RPC raises strings like `OUT_OF_STOCK:3f2a…` because Postgres errors carry a
 * message and nothing else. Turning that into a branch the checkout screen can
 * take is pure logic, so it lives here — separate from the network call — and is
 * tested directly.
 *
 * The rule this follows: **never show the raw string.** `OUT_OF_STOCK:3f2a…` is a
 * database talking to itself; a shopper needs "Yeh item abhi khatam ho gaya" and a
 * substitute.
 */

export type PlaceOrderFailureKind =
  | 'out_of_stock'
  | 'above_max_qty'
  | 'not_sellable_here'
  | 'no_inventory'
  | 'unknown';

export type PlaceOrderFailure = {
  readonly ok: false;
  readonly kind: PlaceOrderFailureKind;
  /** Product ids the database named, in the order it named them. */
  readonly productIds: readonly string[];
  /** The original message, for logs only — never for the screen. */
  readonly raw: string;
};

export type PlaceOrderSuccess = {
  readonly ok: true;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly subtotalPaise: number;
  readonly deliveryFeePaise: number;
  readonly taxPaise: number;
  readonly totalPaise: number;
  /** True when an idempotency key replayed an order that already existed. */
  readonly replayed: boolean;
};

export type PlaceOrderResult = PlaceOrderSuccess | PlaceOrderFailure;

const PREFIXES: Record<string, PlaceOrderFailureKind> = {
  OUT_OF_STOCK: 'out_of_stock',
  ABOVE_MAX_QTY: 'above_max_qty',
  NOT_SELLABLE_HERE: 'not_sellable_here',
  NO_INVENTORY: 'no_inventory',
};

/**
 * Reads `KIND:id` pairs out of an error message.
 *
 * Several lines can fail in one attempt in principle, so every match is kept — the
 * substitute sheet wants the whole list, not the first casualty.
 */
export function parsePlaceOrderError(message: string | null | undefined): PlaceOrderFailure {
  const raw = typeof message === 'string' ? message : '';
  const productIds: string[] = [];
  let kind: PlaceOrderFailureKind = 'unknown';

  for (const [prefix, mapped] of Object.entries(PREFIXES)) {
    const pattern = new RegExp(`${prefix}:([0-9a-fA-F-]{36})`, 'g');
    let match = pattern.exec(raw);
    while (match !== null) {
      kind = kind === 'unknown' ? mapped : kind;
      if (!productIds.includes(match[1])) productIds.push(match[1]);
      match = pattern.exec(raw);
    }
  }

  return { ok: false, kind, productIds, raw };
}

/** Narrows the RPC's untyped jsonb into the success shape, distrusting it. */
export function toPlaceOrderSuccess(payload: unknown): PlaceOrderResult {
  if (typeof payload !== 'object' || payload === null) {
    return { ok: false, kind: 'unknown', productIds: [], raw: 'empty response' };
  }
  const row = payload as Record<string, unknown>;
  const orderId = typeof row.order_id === 'string' ? row.order_id : '';
  if (!orderId) {
    return { ok: false, kind: 'unknown', productIds: [], raw: 'response had no order_id' };
  }
  const number = (value: unknown): number =>
    typeof value === 'number' && Number.isFinite(value) ? value : 0;

  return {
    ok: true,
    orderId,
    orderNumber: typeof row.order_number === 'string' ? row.order_number : '',
    subtotalPaise: number(row.subtotal_paise),
    deliveryFeePaise: number(row.delivery_fee_paise),
    taxPaise: number(row.tax_paise),
    totalPaise: number(row.total_paise),
    /* A replay means the order already existed; the screen should not celebrate a
       second time, it should go and show that order. */
    replayed: row.replayed === true,
  };
}

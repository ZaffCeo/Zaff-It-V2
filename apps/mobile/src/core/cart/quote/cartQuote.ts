/**
 * The basket's server-confirmed price, as a value.
 *
 * ## Why the pill needs a quote at all
 *
 * `computeLocalCartTotalsPaise` is an estimate: it adds up the prices the phone
 * remembers and applies the zone's delivery rule. It cannot know that the shop put
 * milk up by ₹2 an hour ago, that delivery is free in this zone today, or that the
 * customer's promo code has expired. At checkout `cart-preview` says all of that,
 * which is why checkout never trusts the local number.
 *
 * The pill floats on every browsing screen and prints a total, so it was printing
 * an estimate with the same type as a confirmed price. This module is the missing
 * step: call `cart-preview`, keep what it said, and hand the rest of the app a
 * quote it can mark as confirmed — or fail to, honestly.
 *
 * ## `signature`
 *
 * A quote is only valid for the exact basket it was asked about. Rather than
 * threading a "is it stale" flag through every consumer, the quote carries the
 * basket's own signature (`store | product:qty, …`) and the reader compares it with
 * the signature of the basket it is looking at. Two consequences that matter:
 *
 *   - A quote for a basket the customer has since edited is *never* mistaken for
 *     the truth, no matter how the state updates are batched.
 *   - The same signature is the de-duplication key for requests, so two screens
 *     asking for the price of the same basket produce one fetch.
 *
 * ## Why the mapping is defensive but not lossy
 *
 * The function never throws and never invents: a missing field becomes `null`/0
 * rather than a plausible-looking number, because a fabricated fee is worse than
 * an absent one — the pill already knows how to say "not confirmed". But a field
 * that is present is truncated to integer paise, since `cart-preview` is the only
 * authority on rounding and half-paise arithmetic on a phone is how totals drift.
 */

/** One line as `cart-preview` reports it. */
export interface CartQuoteLine {
  productId: string;
  quantity: number;
  /** The live price, which may differ from the price the basket remembers. */
  unitPricePaise: number;
  inStock: boolean;
  /** How many units the shop can actually sell right now. */
  availableToSell: number;
  /** Per-order cap, e.g. 5 packets of milk. */
  maxQtyPerOrder: number;
}

export interface CartQuote {
  /** The shop the quote is for. */
  storeId: string;
  /** The basket this quote describes. See the header. */
  signature: string;
  lines: CartQuoteLine[];
  /** The shop's own answer: is every line buyable as it stands? */
  allItemsAvailable: boolean;
  /** Whether the basket clears the shop's minimum order. */
  meetsMinOrder: boolean;
  /** The shop's minimum, in paise. `null` when the server did not say. */
  minOrderPaise: number | null;
  subtotalPaise: number;
  deliveryFeePaise: number;
  handlingFeePaise: number;
  discountPaise: number;
  /** The payable total. What the customer will actually be asked for. */
  totalPaise: number;
  /** Epoch ms of the response. Drives "checked just now" and cache ageing. */
  syncedAt: number;
}

/** Basket identity: two baskets with the same signature deserve one quote. */
export function cartSignature(
  storeId: string | null | undefined,
  items: readonly { productId: string; quantity: number }[],
): string {
  if (!storeId || items.length === 0) return '';
  const lines = [...items]
    .filter((item) => item.quantity > 0)
    .map((item) => `${item.productId}:${Math.trunc(item.quantity)}`)
    .sort();
  return lines.length === 0 ? '' : `${storeId}|${lines.join(',')}`;
}

/** True when `quote` describes the basket with this signature. */
export function quoteMatches(quote: CartQuote | null, signature: string): boolean {
  return !!quote && signature.length > 0 && quote.signature === signature;
}

/**
 * How many lines the server says cannot be bought as they stand.
 *
 * A line is unavailable when the shop is out of it, or when the customer is asking
 * for more than can be sold. Both are "fix me" states, and both are counted once —
 * the number is used in one sentence on the pill ("2 unavailable").
 */
export function unavailableLineCount(quote: CartQuote | null): number {
  if (!quote) return 0;
  return quote.lines.filter(
    (line) => !line.inStock || (line.availableToSell > 0 && line.quantity > line.availableToSell),
  ).length;
}

function paise(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : 0;
}

function optionalPaise(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : null;
}

function line(json: unknown): CartQuoteLine | null {
  if (!json || typeof json !== 'object') return null;
  const row = json as Record<string, unknown>;
  if (typeof row.product_id !== 'string') return null;
  return {
    productId: row.product_id,
    quantity: paise(row.quantity),
    unitPricePaise: paise(row.unit_price_paise),
    /* `in_stock` absent means the server did not say — treat as available rather
       than making a working product look sold out. */
    inStock: row.in_stock !== false,
    availableToSell: paise(row.available_to_sell),
    maxQtyPerOrder: paise(row.max_qty_per_order),
  };
}

/**
 * Maps a `cart-preview` body onto a `CartQuote`.
 *
 * Returns `null` when the body cannot be a quote at all (no object), so the caller
 * keeps its previous quote instead of replacing a good answer with a broken one.
 */
export function mapCartPreviewResponse(
  json: unknown,
  context: { storeId: string; signature: string; syncedAt: number },
): CartQuote | null {
  /* An array is not a quote either. This is not hypothetical: a misconfigured
     route answers `[]`, and treating that as a quote would price every basket at
     ₹0 and mark it "checked". */
  if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
  const body = json as Record<string, unknown>;

  const lines = Array.isArray(body.items)
    ? body.items.map(line).filter((entry): entry is CartQuoteLine => entry !== null)
    : [];

  const subtotalPaise = paise(body.subtotal_paise);
  const deliveryFeePaise = paise(body.delivery_fee_paise);
  const handlingFeePaise = paise(body.handling_fee_paise);
  const discountPaise = paise(body.discount_paise);
  /*
   * Prefer `grand_total_paise`; fall back to `total_paise`, and only then to the
   * sum of the parts. Never to the local estimate — the caller already has one of
   * those, and silently returning it here would make an estimate look confirmed.
   */
  const totalPaise =
    optionalPaise(body.grand_total_paise) ??
    optionalPaise(body.total_paise) ??
    subtotalPaise + deliveryFeePaise + handlingFeePaise - discountPaise;

  return {
    storeId: context.storeId,
    signature: context.signature,
    lines,
    allItemsAvailable: body.all_items_available !== false,
    meetsMinOrder: body.meets_min_order !== false,
    minOrderPaise: optionalPaise(body.min_order_paise),
    subtotalPaise,
    deliveryFeePaise,
    handlingFeePaise,
    discountPaise,
    totalPaise,
    syncedAt: context.syncedAt,
  };
}

/**
 * The request body for `cart-preview`.
 *
 * Only the fields the function requires: the shop, the lines, and either the
 * address or the coordinates. Extracted so the one place that builds a basket
 * request is testable and so the shape cannot drift between callers.
 */
export function buildCartPreviewRequest(input: {
  storeId: string;
  items: readonly { productId: string; quantity: number }[];
  addressId?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  couponCode?: string | null;
}): Record<string, unknown> {
  return {
    store_id: input.storeId,
    ...(input.addressId ? { address_id: input.addressId } : {}),
    ...(!input.addressId &&
    typeof input.latitude === 'number' &&
    typeof input.longitude === 'number'
      ? { lat: input.latitude, lng: input.longitude }
      : {}),
    ...(input.couponCode ? { coupon_code: input.couponCode } : {}),
    items: input.items
      .filter((item) => item.quantity > 0)
      .map((item) => ({ product_id: item.productId, quantity: Math.trunc(item.quantity) })),
  };
}

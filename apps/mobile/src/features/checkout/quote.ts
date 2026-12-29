/**
 * The checkout quote: the number the customer is shown, held by the server.
 *
 * ## Why this exists
 *
 * Checkout has always been server-priced — the app sends product ids and
 * quantities and `create_checkout_order` reads the catalogue. What the app could
 * not do is *promise* anything: `cart-preview` computed a display total, the order
 * was priced again seconds later, and when the two disagreed the customer was
 * charged the second number having seen the first.
 *
 * Since migration 139 the flow is:
 *
 *     cart-preview   → what the screen shows            (display)
 *     create_checkout_quote → a priced, 15-minute promise (this file)
 *     create_checkout_order → charges the promise, or refuses with PRICE_CHANGED
 *
 * The quote id is the only thing the client contributes. There is no amount in
 * this module's request type — not because the server would trust one, but
 * because offering the field at all invites the next client to fill it in.
 *
 * ## The three outcomes
 *
 *  - **accepted**: the order is created at exactly the quoted total.
 *  - **PRICE_CHANGED**: nothing was created, nothing was reserved, no coins moved.
 *    The server returns both totals and the new breakdown so the app can *show*
 *    the new price and ask. The customer confirms by paying again; there is no
 *    path in which a larger amount is charged without that second tap.
 *  - **recoverable quote error** (expired / already used / no longer matches what
 *    is in the basket): the promise is simply stale. Re-quote and retry once.
 */

/** The RPC names, in one place so a rename cannot go half-done. */
export const CHECKOUT_QUOTE_RPC = 'create_checkout_quote';
export const CHECKOUT_ORDER_FN = 'checkout-create-order';

export type CheckoutPaymentMethod = 'razorpay' | 'cod';

/**
 * The customer's out-of-stock instruction (258), as recorded on the order:
 * 'ask' — the shop calls before replacing anything (default); 'allow' — a
 * similar substitute is pre-approved; 'never' — skip the line entirely.
 * Written by checkout-create-order after creation; the merchant reads it at
 * packing time. Keep this in step with the picker and the DB CHECK.
 */
export type SubstitutionConsent = 'ask' | 'allow' | 'never';

export interface CheckoutQuoteItem {
  productId: string;
  quantity: number;
}

export interface CheckoutQuoteRequest {
  storeId: string;
  addressId: string;
  paymentMethod: CheckoutPaymentMethod;
  /** Already normalised by the screen; `null` means "no coupon". */
  couponCode: string | null;
  useWallet: boolean;
  items: CheckoutQuoteItem[];
}

/** Exactly what the app is allowed to say about an order. */
export interface CheckoutQuoteRpcArgs {
  p_store_id: string;
  p_address_id: string;
  p_payment_method: CheckoutPaymentMethod;
  p_coupon_code: string | null;
  p_use_wallet: boolean;
  p_items: Array<{ product_id: string; quantity: number }>;
}

export interface CheckoutQuote {
  quoteId: string;
  totalPaise: number;
  expiresAt: string | null;
}

/** What the server sends back when the price moved. */
export interface CheckoutPriceChange {
  quotedTotalPaise: number;
  newTotalPaise: number;
  /** Set when the cause is known (`wallet_balance_changed`), else null. */
  reason: string | null;
}

/**
 * Builds the RPC arguments. Note the shape: identifiers and quantities only.
 *
 * `items` is defensively reduced to the two fields the server reads, so a screen
 * that passes a richer cart object cannot smuggle a price into the request even
 * by accident.
 */
export function buildQuoteRpcArgs(request: CheckoutQuoteRequest): CheckoutQuoteRpcArgs {
  return {
    p_store_id: request.storeId,
    p_address_id: request.addressId,
    p_payment_method: request.paymentMethod,
    p_coupon_code: request.couponCode,
    p_use_wallet: request.useWallet,
    p_items: request.items.map((item) => ({
      product_id: item.productId,
      quantity: item.quantity,
    })),
  };
}

/** Reads the RPC row. Anything malformed is `null` — callers must not guess. */
export function parseQuoteResponse(data: unknown): CheckoutQuote | null {
  if (data === null || typeof data !== 'object') return null;
  const row = data as Record<string, unknown>;
  const quoteId = row.quote_id;
  const totalPaise = row.total_paise;
  if (typeof quoteId !== 'string' || quoteId.length === 0) return null;
  if (typeof totalPaise !== 'number' || !Number.isFinite(totalPaise) || totalPaise < 0) return null;
  return {
    quoteId,
    totalPaise,
    expiresAt: typeof row.expires_at === 'string' ? row.expires_at : null,
  };
}

function asPaise(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value);
  /* `jsonb_build_object` produces numbers, but a JSON round-trip through some
   * layers can arrive as a numeric string. Both are the same amount. */
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Math.round(Number(value));
  }
  return null;
}

/** Reads the `error.details` the edge function attaches to a PRICE_CHANGED 409. */
export function parsePriceChange(details: unknown): CheckoutPriceChange | null {
  if (details === null || typeof details !== 'object') return null;
  const row = details as Record<string, unknown>;
  const quoted = asPaise(row.quoted_total_paise);
  const next = asPaise(row.new_total_paise);
  if (quoted === null || next === null) return null;
  return {
    quotedTotalPaise: quoted,
    newTotalPaise: next,
    reason: typeof row.reason === 'string' ? row.reason : null,
  };
}

/**
 * Deploy skew, not a failure.
 *
 * The quote RPC lands with migration 139; an app build can reach users before the
 * migration is applied (or while the database is mid-deploy). PostgREST answers
 * `PGRST202` — "could not find the function" — and the honest response is to check
 * out the way the previous release did rather than to block a paying customer
 * behind a schema rollout.
 *
 * This is the ONLY error that is allowed to fall through: it means the guarantee
 * is not available yet, not that the price is wrong. Every other failure is shown.
 */
export function isQuoteRpcUnavailable(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (error === null || error === undefined) return false;
  if (error.code === 'PGRST202') return true;
  const message = error.message ?? '';
  return (
    /could not find the function|does not exist/i.test(message) &&
    /create_checkout_quote/i.test(message)
  );
}

/**
 * Errors that mean "that promise is stale, ask again" rather than "this basket is
 * wrong". These are retried once automatically; anything else is shown.
 */
const RECOVERABLE_QUOTE_ERRORS = new Set(['QUOTE_EXPIRED', 'QUOTE_MISMATCH', 'QUOTE_CONSUMED']);

export function isRecoverableQuoteError(code: string | null | undefined): boolean {
  return typeof code === 'string' && RECOVERABLE_QUOTE_ERRORS.has(code);
}

/**
 * The sentence the customer reads when the number moved. Both amounts, in the
 * order they were seen, because "your total changed" without the old number reads
 * like an excuse.
 */
export function formatPriceChangeSummary(
  change: CheckoutPriceChange,
  format: (paise: number) => string,
): string {
  return `${format(change.quotedTotalPaise)} → ${format(change.newTotalPaise)}`;
}

/* ----------------------------------------------------------------------------
 * Reading a checkout answer
 *
 * These two functions exist so the screen does not carry the classification. A
 * screen that reads `error.code` with an if-chain is where "we forgot the new
 * code" becomes "we charged the customer anyway", so the decisions live here and
 * the screen only branches on the three outcomes it can render.
 * ------------------------------------------------------------------------- */

export interface QuoteResult {
  quote: CheckoutQuote | null;
  /** True when the database has not been migrated yet — see `isQuoteRpcUnavailable`. */
  unavailable: boolean;
  /** Present only when the quote genuinely failed. */
  errorMessage: string | null;
}

export function readQuoteResult(
  data: unknown,
  error: { code?: string; message?: string } | null | undefined,
): QuoteResult {
  const quote = parseQuoteResponse(data);
  if (quote !== null) return { quote, unavailable: false, errorMessage: null };
  if (isQuoteRpcUnavailable(error)) return { quote: null, unavailable: true, errorMessage: null };
  return { quote: null, unavailable: false, errorMessage: error?.message ?? null };
}

export type CheckoutFailure =
  /** Nothing was created; the customer must confirm a new total. */
  | { kind: 'price_changed'; change: CheckoutPriceChange }
  /** Refused, and we cannot explain the amount — still nothing was created. */
  | { kind: 'price_changed_unreadable' }
  /** The promise went stale; re-quoting completes the order. */
  | { kind: 'quote_stale' }
  /**
   * The online rail could not be started (Razorpay refused, or the server has
   * no keys). The order the server had already written is rolled back, so the
   * basket is intact and cash is still a way through.
   */
  | { kind: 'rail_down' }
  | { kind: 'other' };

export function classifyCheckoutFailure(
  error: { code?: string; details?: unknown } | null | undefined,
): CheckoutFailure {
  if (error?.code === 'PRICE_CHANGED') {
    const change = parsePriceChange(error.details);
    return change === null
      ? { kind: 'price_changed_unreadable' }
      : { kind: 'price_changed', change };
  }
  if (error?.code === 'PAYMENT_RAIL_UNAVAILABLE') return { kind: 'rail_down' };
  if (isRecoverableQuoteError(error?.code)) return { kind: 'quote_stale' };
  return { kind: 'other' };
}

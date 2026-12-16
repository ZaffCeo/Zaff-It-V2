/**
 * The client half of the checkout quote (migration 139).
 *
 * What is being pinned here is not arithmetic — the server does the arithmetic.
 * It is the *contract*:
 *
 *   - the request contains identifiers and quantities, and no amount of any kind
 *   - a malformed quote is never guessed at (a guessed total is a wrong total)
 *   - a refusal to charge a changed price is readable, with both numbers
 *   - "stale promise" and "broken basket" are different things and are handled
 *     differently: one is retried, the other is shown to the customer
 *
 * Every one of these is a place where a future edit could quietly reintroduce
 * "the app decides the price" or "the app ignores a price change", which is
 * exactly what the server-side work exists to prevent.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildQuoteRpcArgs,
  isQuoteRpcUnavailable,
  formatPriceChangeSummary,
  isRecoverableQuoteError,
  parsePriceChange,
  parseQuoteResponse,
  classifyCheckoutFailure,
} from '../src/features/checkout/quote.ts';

const request = {
  storeId: '11111111-1111-4111-8111-111111111111',
  addressId: '22222222-2222-4222-8222-222222222222',
  paymentMethod: 'cod' as const,
  couponCode: 'WELCOME50',
  useWallet: true,
  items: [
    { productId: '33333333-3333-4333-8333-333333333333', quantity: 2 },
    { productId: '44444444-4444-4444-8444-444444444444', quantity: 1 },
  ],
};

test('the quote request carries no price, fee, tax or total of any kind', () => {
  const args = buildQuoteRpcArgs(request);
  const keys = Object.keys(args);
  assert.deepEqual(
    keys.sort(),
    [
      'p_address_id',
      'p_coupon_code',
      'p_items',
      'p_payment_method',
      'p_store_id',
      'p_use_wallet',
    ].sort(),
  );

  /* Not "no field is named total" — no field *could* hold money but an id, a
   * boolean or a coupon string. This is the assertion that fails if somebody adds
   * `amount_paise` "just for the preview". */
  const moneyish = /price|paise|amount|total|discount|gst|tax|fee|charge|subtotal/i;
  for (const key of keys) {
    assert.ok(!moneyish.test(key), `quote request must not carry ${key}`);
  }
  for (const item of args.p_items) {
    assert.deepEqual(Object.keys(item).sort(), ['product_id', 'quantity']);
  }
});

test('a richer cart object cannot smuggle a price into the request', () => {
  const args = buildQuoteRpcArgs({
    ...request,
    items: [
      // A screen that passes the whole cart line: the extra fields must not travel.
      {
        productId: '33333333-3333-4333-8333-333333333333',
        quantity: 2,
        unitPricePaise: 1,
      } as never,
    ],
  });
  assert.deepEqual(args.p_items, [
    { product_id: '33333333-3333-4333-8333-333333333333', quantity: 2 },
  ]);
});

test('the coupon travels normalised, and null means none', () => {
  assert.equal(buildQuoteRpcArgs(request).p_coupon_code, 'WELCOME50');
  assert.equal(buildQuoteRpcArgs({ ...request, couponCode: null }).p_coupon_code, null);
});

test('a quote row is read as the server wrote it', () => {
  const quote = parseQuoteResponse({
    quote_id: '55555555-5555-4555-8555-555555555555',
    total_paise: 24900,
    expires_at: '2026-12-14T10:15:00.000Z',
    /* The rest of the breakdown is deliberately ignored by this parser: the app
     * displays it, it does not decide with it. */
    subtotal_paise: 22000,
  });
  assert.deepEqual(quote, {
    quoteId: '55555555-5555-4555-8555-555555555555',
    totalPaise: 24900,
    expiresAt: '2026-12-14T10:15:00.000Z',
  });
});

test('a malformed quote is refused rather than guessed', () => {
  assert.equal(parseQuoteResponse(null), null);
  assert.equal(parseQuoteResponse({}), null);
  assert.equal(parseQuoteResponse({ quote_id: '' }), null);
  assert.equal(
    parseQuoteResponse({ quote_id: 'x' }),
    null,
    'a quote without a total is not a quote',
  );
  assert.equal(parseQuoteResponse({ quote_id: 'x', total_paise: -1 }), null);
  assert.equal(parseQuoteResponse({ quote_id: 'x', total_paise: Number.NaN }), null);
});

test('a price change is read with both numbers, so it can be shown honestly', () => {
  const change = parsePriceChange({ quoted_total_paise: 24900, new_total_paise: 27400 });
  assert.deepEqual(change, { quotedTotalPaise: 24900, newTotalPaise: 27400, reason: null });
});

test('a price change survives a numeric-string round trip', () => {
  assert.deepEqual(parsePriceChange({ quoted_total_paise: '24900', new_total_paise: '27400' }), {
    quotedTotalPaise: 24900,
    newTotalPaise: 27400,
    reason: null,
  });
});

test('the wallet cause is carried through when the server names it', () => {
  const change = parsePriceChange({
    quoted_total_paise: 10000,
    new_total_paise: 12000,
    reason: 'wallet_balance_changed',
  });
  assert.equal(change?.reason, 'wallet_balance_changed');
});

test('an unreadable price change is not silently treated as no change', () => {
  /* The caller treats `null` as "cannot explain this refusal" and shows the
   * generic message — it must never fall through to placing the order. */
  assert.equal(parsePriceChange(null), null);
  assert.equal(parsePriceChange({}), null);
  assert.equal(parsePriceChange({ quoted_total_paise: 100 }), null);
  assert.equal(parsePriceChange({ quoted_total_paise: 'abc', new_total_paise: 200 }), null);
});

test('a missing RPC is deploy skew; anything else is a real failure', () => {
  assert.equal(isQuoteRpcUnavailable({ code: 'PGRST202' }), true);
  assert.equal(
    isQuoteRpcUnavailable({
      message:
        'Could not find the function public.create_checkout_quote(p_address_id, ...) in the schema cache',
    }),
    true,
  );
  /* Everything else must be shown, not swallowed — a silent fallback on a genuine
   * error would charge without a quote and call it a success. */
  assert.equal(isQuoteRpcUnavailable(null), false);
  assert.equal(isQuoteRpcUnavailable({ code: 'PGRST301', message: 'JWT expired' }), false);
  assert.equal(isQuoteRpcUnavailable({ message: 'Insufficient stock for Amul Butter' }), false);
  assert.equal(
    isQuoteRpcUnavailable({ message: 'could not find the function public.other_fn' }),
    false,
  );
});

test('a stale promise is recoverable; a broken basket is not', () => {
  for (const code of ['QUOTE_EXPIRED', 'QUOTE_MISMATCH', 'QUOTE_CONSUMED']) {
    assert.equal(isRecoverableQuoteError(code), true, code);
  }
  for (const code of [
    'PRICE_CHANGED',
    'INSUFFICIENT_STOCK',
    'QUOTE_INVALID',
    'IDEMPOTENCY_CONFLICT',
    null,
    undefined,
  ]) {
    assert.equal(isRecoverableQuoteError(code), false, String(code));
  }
});

test('the change reads as before → after, in that order', () => {
  const change = { quotedTotalPaise: 24900, newTotalPaise: 27400, reason: null };
  const format = (paise: number) => `₹${(paise / 100).toFixed(0)}`;
  assert.equal(formatPriceChangeSummary(change, format), '₹249 → ₹274');
});

test('a decrease is shown with the same wording as an increase', () => {
  const change = { quotedTotalPaise: 27400, newTotalPaise: 24900, reason: null };
  const format = (paise: number) => `₹${(paise / 100).toFixed(0)}`;
  assert.equal(formatPriceChangeSummary(change, format), '₹274 → ₹249');
});

/*
 * The online rail failing is its own outcome, not a generic error.
 *
 * Production had four `created` razorpay payments whose orders were cancelled
 * later: the server wrote an order, Razorpay refused, and the customer was told
 * "something went wrong" while a reservation sat on real stock. The server now
 * rolls that back and answers PAYMENT_RAIL_UNAVAILABLE; the app has to recognise
 * it, because the honest next step is cash at the door, not "try again".
 */
test('a dead rail is classified, not swallowed as a generic error', () => {
  assert.deepEqual(classifyCheckoutFailure({ code: 'PAYMENT_RAIL_UNAVAILABLE' }), {
    kind: 'rail_down',
  });
});

test('a rail failure is not mistaken for a stale quote', () => {
  const failure = classifyCheckoutFailure({ code: 'PAYMENT_RAIL_UNAVAILABLE' });
  assert.notEqual(failure.kind, 'quote_stale');
  assert.notEqual(failure.kind, 'price_changed');
});

test('an unknown code stays generic', () => {
  assert.deepEqual(classifyCheckoutFailure({ code: 'SOMETHING_ELSE' }), { kind: 'other' });
  assert.deepEqual(classifyCheckoutFailure(null), { kind: 'other' });
});

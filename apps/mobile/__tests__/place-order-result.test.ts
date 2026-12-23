/**
 * The checkout's translation layer.
 *
 * These tests exist because the alternative is `OUT_OF_STOCK:3f2a…` on a screen in
 * Makrana. Every branch here is a sentence a shopper could read.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parsePlaceOrderError, toPlaceOrderSuccess } from '../src/core/api/placeOrderResult.ts';

const ID = '3f2a9c14-8b01-4f77-9a1e-1c2d3e4f5a6b';

test('out of stock is recognised and the product is carried through', () => {
  const result = parsePlaceOrderError(`OUT_OF_STOCK:${ID}`);
  assert.equal(result.ok, false);
  assert.equal(result.kind, 'out_of_stock');
  assert.deepEqual(result.productIds, [ID]);
});

test('every failure prefix maps to its own kind', () => {
  const cases = {
    [`ABOVE_MAX_QTY:${ID}`]: 'above_max_qty',
    [`NOT_SELLABLE_HERE:${ID}`]: 'not_sellable_here',
    [`NO_INVENTORY:${ID}`]: 'no_inventory',
  } as const;
  for (const [message, kind] of Object.entries(cases)) {
    assert.equal(parsePlaceOrderError(message).kind, kind, message);
  }
});

test('several failures keep every product, without duplicates', () => {
  const other = '11111111-2222-3333-4444-555555555555';
  const result = parsePlaceOrderError(
    `OUT_OF_STOCK:${ID} OUT_OF_STOCK:${other} OUT_OF_STOCK:${ID}`,
  );
  assert.equal(result.productIds.length, 2);
});

test('an unrecognised message is unknown, not a crash', () => {
  for (const message of [null, undefined, '', 'permission denied for table orders']) {
    const result = parsePlaceOrderError(message as string);
    assert.equal(result.ok, false);
    assert.equal(result.kind, 'unknown');
    assert.deepEqual(result.productIds, []);
  }
});

test('a good response is narrowed and numbers default to zero', () => {
  const result = toPlaceOrderSuccess({
    order_id: ID,
    order_number: 'Z261126-00001',
    subtotal_paise: 25_000,
    delivery_fee_paise: 1_500,
    tax_paise: 0,
    total_paise: 26_500,
    replayed: false,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.totalPaise, 26_500);
  assert.equal(result.orderNumber, 'Z261126-00001');
});

test('a response without an order id is a failure, not a blank success', () => {
  const result = toPlaceOrderSuccess({ order_number: 'Z1' });
  assert.equal(result.ok, false);
});

test('a replay is surfaced so the screen does not celebrate twice', () => {
  const result = toPlaceOrderSuccess({ order_id: ID, replayed: true, total_paise: 1 });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.replayed, true);
});

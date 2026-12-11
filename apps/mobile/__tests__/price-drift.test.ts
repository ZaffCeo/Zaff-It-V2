/**
 * Price drift: the shelf moved between the basket and the payment.
 *
 * The server has always returned the live per-line price; the screen only ever
 * read the totals, so a ₹40 line and a ₹45 total could sit next to each other with
 * nothing explaining the ₹5. These tests pin the comparison and the copy, because
 * both are the kind of logic that looks obviously right until an item is removed
 * and the line vanishes without a word.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const { computePriceDrift, driftNote } = await import('../src/screens/customer/cart/priceDrift.ts');

const rupees = (paise: number) => `₹${(paise / 100).toFixed(2)}`;

function snap(
  over: Partial<{ productId: string; name: string; quantity: number; unitPricePaise: number }> = {},
) {
  return {
    productId: 'p1',
    name: 'Tomato 500g',
    quantity: 2,
    unitPricePaise: 4000,
    ...over,
  };
}

function live(over: Record<string, unknown> = {}) {
  return {
    product_id: 'p1',
    name: 'Tomato 500g',
    quantity: 2,
    unit_price_paise: 4000,
    mrp_paise: 4500,
    in_stock: true,
    available_to_sell: 50,
    max_qty_per_order: 10,
    ...over,
  };
}

test('an unchanged basket reports no changes and shows the live price', () => {
  const drift = computePriceDrift([snap()], [live()]);
  assert.equal(drift.hasChanges, false);
  assert.equal(drift.lines[0].displayUnitPricePaise, 4000);
  assert.equal(drift.lines[0].deltaPaise, 0);
});

test('a price rise is shown on the line AND counted across the basket', () => {
  const drift = computePriceDrift([snap()], [live({ unit_price_paise: 4500 })]);
  assert.equal(drift.hasChanges, true);
  assert.equal(drift.lines[0].displayUnitPricePaise, 4500, 'the line renders what they will pay');
  assert.equal(drift.lines[0].deltaPaise, 500);
  // 2 units × ₹5
  assert.equal(drift.totalIncreasePaise, 1000);
  assert.equal(driftNote(drift.lines[0], rupees), 'Price went up by ₹5.00');
});

test('a price FALL is reported too — a silent discount also breaks trust', () => {
  const drift = computePriceDrift([snap()], [live({ unit_price_paise: 3500 })]);
  assert.equal(drift.totalDecreasePaise, 1000);
  assert.equal(driftNote(drift.lines[0], rupees), 'Price went down by ₹5.00');
});

test('an item removed from the catalogue does not vanish silently', () => {
  const drift = computePriceDrift([snap()], []);
  assert.equal(drift.hasChanges, true);
  assert.equal(drift.lines.length, 1, 'the line stays, with an explanation');
  assert.equal(drift.lines[0].removed, true);
  // It keeps its old price so the row still has a number, not a misleading ₹0.
  assert.equal(drift.lines[0].displayUnitPricePaise, 4000);
  assert.equal(driftNote(drift.lines[0], rupees), 'No longer available — remove it to continue');
});

test('out of stock is its own state, not a removal', () => {
  const drift = computePriceDrift([snap()], [live({ in_stock: false, available_to_sell: 0 })]);
  assert.equal(drift.lines[0].outOfStock, true);
  assert.equal(drift.lines[0].removed, false);
  assert.equal(driftNote(drift.lines[0], rupees), 'Out of stock right now');
});

test('a quantity the store can no longer fill is reported as a ceiling', () => {
  const drift = computePriceDrift(
    [snap({ quantity: 8 })],
    [live({ available_to_sell: 3, max_qty_per_order: 10 })],
  );
  assert.equal(drift.lines[0].quantityReducedTo, 3);
  assert.equal(driftNote(drift.lines[0], rupees), 'Only 3 left, so the quantity was reduced');
});

test('the per-order cap is respected even when stock is plentiful', () => {
  const drift = computePriceDrift(
    [snap({ quantity: 12 })],
    [live({ available_to_sell: 500, max_qty_per_order: 10 })],
  );
  assert.equal(drift.lines[0].quantityReducedTo, 10);
});

test('a quantity within stock and cap is not reported at all', () => {
  const drift = computePriceDrift([snap({ quantity: 2 })], [live({ available_to_sell: 3 })]);
  assert.equal(drift.lines[0].quantityReducedTo, null);
  assert.equal(driftNote(drift.lines[0], rupees), null);
});

test('removed, out-of-stock and repriced lines are all counted in one pass', () => {
  const drift = computePriceDrift(
    [
      snap({ productId: 'p1', unitPricePaise: 4000 }),
      snap({ productId: 'p2', name: 'Onion', unitPricePaise: 3000 }),
      snap({ productId: 'p3', name: 'Potato', unitPricePaise: 2000 }),
    ],
    [
      live({ product_id: 'p1', unit_price_paise: 4500 }),
      live({ product_id: 'p2', unit_price_paise: 2500, in_stock: false }),
      // p3 gone entirely
    ],
  );
  assert.equal(drift.hasChanges, true);
  assert.equal(drift.lines.length, 3, 'every snapshot line is accounted for');
  assert.equal(drift.lines.find((l) => l.productId === 'p3')?.removed, true);
  assert.equal(drift.lines.find((l) => l.productId === 'p2')?.outOfStock, true);
  assert.equal(drift.totalIncreasePaise, 1000, 'only p1 rose');
  assert.equal(drift.totalDecreasePaise, 1000, 'only p2 fell');
});

test('a live line the basket never had is not invented into the basket', () => {
  const drift = computePriceDrift(
    [snap()],
    [live(), live({ product_id: 'x9', name: 'Mystery item' })],
  );
  assert.equal(drift.lines.length, 1, 'the screen renders the basket, not the catalogue');
  assert.equal(drift.hasChanges, false);
});

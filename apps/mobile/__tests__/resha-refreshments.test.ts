/**
 * The second half of the ReSha shelf: soap, saunf and supari.
 *
 * These five rows came from the founder in a chat message — "soap ₹30 for 1 and
 * 4 pcs in 100", "saunf 10 rupee pack", "chikni supari 20/50 diamond brand" — so
 * unlike the mockup prices in `resha-store-seed.test.ts` there is no image to
 * check them against. The transcription is the risk: ₹30 typed as 300 when the
 * column is paise is a ₹3 soap, and nothing in the database would complain.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const url = new URL('../../../infrastructure/database/131_resha_refreshments.sql', import.meta.url);
const sql = readFileSync(url, 'utf8');
const code = sql.replace(/--[^\n]*/g, ' ');

const shelfBlock = () => {
  const start = code.indexOf('insert into public.store_products');
  return code.slice(start, code.indexOf('insert into public.inventory'));
};

/** [mrp, selling, max_qty] in paise, in file order. */
const shelfRows = () =>
  [...shelfBlock().matchAll(/(\d{3,6}),\s*(\d{3,6}),\s*(\d+),/g)].map((m) => [
    Number(m[1]),
    Number(m[2]),
    Number(m[3]),
  ]);

test('the five prices are in paise, exactly as the founder said them', () => {
  assert.deepEqual(
    shelfRows().map(([, selling]) => selling),
    [3000, 10000, 1000, 2000, 5000],
    '₹30 · ₹100 · ₹10 · ₹20 · ₹50 in paise',
  );
});

test('the four-pack is the only strike-through, and its MRP is real', () => {
  const rows = shelfRows();
  const discounted = rows.filter(([mrp, selling]) => mrp !== selling);
  assert.equal(discounted.length, 1, 'exactly one row may carry an MRP above its price');
  assert.deepEqual(discounted[0].slice(0, 2), [12000, 10000]);

  /* The claim on the card is "₹120 bought singly, ₹100 as a pack". That is only
     true while four singles cost exactly 4 × the single price. */
  const [single, fourPack] = rows;
  assert.equal(fourPack[0], single[1] * 4, 'the four-pack MRP is no longer 4 × the single price');
  assert.ok(fourPack[1] < fourPack[0], 'the pack must still be cheaper than four singles');
});

test('the soap exists as both a piece and a pack, not as one row pretending', () => {
  const unitLabels = [...code.matchAll(/'(1 piece|4 pieces|1 pack)'/g)].map((m) => m[1]);
  assert.ok(unitLabels.includes('1 piece') && unitLabels.includes('4 pieces'));
  assert.ok(
    code.includes("'RSH-SOAP-001'") && code.includes("'RSH-SOAP-004'"),
    'the two soap SKUs are how the bundle stays separate stock from the singles',
  );
  assert.ok(
    code.includes('on conflict (store_id, product_id) do nothing'),
    'the shelf insert is no longer idempotent',
  );
});

test('supari is the Diamond brand and the pack sizes are separate SKUs', () => {
  assert.ok(code.includes("'Diamond'"), 'the supari brand is missing');
  assert.ok(code.includes("'RSH-SUPARI-020'") && code.includes("'RSH-SUPARI-050'"));
  assert.ok(
    sql.includes('Diamond Chikni Supari'),
    'the listing no longer names the brand to the customer',
  );
});

test('the refreshments have their own chip', () => {
  assert.ok(sql.includes("'Mouth Freshener & Supari'"), 'the filter chip name is missing');
  assert.ok(code.includes("'resha-mouth-freshener'"));
  /* Both refreshment products point at the new category, not at Skincare & Home. */
  const supari = code.slice(code.indexOf("'RSH-SAUF-010'"));
  const categoryForRefreshments = supari.slice(0, 400);
  assert.ok(
    categoryForRefreshments.includes('13000000-0000-4000-8000-000000000016'),
    'saunf/supari fell back to the skincare category',
  );
});

test('every new shelf row has stock, or the app cannot see it', () => {
  const stockBlock = code.slice(code.indexOf('insert into public.inventory'));
  const shelfIds = (section: string) =>
    [...section.matchAll(/'13000000-0000-4000-8000-0000000000(3[6-9]|40)'/g)].map((m) => m[1]);
  assert.deepEqual(shelfIds(shelfBlock()), ['36', '37', '38', '39', '40']);
  assert.deepEqual(shelfIds(stockBlock), ['36', '37', '38', '39', '40']);
});

test('what is still unpriced stays out of the catalogue', () => {
  for (const item of ['Facial Wipes', 'Pocha Liquid Cleaner', 'Winter Chappal']) {
    assert.ok(sql.includes(item), `${item} is not named in the still-unpriced note`);
  }
  for (const sku of ['RSH-WIPE', 'RSH-POCHA', 'RSH-CHAPPAL']) {
    assert.ok(!code.includes(sku), `${sku} was inserted without a price`);
  }
});

test('supari is listed as food, with the warning that comes with it', () => {
  /* Areca nut is a food product with a statutory warning, and gutka / pan masala
     with tobacco or magnesium carbonate is banned in Rajasthan. The file has to
     keep saying so — the next person adding a SKU reads this, not a manual. */
  assert.ok(sql.includes('injurious to health'), 'the statutory warning note is gone');
  assert.ok(sql.includes('banned in Rajasthan'), 'the gutka/pan-masala prohibition note is gone');
  assert.ok(!/gutka.*'RSH-/.test(code), 'a gutka-style SKU was added');
});

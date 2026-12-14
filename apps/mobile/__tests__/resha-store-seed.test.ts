/**
 * ReSha Fashion is the first store in this database that came from an *asset pack*
 * rather than from the Makrana seed, so the things that can go wrong are new:
 *
 *   - a price that drifts from the founder's mockup, because a number in SQL has
 *     nothing tying it to the image it came from;
 *   - a shelf row with no inventory row — invisible in the app, and the screen then
 *     says the store has nothing, which reads as a broken catalogue;
 *   - a re-run of the migration that duplicates the store or its shelves;
 *   - a product invented for one of the four items the pack never prices.
 *
 * The pack itself: Google Drive → `ReSha_ZaffIt_Store_Pack.zip`, `README.md` for the
 * brand facts and `01_UI_Screens_and_Banners/resha_store_screen_*.png` for the prices
 * and the category chips. These assertions are the transcription check.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const sql = readFileSync(
  new URL('../../../infrastructure/database/130_resha_store.sql', import.meta.url),
  'utf8',
);

/** Statements only: the header documents the four unpriced items by name and SKU. */
const code = sql.replace(/--[^\n]*/g, ' ');

/** Price the mockup shows, in paise, keyed by the row that carries it. */
const PACK_PRICES = [
  { product: 'Black Embroidered Burqa', line: '189900, 189900' },
  { product: 'Emerald Abaya', line: '219900, 219900' },
  { product: 'Silk Naqab', line: '49900,  49900' },
  { product: 'Festive Ethnic Suit', line: '289900, 289900' },
  { product: 'NOOR cream', line: '49900,  49900' },
];

/** `…003n` — the five shelf-row ids, wherever a statement references one. */
const shelfIds = (section: string) =>
  [...section.matchAll(/'13000000-0000-4000-8000-0000000000(3[1-5])'/g)].map((m) => m[1]);

test('the store row carries the facts the pack states', () => {
  for (const fact of [
    "'ReSha Fashion'",
    "'resha-fashion'",
    "'Gali No. 6, Sharifa Colony, Joosri Road'",
    "'+919251361400'",
    "'341505'",
  ]) {
    assert.ok(sql.includes(fact), `${fact} is missing from the store row`);
  }
  /* Zone by code, not by id: a re-seeded zone must not orphan the store. */
  assert.ok(
    sql.includes("where z.code = 'MKN-CENTRAL'"),
    'the store no longer looks its zone up by code',
  );
});

test('the merchant is the verified partner the README describes', () => {
  assert.ok(code.includes("'verified'"), 'the merchant is not marked verified');
  assert.ok(
    code.includes("'ReSha Fashion',\n  null,"),
    'owner_user_id should stay null until Rehana or Shabana signs up',
  );
});

test('every priced product is at the paise the mockup shows', () => {
  for (const { product, line } of PACK_PRICES) {
    assert.ok(code.includes(line), `${product}: the shelf row for ${line} paise is missing`);
  }
  /* `mrp = selling` on every row: the mockup shows one price, no strike-through.
     A higher MRP invented to draw a discount is the one thing this file must not do. */
  const shelf = code.slice(code.indexOf('insert into public.store_products'));
  const pairs = [...shelf.matchAll(/(\d{4,7}),\s*(\d{4,7}),\s*(\d),/g)].map((m) => [m[1], m[2]]);
  assert.equal(pairs.length, 5, `expected 5 shelf rows, found ${pairs.length}`);
  for (const [mrp, selling] of pairs) {
    assert.equal(mrp, selling, `mrp ${mrp} ≠ selling ${selling} — a discount nobody offered`);
  }
});

test('every shelf row has stock, or the app cannot see it', () => {
  /* `get_store_catalogue` only returns what inventory can sell. An id mismatch
     between the two inserts is silent: the store looks empty in the app. */
  const products = code.slice(code.indexOf('insert into public.store_products'));
  const stock = products.slice(products.indexOf('insert into public.inventory'));

  assert.deepEqual(
    shelfIds(products.slice(0, products.indexOf('insert into public.inventory'))),
    ['31', '32', '33', '34', '35'],
    'the shelf rows are no longer 31–35',
  );
  assert.deepEqual(
    shelfIds(stock),
    ['31', '32', '33', '34', '35'],
    'inventory does not reference every shelf row',
  );
  assert.deepEqual(
    [...stock.matchAll(/'13000000-0000-4000-8000-0000000000(4\d)'/g)].map((m) => m[1]),
    ['41', '42', '43', '44', '45'],
    'the inventory rows are no longer 41–45',
  );
  assert.ok(
    code.includes('on conflict (store_product_id) do nothing'),
    'inventory is no longer idempotent',
  );
});

test('the file is idempotent on every insert', () => {
  const inserts = [...code.matchAll(/insert into public\.(\w+)/g)].map((m) => m[1]);
  assert.ok(inserts.length >= 6, `expected 6 inserts, found ${inserts.join(', ')}`);
  const conflicts = [...code.matchAll(/on conflict \([^)]+\) do nothing/g)].length;
  assert.equal(
    conflicts,
    inserts.length,
    `${inserts.length} inserts but ${conflicts} "on conflict" guards — a re-run would duplicate`,
  );
});

test('the four unpriced items are named, not silently dropped', () => {
  /* The pack shows them with no amount. They are excluded on purpose and the file
     has to say so, otherwise the next person reads the omission as a bug — or, worse,
     guesses a price and charges it. */
  for (const item of ['Handmade Soaps', 'Facial Wipes', 'Winter Chappal', 'Pocha Liquid Cleaner']) {
    assert.ok(sql.includes(item), `${item} is not mentioned in the exclusion note`);
  }
  for (const sku of ['RSH-SOAP', 'RSH-WIPE', 'RSH-CHAPPAL', 'RSH-POCHA']) {
    assert.ok(!code.includes(sku), `${sku} was inserted without a price in the pack`);
  }
});

test('the category chips are the pack’s own words', () => {
  for (const chip of ["'Burqa'", "'Abayas'", "'Naqab'", "'Ethnic Wear'", "'Skincare & Home'"]) {
    assert.ok(sql.includes(chip), `${chip} is missing — the store filter chips come from here`);
  }
});

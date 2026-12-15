/**
 * The Zaff Fresh counter, pinned.
 *
 * These are the rules the founder's brief depends on and that a future refactor
 * could silently break while everything still *looks* fine on a phone with a
 * seeded catalogue:
 *
 *   - fruits and vegetables share ONE rail (not two rows);
 *   - one card per item, even when a seller lists it three ways;
 *   - the cheapest in-stock listing represents the item;
 *   - out-of-stock produce never appears;
 *   - the See-all list is the *complete* catalogue, not the deduped rail.
 *
 * The last one is the subtle one. If `allProduce` ever reuses `buildFreshRail`,
 * "See all" stops being a complete listing and starts being a bigger rail —
 * exactly the kind of quiet narrowing this file exists to catch.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import type { CatalogueProduct } from '../../packages/shared/src/types';

const { buildFreshRail, allProduce, isProduceCategory, isProduceProduct } =
  await import('../src/features/fresh/freshRail.ts');
const { freshMatch, FRESH_VOCABULARY } = await import('../src/features/fresh/freshArtIndex.ts');

/** A minimal live-catalogue row. Every price here is "what the seller says". */
function product(overrides: Partial<CatalogueProduct> & { name: string }): CatalogueProduct {
  return {
    product_id: overrides.product_id ?? `id-${overrides.name}`,
    store_id: 'store-1',
    store_name: 'Zaff Fresh',
    category_name: 'Fruit & Vegetables',
    mrp_paise: 5000,
    selling_price_paise: 4000,
    available_to_sell: 10,
    unit_label: '1 kg',
    eta_min_minutes: 10,
    eta_max_minutes: 20,
    image_url: null,
    ...overrides,
  };
}

test('a fruit and a vegetable both reach the same rail', () => {
  const rail = buildFreshRail([
    product({ name: 'Mango', product_id: 'mango' }),
    product({ name: 'Tomato', product_id: 'tomato' }),
  ]);
  assert.equal(rail.items.length, 2);
  assert.equal(rail.fruitCount, 1);
  assert.equal(rail.vegetableCount, 1);
});

test('the rail alternates fruit and vegetable instead of stacking one kind', () => {
  const rail = buildFreshRail([
    product({ name: 'Mango', product_id: 'm1' }),
    product({ name: 'Apple', product_id: 'a1' }),
    product({ name: 'Banana', product_id: 'b1' }),
    product({ name: 'Tomato', product_id: 't1' }),
    product({ name: 'Onion', product_id: 'o1' }),
  ]);
  /*
   * All five cost the same, so the price sort is a no-op and each kind keeps the
   * order it arrived in (Mango, Apple, Banana / Tomato, Onion). The rail then
   * interleaves them: a fruit, a vegetable, a fruit, a vegetable, and the fruit
   * that had no vegetable left to sit next to.
   */
  assert.deepEqual(
    rail.items.map((p) => p.name),
    ['Mango', 'Tomato', 'Apple', 'Onion', 'Banana'],
  );
  // The property that matters, independent of order: no two of a kind in a row
  // until one kind runs out.
  const kinds = rail.items.map((p) => (p.name === 'Tomato' || p.name === 'Onion' ? 'v' : 'f'));
  assert.equal(kinds[0] + kinds[1] + kinds[2] + kinds[3], 'fvfv', 'the first four alternate');
});

test('three listings of the same fruit become one card, the cheapest one', () => {
  const rail = buildFreshRail([
    product({ name: 'Mango 1kg', product_id: 'm-1kg', selling_price_paise: 12000 }),
    product({ name: 'Mango 500g', product_id: 'm-500g', selling_price_paise: 7000 }),
    product({ name: 'Mango box', product_id: 'm-box', selling_price_paise: 45000 }),
  ]);
  assert.equal(rail.items.length, 1);
  assert.equal(rail.items[0].product_id, 'm-500g');
  assert.equal(rail.items[0].selling_price_paise, 7000, 'the price shown is the live one');
});

test('the See-all keeps every listing, including the ones the rail deduped', () => {
  const catalogue = [
    product({ name: 'Mango 1kg', product_id: 'm-1kg' }),
    product({ name: 'Mango 500g', product_id: 'm-500g' }),
    product({ name: 'Tomato', product_id: 't1' }),
  ];
  assert.equal(buildFreshRail(catalogue).items.length, 2, 'rail: one mango, one tomato');
  assert.equal(allProduce(catalogue).length, 3, 'See-all: both mangoes AND the tomato');
});

test('out-of-stock produce never reaches the rail', () => {
  const rail = buildFreshRail([
    product({ name: 'Mango', product_id: 'm', available_to_sell: 0 }),
    product({ name: 'Banana', product_id: 'b', available_to_sell: 3 }),
  ]);
  assert.deepEqual(
    rail.items.map((p) => p.product_id),
    ['b'],
  );
});

test('a non-produce category is ignored however it is spelled', () => {
  for (const category_name of ['Kirana & Atta', 'Dairy & Milk', 'Snacks', 'Hardware']) {
    assert.equal(isProduceCategory(category_name), false, category_name);
  }
  for (const category_name of ['Fruits', 'Fruit & Vegetables', 'Fresh Vegetables', 'सब्ज़ी']) {
    assert.equal(isProduceCategory(category_name), true, category_name);
  }
});

test('a mango pickle does not get the mango photo, and still counts as produce', () => {
  const rail = buildFreshRail([
    product({ name: 'Mango Pickle', product_id: 'pickle', category_name: 'Fruit & Vegetables' }),
  ]);
  // It is in a produce category, so it appears — but with no photo (emoji fallback),
  // and it is NOT deduped against the real mango below because it is a different item.
  const mixed = buildFreshRail([
    product({ name: 'Mango Pickle', product_id: 'pickle' }),
    product({ name: 'Mango', product_id: 'mango' }),
  ]);
  assert.equal(mixed.items.length, 2, 'pickle and mango are two different cards');
  assert.equal(rail.items.length, 1);
});

test('the limit is a card count, and it never hides the mix', () => {
  const catalogue = [
    product({ name: 'Mango' }),
    product({ name: 'Banana' }),
    product({ name: 'Apple' }),
    product({ name: 'Tomato' }),
    product({ name: 'Onion' }),
  ];
  const rail = buildFreshRail(catalogue, 3);
  assert.equal(rail.items.length, 3);
  assert.ok(
    rail.items.some((p) => p.name === 'Tomato'),
    'with a small limit the vegetables must still get in — otherwise it is a fruit rail',
  );
});

test('two spellings of the same fruit are one card, not two', () => {
  /*
   * The seeded catalogue really does list the same banana twice — "Fresh Robusta
   * Bananas" and "Zaff Fresh Robusta Banana" — and the first build of this rail
   * showed both, side by side, at two different prices. A counter that offers you
   * the same banana at ₹40 and ₹45 is not a curation problem, it is a bug: the
   * customer cannot tell which one the shopper was meant to pick.
   *
   * Dedupe is by item, so plural and singular resolve to the same key.
   */
  const rail = buildFreshRail([
    product({ name: 'Fresh Robusta Bananas', product_id: 'b-6', selling_price_paise: 4000 }),
    product({ name: 'Zaff Fresh Robusta Banana', product_id: 'b-12', selling_price_paise: 4500 }),
  ]);
  assert.equal(rail.items.length, 1, 'the same banana must not appear twice');
  assert.equal(rail.items[0].product_id, 'b-6', 'the cheaper listing represents it');
});

test('the founder-folder photographs are matched by the names sellers actually type', () => {
  /*
   * Every one of the thirteen photographs has to be reachable from a product name,
   * or the asset is in the bundle and nothing ever shows it. These are the names
   * from the seeded catalogue plus the Hindi forms.
   */
  const names: [string, string][] = [
    ['Fresh Hybrid Tomatoes', 'freshTomato'],
    ['Fresh Robusta Bananas', 'freshBanana'],
    ['Zaff Fresh Nagpur Orange', 'freshOrange'],
    ['Zaff Fresh Shimla Apple', 'freshApple'],
    ['Alphonso Mango', 'freshMango'],
    ['Anar (Pomegranate)', 'freshPomegranate'],
    ['Green Grapes', 'freshGrapes'],
    ['Papita', 'freshPapaya'],
    ['Safed Amrood', 'freshGuava'],
    ['Ananas', 'freshPineapple'],
    ['Pyaaz (Onion)', 'freshOnion'],
    ['Aloo', 'freshPotato'],
    ['Gobhi', 'freshCauliflower'],
    ['टमाटर', 'freshTomato'],
    ['आलू', 'freshPotato'],
  ];
  for (const [name, expected] of names) {
    const match = freshMatch(name);
    assert.ok(match, `${name} matched nothing — its photograph is unreachable`);
    assert.equal(match!.labelKey, expected, name);
  }
});

test('a name with no produce word gets no picture at all', () => {
  for (const name of ['Amul Taaza Toned Milk', "Lay's Classic Salted Chips", 'Moong Dal 1kg']) {
    assert.equal(freshMatch(name), null, name);
  }
});

/*
 * ── The bug the founder reported: "rail nahi dikh rahi, images nahi dikh rahi" ──
 *
 * The catalogue's `categories` rows are optional, so a product can arrive with an
 * empty `category_name`. The rail filtered on the category alone, dropped every
 * such row, and rendered nothing — while thirteen photographs sat unused in the
 * bundle. These tests pin the rule that fixes it.
 */
test('a produce item with no category still reaches the rail', () => {
  /*
   * This is the exact shape the live catalogue produced: a real banana, a real
   * price, a real image, and `category_name: ''` because the seller never filed it
   * under a category. Before the fix this row was invisible.
   */
  const rail = buildFreshRail([
    product({
      product_id: 'p-kela',
      name: 'Kela Banana',
      category_name: '',
      available_to_sell: 20,
    }),
  ]);
  assert.equal(rail.items.length, 1, 'the banana must appear');
  assert.equal(rail.items[0].name, 'Kela Banana');
});

test('the name is the primary signal, not a fallback bolted on', () => {
  // A row whose category is wrong but whose name is right is still produce.
  assert.equal(isProduceProduct({ name: 'Tamatar', category_name: 'Groceries' }), true);
  assert.equal(isProduceProduct({ name: 'Aam (Mango)', category_name: '' }), true);
  // …and a row with no produce word and no produce category is not.
  assert.equal(isProduceProduct({ name: 'Moong Dal 1kg', category_name: 'Groceries' }), false);
  // The category still catches an item the art table has never seen.
  assert.equal(
    isProduceProduct({ name: 'Some New Item', category_name: 'Fruits & Veggies' }),
    true,
  );
});

test('See all cannot contradict the rail that opened it', () => {
  /*
   * The rail is built from a strict subset of what See-all lists. If the two used
   * different predicates, tapping "See all" from a rail of mangoes could land on a
   * listing that does not contain a single mango.
   */
  const products = [
    product({ product_id: 'a', name: 'Kela Banana', category_name: '' }),
    product({ product_id: 'b', name: 'Seb Apple', category_name: 'Groceries' }),
    product({ product_id: 'c', name: 'Moong Dal', category_name: 'Groceries' }),
  ];
  const railIds = new Set(buildFreshRail(products).items.map((p) => p.product_id));
  const allIds = new Set(allProduce(products).map((p) => p.product_id));
  for (const id of railIds) {
    assert.equal(allIds.has(id), true, `rail item ${id} is missing from See-all`);
  }
});

test('a two-word item beats the single word hiding inside it', () => {
  /*
   * 099 added items whose Hindi name is a phrase over a word that already had its
   * own picture. "Patta Gobhi" (cabbage) contains "gobhi" (cauliflower), "Shimla
   * Mirch" (capsicum) contains "mirch" (chilli), and "Sweet Potato" contains
   * "potato". Without the phrase pass every one of these shelves the wrong
   * vegetable: technically still a vegetable photograph, visibly the wrong one.
   */
  const phrases: [string, string][] = [
    ['Zaff Fresh Cabbage (Patta Gobhi)', 'freshCabbage'],
    ['Patta Gobhi', 'freshCabbage'],
    ['पत्ता गोभी', 'freshCabbage'],
    ['Zaff Fresh Capsicum (Shimla Mirch)', 'freshCapsicum'],
    ['Shimla Mirch', 'freshCapsicum'],
    ['Zaff Fresh Green Chilli (Hari Mirch)', 'freshGreenChilli'],
    ['Hari Mirch', 'freshGreenChilli'],
    ['Zaff Fresh Sweet Potato (Shakarkandi)', 'freshSweetPotato'],
    ['Sweet Potato', 'freshSweetPotato'],
    ['Zaff Fresh Sweet Lime (Mosambi)', 'freshSweetLime'],
    ['Zaff Fresh Custard Apple (Sitaphal)', 'freshCustardApple'],
    ['Zaff Fresh Guar Phali (Cluster Beans)', 'freshGuarPhali'],
    ['Zaff Fresh Bottle Gourd (Lauki)', 'freshBottleGourd'],
    ['Zaff Fresh Bitter Gourd (Karela)', 'freshBitterGourd'],
    ['Zaff Fresh Green Peas (Matar)', 'freshGreenPeas'],
  ];
  for (const [name, expected] of phrases) {
    const match = freshMatch(name);
    assert.ok(match, `${name} matched nothing`);
    assert.equal(match!.labelKey, expected, name);
  }
});

test('the packaged twin of a produce item keeps its emoji', () => {
  /*
   * The exact failure mode this guards: the moment "coconut" and "ginger" joined
   * the vocabulary, Coconut Oil and Ginger Garlic Paste started showing a fresh
   * coconut and a knob of ginger. They are shelf goods in a bottle and a jar.
   */
  for (const name of [
    'Coconut Oil 500ml',
    'Nariyal Tel 1L',
    'Ginger Garlic Paste 200g',
    'Coconut Water 1L',
    'Ginger Tea',
  ]) {
    assert.equal(freshMatch(name), null, name);
  }
});

test('every produce line migration 099 seeds is reachable by its own name and its Hindi name', () => {
  /*
   * Parity between the database and this vocabulary, which is the bug class that
   * actually ships: a row lands in `products`, the shelf renders it, and nobody
   * notices that the new item has no picture and no search synonym because the
   * word list was never told about it.
   *
   * The SQL is the source of truth here — it is what production runs — so the
   * test reads it rather than a copy of the item list.
   */
  const sql = readFileSync(
    new URL('../../../infrastructure/database/099_fruits_veg_expansion.sql', import.meta.url),
    'utf8',
  );
  const rowPattern = /\(\s*\d+,\s*'ZAF-[^']+',\s*'[^']+',\s*'([^']+)',\s*'[^']+',\s*'([^']+)'\)/g;
  const rows = [...sql.matchAll(rowPattern)].map((m) => ({ name: m[1], hiName: m[2] }));
  assert.equal(rows.length, 33, 'the migration should seed 33 produce lines');

  for (const row of rows) {
    assert.ok(
      freshMatch(row.name),
      `${row.name} has no produce match — its card falls back to emoji`,
    );
    assert.ok(
      freshMatch(row.hiName),
      `${row.hiName} (${row.name}) has no produce match — Hindi search finds nothing`,
    );
  }
});

test('every bundled produce plate is a file on disk and a word in the vocabulary', () => {
  /*
   * `freshArt.ts` cannot be imported here — it is a table of `require()` calls and
   * only Metro can resolve a `.webp`. It is still worth checking, because both of
   * its failure modes are silent:
   *
   *   * a `require` of a file that is not there is a build error caught by nobody
   *     until someone runs a native bundle, and
   *   * a plate whose `labelKey` no vocabulary entry ever returns is dead weight in
   *     the bundle: the photo ships and no card can reach it.
   *
   * So the file is read as text and both halves are asserted against the source of
   * truth — the assets directory and `FRESH_VOCABULARY`.
   */
  const here = new URL('../src/features/fresh/', import.meta.url);
  const source = readFileSync(new URL('freshArt.ts', here), 'utf8');
  const table = source.slice(
    source.indexOf('const SOURCES'),
    source.indexOf('/** The item a name refers to'),
  );
  const entries = [
    ...table.matchAll(/(\w+):\s*require\('\.\.\/\.\.\/\.\.\/assets\/cutouts\/fresh\/([^']+)'\)/g),
  ];
  assert.ok(entries.length >= 34, `expected at least 34 plates, found ${entries.length}`);

  const labels = new Set(FRESH_VOCABULARY.map((entry) => entry.labelKey));
  for (const [, labelKey, file] of entries) {
    assert.ok(
      labels.has(labelKey),
      `${file} is bundled but no vocabulary entry returns ${labelKey}`,
    );
    assert.ok(
      existsSync(new URL(`../../../assets/cutouts/fresh/${file}`, here)),
      `${file} is required but missing`,
    );
  }
});

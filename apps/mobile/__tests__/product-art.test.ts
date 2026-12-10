/**
 * The card's picture fallback chain, pinned.
 *
 * A product card must never render blank. The chain is:
 *
 *   1. `image_url`  — the catalogue's own photo
 *   2. pack art     — bundled shots of the branded SKUs this store sells
 *   3. produce art  — bundled `Zaff Fresh` fruit/veg photographs
 *   4. emoji        — always renders
 *
 * These tests cover steps 2 and 3, which are pure functions over the product
 * name. The live DB had `image_url = null` on 11 of its 16 rows while this was
 * written, so steps 2–3 are not a nicety — they are most of what a customer
 * actually sees. Anything that silently stops matching here turns a catalogue of
 * photographs back into a wall of emoji, and nothing would fail loudly.
 *
 * The matcher under test is `packMatch` (the pure half in `packArtIndex.ts`),
 * not `packArtFor` — `require` of a `.webp` is a Metro transform and does not
 * exist under plain Node. `packArtFor` adds only a table lookup on top, and a
 * missing table entry returns `null` rather than throwing, so the rules pinned
 * here are the ones that decide what a card shows.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const { packMatch } = await import('../src/features/catalogue/packArtIndex.ts');
const { freshMatch } = await import('../src/features/fresh/freshArtIndex.ts');

/* ---------------------------------------------------------------------------
 * Pack art
 * ------------------------------------------------------------------------- */

test('pack art matches the four branded SKUs the catalogue actually had', () => {
  // These are the exact `products.name` strings from the live DB.
  const names = [
    'Tata Salt Vacuum Evaporated',
    'India Gate Basmati Rice Rozana',
    'Fortune Sunlite Refined Sunflower Oil',
    'Surf Excel Easy Wash Detergent',
  ];
  for (const name of names) {
    assert.ok(packMatch(name), `${name} should have a bundled pack shot`);
  }
});

test('pack art is loose the way a seller types it, not exact-match', () => {
  const canonical = packMatch('Tata Salt Vacuum Evaporated')?.labelKey;
  assert.equal(canonical, 'packTataSalt');
  // `packMatch` returns a fresh object each call, so compare identity, not refs.
  for (const spelling of ['tata salt 1kg', 'TATA SALT', 'Tata  Salt', 'Tata namak']) {
    assert.equal(packMatch(spelling)?.labelKey, canonical, `"${spelling}" should hit it`);
  }
});

test('pack art does not claim a brand it does not have', () => {
  // The failure mode that matters: a *different* salt getting Tata's picture.
  assert.equal(packMatch('Generic Iodised Salt 1kg'), null);
  // A different brand must not borrow Tata's bag.
  assert.notEqual(packMatch('India Gate Basmati Rice Rozana')?.labelKey, 'packTataSalt');
  // And the brand word alone is not enough — "Tata Tea" is not "Tata Salt".
  assert.equal(packMatch('Tata Tea Gold 250g'), null);
  // A1 and Amul are in the catalogue but have real `image_url`s from OFF.
  assert.equal(packMatch('Amul Taaza Toned Milk'), null);
  assert.equal(packMatch('Aashirvaad Shudh Chakki Atta'), null);
});

test('pack art is a pure function — same input, same output, no state', () => {
  const first = packMatch('Surf Excel Easy Wash Detergent')?.labelKey;
  assert.equal(first, 'packSurfExcel');
  for (let i = 0; i < 50; i += 1) {
    assert.equal(packMatch('Surf Excel Easy Wash Detergent')?.labelKey, first);
  }
});

/* ---------------------------------------------------------------------------
 * Produce art, with the watermelon gap closed
 * ------------------------------------------------------------------------- */

test('every Zaff Fresh fruit in the live catalogue resolves to a photograph', () => {
  // Verbatim `products.name` values for the eight fruit rows.
  const fruits = [
    'Zaff Fresh Robusta Banana',
    'Zaff Fresh Shimla Apple',
    'Zaff Fresh Pomegranate (Anar)',
    'Zaff Fresh Papaya (Papita)',
    'Zaff Fresh Green Grapes (Angoor)',
    'Zaff Fresh Nagpur Orange (Santra)',
    'Zaff Fresh Guava (Amrud)',
    'Zaff Fresh Watermelon (Tarbooz)',
  ];
  for (const name of fruits) {
    assert.ok(freshMatch(name), `${name} must match a produce photograph`);
  }
});

test('watermelon is a fruit, not a vegetable, in the produce vocabulary', () => {
  // The rail splits on `kind`; putting it in the vegetable list would have filed
  // Tarbooz next to the gobhi.
  const match = freshMatch('Watermelon (Tarbooz)');
  assert.ok(match);
  assert.equal(match.labelKey, 'freshWatermelon');
  assert.equal(match.kind, 'fruit');
});

test('watermelon matches in Hindi and romanised spellings the godown uses', () => {
  for (const spelling of ['Tarbooz', 'tarbooz', 'TARBOOZ', 'तरबूज़', 'तरबूज', 'tarbuj']) {
    assert.ok(freshMatch(spelling), `"${spelling}" should resolve to watermelon`);
  }
});

test('produce art still refuses shelf goods that merely name a fruit', () => {
  // The guard that keeps a watermelon *candy* from getting the fruit photo.
  assert.equal(freshMatch('Watermelon Candy'), null);
  assert.equal(freshMatch('Tarbooz Juice'), null);
  assert.equal(freshMatch('Watermelon Seeds'), null);
});

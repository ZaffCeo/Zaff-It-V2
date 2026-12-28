/**
 * Frequently-bought-together PDP rail — the display half of migration 257.
 *
 * The rail exists only when real baskets link the SKU to others:
 * `get_frequently_bought_together` returns buyable products by co-orders
 * (executable contract: scripts/test-sql-fbt.mjs), and the screen renders
 * nothing until rows exist — silence is the honest empty state, exactly
 * like the price-drop line. The rail reuses PdpSimilarRail/openRailItem/
 * addRailItem, so its add/open behaviour is the similar rail's.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, '..', 'src');
const read = (rel: string) => readFileSync(join(src, rel), 'utf8');

test('the PDP loads the co-purchase rail and renders it only with rows', () => {
  const screen = read('screens/customer/discovery/ProductDetailScreen.tsx');
  assert.match(
    screen,
    /rpc\('get_frequently_bought_together', \{ p_product_id: productId, p_limit: 6 \}\)/,
  );
  assert.match(screen, /\{boughtTogether\.length > 0 \? \(/);
  assert.match(screen, /title=\{t\.pdBoughtTogether\}/);
});

test('pdBoughtTogether exists in the type contract and every locale', () => {
  for (const rel of [
    'i18n/types.ts',
    'i18n/locales/en.ts',
    'i18n/locales/hi.ts',
    'i18n/locales/hi-Latn.ts',
    'i18n/locales/mwr.ts',
  ]) {
    assert.match(read(rel), /pdBoughtTogether/, `${rel} is missing pdBoughtTogether`);
  }
});

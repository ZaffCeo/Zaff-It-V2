/**
 * PDP Food Safety line — the display half of migration 256.
 *
 * The rule under test is silence: the licence line renders ONLY when the
 * selling merchant has an FSSAI licence on file. An absent line must never
 * look like a failed check, so the card takes a nullable label and the
 * screen only builds one from a non-empty licence returned by
 * `get_store_food_safety` (the executable contract lives in
 * scripts/test-sql-food-safety.mjs).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, '..', 'src');
const read = (rel: string) => readFileSync(join(src, rel), 'utf8');

test('the PDP fetches the licence by store and stays silent without one', () => {
  const screen = read('screens/customer/discovery/ProductDetailScreen.tsx');
  assert.match(screen, /rpc\('get_store_food_safety', \{ p_store_id: storeId \}\)/);
  assert.match(screen, /licence\s*\n?\s*\? translateTemplate\(t\.pdFoodSafety/);
  assert.match(screen, /foodSafetyLabel=\{foodSafetyLabel\}/);
});

test('the seller card renders the line only when a label exists', () => {
  const card = read('features/catalog/pdp/PdpSellerCard.tsx');
  assert.match(card, /foodSafetyLabel\?/);
  assert.match(card, /\{foodSafetyLabel \? \(/);
  assert.match(card, /shield-checkmark-outline/);
});

test('pdFoodSafety exists in the type contract and every locale', () => {
  for (const rel of [
    'i18n/types.ts',
    'i18n/locales/en.ts',
    'i18n/locales/hi.ts',
    'i18n/locales/hi-Latn.ts',
    'i18n/locales/mwr.ts',
  ]) {
    assert.match(read(rel), /pdFoodSafety/, `${rel} is missing pdFoodSafety`);
  }
});

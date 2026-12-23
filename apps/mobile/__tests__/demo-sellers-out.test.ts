/**
 * Nobody has onboarded on ZAFF-IT except ReSha Fashion. The other four
 * storefronts in production were seed data, and the home screen was telling
 * customers "5 verified partners in Makrana" (migration 135).
 *
 * The fix keeps the products and removes the sellers. These tests pin the three
 * things that makes honest:
 *
 *   - a demo shop is defined by *not being ReSha*, not by a list of ids that a
 *     future seed can quietly invalidate;
 *   - the catalogue is moved before it is deleted, and re-running is safe;
 *   - a customer's own order history keeps the shop name it was placed on.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const sql = readFileSync(
  new URL('../../../infrastructure/database/135_demo_sellers_out.sql', import.meta.url),
  'utf8',
);
const flat = sql.replace(/\s+/g, ' ');

const homeData = readFileSync(new URL('../src/features/home/homeData.ts', import.meta.url), 'utf8');
const zaffAds = readFileSync(
  new URL('../src/features/home/hooks/useZaffAds.ts', import.meta.url),
  'utf8',
);

test('the demo set is "everyone who is not ReSha", not a list', () => {
  assert.match(
    flat,
    /update public\.stores s set is_demo = true,[\s\S]{0,200}m\.phone <> '\+919251361400'/,
  );
  assert.match(
    flat,
    /update public\.merchants m set is_demo = true,[\s\S]{0,160}m\.phone <> '\+919251361400'/,
  );
  /* Assumed nothing about ids: the QA shop came from a sign-up, not a seed. */
  assert.ok(!/33333333-3333-4333-8333/.test(sql), 'do not hard-code seed ids');
});

test('ReSha is asserted, not assumed', () => {
  assert.match(flat, /raise exception '135: ReSha Fashion is missing or was marked demo/);
});

test('the house shop is its own merchant', () => {
  /* Reusing a demo merchant would rename "Marwar Fresh Mart" and leave that name
     in invoices, payouts and audit rows. */
  assert.match(flat, /insert into public\.merchants[\s\S]{0,400}'ZAFF-IT Store'/);
  assert.match(
    flat,
    /set name = 'ZAFF-IT Fresh', merchant_id = '13500000-0000-4000-8000-000000000001'/,
  );
});

test('the catalogue is copied, and the demo rows are retired not deleted', () => {
  const merge = flat.slice(
    flat.indexOf('for r in select sp.*'),
    flat.indexOf('delete from public.store_products sp'),
  );
  assert.ok(merge.includes('on conflict (store_id, product_id) do update'));
  assert.match(
    merge,
    /least\(public\.store_products\.selling_price_paise, excluded\.selling_price_paise\)/,
  );
  assert.match(merge, /on_hand_qty = public\.inventory\.on_hand_qty \+ excluded\.on_hand_qty/);
  /* Stock is carried only from a row that is still for sale; that gate is also
     what makes a second run a no-op instead of doubling the shelf. */
  assert.match(merge, /where i\.store_product_id = r\.id and r\.is_available = true/);
  /* `order_items` references these rows by foreign key — deleting them would
     either fail (it did, in production) or erase a past order's line. They are
     retired instead: unavailable, on a store that is inactive. */
  assert.ok(
    !/delete from public\.store_products/.test(sql),
    'a demo store_product with order history cannot be deleted',
  );
  assert.match(
    flat,
    /update public\.store_products sp set is_available = false[\s\S]{0,120}where s\.id = sp\.store_id and s\.is_demo = true/,
  );
});

test('a customer keeps the shop name on their own past order', () => {
  assert.match(
    flat,
    /or exists \( select 1 from public\.orders o where o\.store_id = stores\.id and o\.customer_id = auth\.uid\(\) \)/,
    'without this, history renders a fallback name nobody chose',
  );
});

test('the partner count cannot count the house or a demo row', () => {
  const fn = flat.slice(flat.indexOf('create or replace function public.count_verified_partners'));
  assert.match(fn, /s\.is_active = true/);
  assert.match(fn, /s\.is_house = false/);
  assert.match(fn, /s\.is_demo = false/);
});

test('the home rail asks for partners, not for every active store', () => {
  assert.match(
    zaffAds,
    /\.eq\('is_active', true\)\s*\.eq\('is_demo', false\)\s*\.eq\('is_house', false\)/,
  );
});

test('the offline fallback stops inventing sellers', () => {
  const block = homeData.slice(
    homeData.indexOf('export const FALLBACK_STORES'),
    homeData.indexOf('export const FALLBACK_PRODUCTS'),
  );
  assert.ok(block.includes("name: 'ZAFF-IT Fresh'"));
  assert.ok(block.includes("name: 'ReSha Fashion'"));
  for (const invented of [
    'Makrana Super Kirana',
    'Marwar Fresh Mart',
    'Marwar Kirana & General Store',
  ]) {
    assert.ok(!block.includes(invented), `fallback still names ${invented}`);
  }
  /* And no fallback product points at a store that is no longer listed. */
  assert.ok(!homeData.includes("store_id: 'str_makrana_kirana_01'"));
  assert.ok(!homeData.includes("store_name: 'Marwar Kirana & General Store'"));
});

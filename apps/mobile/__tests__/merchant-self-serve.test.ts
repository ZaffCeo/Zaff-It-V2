/**
 * ReSha (and every seeded shop) can now put its own products on the shelf. Two
 * halves, and neither is safe alone:
 *
 *   - `132_merchant_self_serve_catalog.sql` is the permission model. The tempting
 *     shortcut — letting merchants INSERT into `products` — cannot express "reuse
 *     the row if it exists", lets one shop edit another's product, and duplicates
 *     SKUs; so the write is a SECURITY DEFINER function whose identity comes from
 *     the OTP-verified phone, not from anything the client sends.
 *   - `rupeeInput.ts` is the arithmetic between a keyboard and an INTEGER column
 *     of paise, where one decimal point is a 100× pricing error.
 *
 * Both are text/logic assertions: the SQL is checked for the guards it must keep,
 * and the money conversion is exercised directly.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { rupeesToPaise, wholeUnits } from '../src/features/merchant/rupeeInput.ts';

const sql = readFileSync(
  new URL('../../../infrastructure/database/132_merchant_self_serve_catalog.sql', import.meta.url),
  'utf8',
);
const code = sql.replace(/--[^\n]*/g, ' ');

test('the shop is claimed by the verified phone, never by a parameter', () => {
  assert.ok(
    code.includes('from auth.users u where u.id = v_uid'),
    'the phone must be read from auth.users, not from the request',
  );
  assert.ok(
    !/create or replace function public\.merchant_claim_account\s*\([^)]*p_phone/.test(code),
    'the claim function must not accept a phone number argument',
  );
  assert.ok(
    code.includes('where id = v_merchant.id\n     and owner_user_id is null'),
    'the claim is no longer one-shot',
  );
  assert.ok(code.includes("'already_claimed'"), 'a second claimant is not refused');
  assert.ok(code.includes("'ambiguous_merchant'"), 'two shops on one number are not refused');
});

test('the claim adds the merchant role without dropping the others', () => {
  assert.ok(code.includes('insert into public.user_roles'), 'no role is granted');
  assert.ok(
    code.includes('on conflict (user_id, role) do nothing'),
    'the role grant is no longer additive',
  );
  assert.ok(
    !/update public\.profiles\s+set role/.test(code),
    'the old replace-the-profile-role write came back',
  );
});

test('product creation is a definer function, not an open INSERT policy', () => {
  assert.ok(code.includes('create or replace function public.merchant_create_product'));
  const fn = code.slice(code.indexOf('create or replace function public.merchant_create_product'));
  assert.ok(fn.includes('security definer'), 'the function lost SECURITY DEFINER');
  assert.ok(
    fn.includes('public.is_merchant_owner_of_store(p_store_id) or public.is_admin()'),
    'the ownership check is gone — any signed-in user could stock any shop',
  );
  assert.ok(
    !/policy[^\n]*products[^\n]*merchant/i.test(sql),
    'an INSERT policy was added to products',
  );
  assert.ok(
    fn.includes('revoke all on function public.merchant_create_product')
      ? true
      : code.includes('revoke all on function public.merchant_create_product'),
    'the function is callable by anon',
  );
  assert.ok(
    !code.includes('grant execute on function public.merchant_create_product') ||
      code.includes('to authenticated'),
    'the grant is not limited to authenticated',
  );
});

test('the shelf write reuses a shared product and refuses duplicate names', () => {
  const fn = code.slice(code.indexOf('create or replace function public.merchant_create_product'));
  assert.ok(fn.includes('where lower(btrim(p.name)) = lower(v_name)'), 'find-or-create is gone');
  assert.ok(fn.includes("'name_already_on_shelf'"), 'a shop can create two products with one name');
  assert.ok(fn.includes('insert into public.inventory'), 'the shelf row would have no stock');
  assert.ok(
    fn.includes("'price_above_mrp'"),
    'a price above MRP is no longer refused with an explanation',
  );
});

test('rupees become paise, and never a tenth of one', () => {
  assert.equal(rupeesToPaise('30'), 3000);
  assert.equal(rupeesToPaise('₹30'), 3000);
  assert.equal(rupeesToPaise('1,899'), 189900);
  assert.equal(rupeesToPaise('30.5'), 3050);
  assert.equal(rupeesToPaise('0'), null);
  assert.equal(rupeesToPaise(''), null);
  assert.equal(rupeesToPaise('abc'), null);
  /* The failure this guards: typing the rupee figure into a paise field. */
  assert.notEqual(rupeesToPaise('30'), 30);
});

test('stock is whole units', () => {
  assert.equal(wholeUnits('12'), 12);
  assert.equal(wholeUnits(''), 0);
  assert.equal(wholeUnits('12 pcs'), 12);
});

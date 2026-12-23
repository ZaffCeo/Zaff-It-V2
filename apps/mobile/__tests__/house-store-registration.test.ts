/**
 * "Koi number nahi daalo" — and Zaff Fresh is a seller we register, not a
 * permanent exception (migration 136).
 *
 * Two rules, both easy to break later by accident:
 *
 *   1. No invented phone number may sit in `merchants.phone` or `stores.phone`.
 *      A placeholder passes NOT NULL and fails every call button, rider contact
 *      and invoice it reaches.
 *   2. `is_house` means "ours, not yet registered" — not "never a seller". The
 *      handoff is `claim_house_store()`, and after it the shop must be an
 *      ordinary seller: counted, visible, and on the ordinary commission rule.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const sql = readFileSync(
  new URL('../../../infrastructure/database/136_no_placeholder_phone.sql', import.meta.url),
  'utf8',
);
const flat = sql.replace(/\s+/g, ' ');

test('the phone columns actually allow "we do not have it yet"', () => {
  assert.ok(/alter table public\.merchants alter column phone drop not null/.test(flat));
  assert.ok(/alter table public\.stores alter column phone drop not null/.test(flat));
  /* NULL, never '': an empty string passes NOT NULL and fails every `tel:` link. */
  assert.match(flat, /set phone = null, updated_at = now\(\)/);
});

test('the placeholder is erased and cannot come back', () => {
  const guard = flat.slice(flat.indexOf('do $$ declare v_bad'));
  assert.match(guard, /phone = '\+919999900000'/);
  assert.match(
    guard,
    /phone ~ '\^\\\+91\(\.\)\\1\{9\}\$'/,
    'all-same-digit numbers are placeholders too',
  );
  assert.match(
    guard,
    /raise exception '136: % placeholder phone number\(s\) still in the database'/,
  );
});

test('the house shop is operated by us, after registration', () => {
  const fn = flat.slice(flat.indexOf('create or replace function public.claim_house_store'));
  assert.match(fn, /if not public\.is_admin\(\) then raise exception 'Admin access required';/);
  /* The phone comes from the verified auth row, not from a parameter. */
  assert.match(fn, /select u\.phone into v_phone from auth\.users u where u\.id = v_user/);
  assert.ok(!/p_phone/.test(fn), 'the caller must not be able to supply the number');
  assert.match(fn, /set phone = v_phone,[\s\S]{0,140}is_house = false/);
  assert.match(fn, /not_a_house_store/, 'a real seller shop must not be claimable this way');
  assert.match(fn, /phone_taken/, 'one line, one shop');
  assert.match(fn, /'house_store_claimed'/, 'the handoff is audited');
});

test('after the handoff it is an ordinary seller, fee included', () => {
  /* No 0% special case for a shop we own: the ledger and the payout report must
     not need to know who owns a shop. The claim flips is_house off, which is what
     makes the partner count and the commission rule treat it like ReSha. */
  assert.ok(!/seller_commission_rate_bps/.test(sql), 'do not special-case commission here');
  assert.match(flat, /is_house = false,[\s\S]{0,80}is_active = true/);
});

test('the client types say what the database says', () => {
  const types = readFileSync(
    new URL('../../../packages/shared/src/types.ts', import.meta.url),
    'utf8',
  );
  const merchant = types.slice(
    types.indexOf('export interface Merchant'),
    types.indexOf('export interface Store'),
  );
  assert.match(merchant, /phone: string \| null;/);
  assert.match(merchant, /is_house: boolean;/);
  assert.match(merchant, /is_demo: boolean;/);
  const store = types.slice(
    types.indexOf('export interface Store'),
    types.indexOf('export interface Category'),
  );
  assert.match(store, /phone: string \| null;/);
});

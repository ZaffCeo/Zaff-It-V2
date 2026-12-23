/**
 * The handling fee was approved on 2026-11-26 (docs/product/handling-fee.md §7):
 * ₹9 flat, ₹15 below ₹149, Pro waives both, no platform fee, peak surcharge off.
 *
 * This file pins the *safety* properties of the migration that starts it, because
 * the money path is the one place a mistake is measured in customers:
 *
 *   - it must not change what anyone is charged today (shadow only);
 *   - the numbers must be configuration, not another hardcoded CASE;
 *   - the logging must never be able to fail an order;
 *   - the log itself must not be readable by customers, sellers or anon.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const sql = readFileSync(
  new URL('../../../infrastructure/database/133_handling_fee_shadow.sql', import.meta.url),
  'utf8',
);
const code = sql.replace(/--[^\n]*/g, ' ');

test('the approved numbers are configuration on the zone', () => {
  const expected: [string, string][] = [
    ['handling_fee_paise', '900'],
    ['small_cart_threshold_paise', '14900'],
    ['small_cart_fee_paise', '1500'],
    ['peak_surcharge_paise', '0'],
  ];
  for (const [column, value] of expected) {
    const re = new RegExp(`add column if not exists ${column}[^,]*default ${value}`, 'i');
    assert.match(code.replace(/\s+/g, ' '), re, `${column} must default to ${value} paise`);
  }
  assert.match(
    code.replace(/\s+/g, ' '),
    /handling_waived_for_pro\s+BOOLEAN NOT NULL DEFAULT true/i,
  );
});

test('no rupee of what a customer pays changes in this migration', () => {
  /* The whole point of the shadow week. If this file ever redefines the pricing
     RPC, the charge changes without the client showing it — which is the drip
     pricing a quick-commerce rival was fined for. */
  for (const fn of ['place_order', 'cart_preview', 'compute_order_fees']) {
    assert.ok(
      !new RegExp(`create or replace function public\\.${fn}`, 'i').test(code),
      `${fn} is redefined here — that is a charge change, not a shadow log`,
    );
  }
  assert.ok(
    /after insert on public\.orders/i.test(code),
    'the shadow must hang off INSERT, not rewrite existing rows',
  );
});

test('a logging failure can never take an order down', () => {
  const fn = code.slice(code.indexOf('function public.log_order_fee_shadow'));
  assert.ok(fn.includes('exception'), 'the trigger body has no exception handler');
  assert.ok(
    /when others then[\s\S]{0,200}return NEW;/.test(fn),
    'the exception path must return NEW so the order stands',
  );
});

test('the shadow table is admin-read only', () => {
  assert.ok(code.includes('alter table public.order_fee_shadow enable row level security'));
  assert.ok(code.includes('revoke all on table public.order_fee_shadow from anon, authenticated'));
  assert.ok(
    /create policy order_fee_shadow_admin_read[\s\S]{0,160}using \(public\.is_admin\(\)\)/.test(
      code,
    ),
    'the only policy must be admin-scoped',
  );
});

test('the design decisions the numbers came from are written down with them', () => {
  /* The migration is what a future reader opens first; it has to say why 9/15/149
     and that the charge is still the old one. */
  assert.ok(sql.includes('docs/product/handling-fee.md'), 'no pointer to the design');
  assert.ok(
    sql.includes('Does **not** change a single rupee'),
    'the shadow-only promise is missing',
  );
  assert.ok(sql.includes('drip pricing'), 'the reason the charge cannot flip early is missing');
});

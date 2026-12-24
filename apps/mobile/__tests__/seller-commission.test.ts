/**
 * Sellers who do not subscribe pay per order, and this is the file that stops
 * the rule from drifting: 5% of the item subtotal, capped at ₹250, plus 18% GST
 * on that commission (migration 134, docs/product/seller-subscriptions.md §14).
 *
 * The old rule was a flat ₹7 — 23% of a ₹30 soap and 0.24% of a ₹2,899 suit.
 * The tests below pin the four things that make the new one safe to charge:
 *
 *   - the base is the *item* subtotal, never delivery/handling/tax;
 *   - the cap exists, so one expensive parcel cannot cost ₹500;
 *   - a paid plan is 0%, and that answer comes from exactly one function;
 *   - the ledger, the invoice line and the console all read the same numbers.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const sql = readFileSync(
  new URL('../../../infrastructure/database/134_seller_commission.sql', import.meta.url),
  'utf8',
);
const flat = sql.replace(/\s+/g, ' ');

/** The body of one SQL function, so a later section cannot satisfy an assertion. */
const fnBody = (name: string, endMarker: string): string => {
  const start = flat.indexOf(`create or replace function public.${name}`);
  const end = flat.indexOf(endMarker, start);
  return flat.slice(start, end === -1 ? undefined : end);
};

test('the approved numbers are one row, not a scattered CASE', () => {
  assert.match(flat, /rate_bps INTEGER NOT NULL DEFAULT 500/);
  assert.match(flat, /cap_paise INTEGER NOT NULL DEFAULT 25000/);
  assert.match(flat, /gst_bps INTEGER NOT NULL DEFAULT 1800/);
  assert.match(flat, /paid_plan_rate_bps INTEGER NOT NULL DEFAULT 0/);
});

test('a rate change is announced before it is charged', () => {
  /* Charged from seven days out: during the window the flat fee still applies,
     so the merchant keeps getting billed and is never surprised. */
  assert.match(flat, /charged_from TIMESTAMPTZ NOT NULL DEFAULT now\(\) \+ interval '7 days'/);
  assert.match(
    flat,
    /if public\.seller_commission_live\(\) then[\s\S]{0,400}else[\s\S]{0,400}flat_legacy/,
    'the accrual must branch between the live rule and the legacy flat fee',
  );
});

test('the commission is taken from the item subtotal only', () => {
  const fn = fnBody(
    'compute_seller_commission',
    'revoke all on function public.seller_commission_live',
  );
  assert.match(fn, /v_base INTEGER := greatest\(coalesce\(p_base_paise, 0\), 0\)/);
  assert.ok(
    !/delivery_fee_paise|handling_fee_paise|tax_paise|tip_paise/.test(fn),
    'delivery, handling, tax and tip were never the seller’s money',
  );
  /* least() is the cap. Without it a ₹10,000 order would pay ₹500. */
  assert.match(fn, /least\(v_base::numeric \* v_bps \/ 10000\.0, v_cfg\.cap_paise::numeric\)/);
  assert.match(fn, /v_gst := round\(v_comm::numeric \* v_cfg\.gst_bps \/ 10000\.0\)/);
  assert.match(fn, /total_paise := v_comm \+ v_gst/);
});

test('one function decides whether a store pays anything', () => {
  const fn = fnBody(
    'store_has_paid_plan',
    'create or replace function public.seller_commission_rate_bps',
  );
  assert.ok(
    fn.includes("if to_regclass('public.seller_subscriptions') is null then return false;"),
  );
  assert.match(fn, /ss\.status = 'active'/);
  const rate = fnBody(
    'seller_commission_rate_bps',
    'create or replace function public.compute_seller_commission',
  );
  assert.match(
    rate,
    /if public\.store_has_paid_plan\(p_store_id\) then return v_cfg\.paid_plan_rate_bps;/,
  );
  /* The per-merchant override is null-means-default, so an unset column can
     never read as 0% and give a shop free selling. */
  assert.match(rate, /return coalesce\(v_override, v_cfg\.rate_bps\)/);
});

test('the ledger stays the single source of payout truth', () => {
  const trig = fnBody(
    'trg_seller_earnings_on_delivered',
    'drop trigger if exists trg_seller_earnings',
  );
  assert.match(
    trig,
    /if NEW\.status = 'delivered' and OLD\.status is distinct from 'delivered' then/,
  );
  assert.match(
    trig,
    /where order_id = NEW\.id and entry_type = 'order_credit'/,
    'no idempotency guard',
  );
  assert.match(
    trig,
    /coalesce\(NEW\.subtotal_paise, 0\), v_fee, coalesce\(NEW\.subtotal_paise, 0\) - v_fee, 'pending'/,
    'gross - commission must equal net, or reconcile_settlements will scream',
  );
  assert.ok(
    trig.includes('on conflict (order_id) do nothing'),
    'the invoice row must be idempotent too',
  );
});

test('a refund reduces the invoice line without moving money twice', () => {
  const fn = fnBody(
    'trg_seller_commission_refund',
    'revoke all on function public.trg_seller_commission_refund',
  );
  /* 093 already reverses the seller's net, which is net of commission. This
     trigger must therefore only adjust reporting — no ledger row. */
  assert.ok(!fn.includes('settlement_ledger'), 'the refund mirror must not write the ledger');
  assert.match(fn, /if v_target > v_charge\.reversed_paise then/);
  assert.match(fn, /exception when others then return NEW;/);
});

test('the merchant and the admin can read it, nobody else can write it', () => {
  assert.ok(
    flat.includes('alter table public.seller_commission_charges enable row level security'),
  );
  assert.ok(
    flat.includes('revoke all on table public.seller_commission_charges from anon, authenticated'),
  );
  assert.match(
    flat,
    /create policy seller_commission_charges_owner_read[\s\S]{0,400}m\.owner_user_id = auth\.uid\(\)/,
  );
  assert.match(
    flat,
    /create policy seller_commission_charges_owner_read[\s\S]{0,500}or public\.is_admin\(\)/,
  );
  assert.ok(
    flat.includes('if not public.is_admin() then raise exception'),
    'the config RPC has no gate',
  );
  assert.ok(
    flat.includes("'seller_commission_config_updated'"),
    'the rate change must be auditable',
  );
});

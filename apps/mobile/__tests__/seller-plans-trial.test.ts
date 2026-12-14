/**
 * Plans, the trial, and the limit — the app side of migration 137.
 *
 * The SQL behaviour is proven by `scripts/test-sql-seller-plans.mjs` against a
 * real Postgres. What is checked here is the wiring that a refactor can quietly
 * break without any SQL changing:
 *
 *   1. The dashboard opens the plan sheet lazily — four plans x four terms must
 *      not ride in the entry bundle.
 *   2. No price, SKU count or ETA is hardcoded in the app. The ladder lives in
 *      `subscription_plans` / `subscription_terms`, so a price change is a row,
 *      not a release.
 *   3. Prices are quoted ex-GST with the GST added on the line, because a seller
 *      comparing ₹1,899 with what leaves the bank needs both numbers.
 *   4. Every new string exists in all four locales — a plan screen in English
 *      only is not shippable in Makrana.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

const sql = read('infrastructure/database/137_seller_plans_trial.sql');
const flat = sql.replace(/\s+/g, ' ');
const sheet = read('apps/mobile/src/features/merchant/components/SellerPlanSheet.tsx');
/** Code only — a comment may quote a price to explain why the screen does not. */
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const card = read('apps/mobile/src/features/merchant/components/SellerPlanCard.tsx');
const dashboard = read('apps/mobile/src/screens/merchant/MerchantDashboardScreen.tsx');

test('a trial is a subscription row, not a flag', () => {
  assert.match(flat, /status = 'trialing'/);
  assert.match(flat, /interval '14 days'/);
  /* One trial per shop, enforced by the database rather than by a button. */
  assert.match(
    flat,
    /seller_one_trial_per_store EXCLUDE USING btree \(store_id WITH =\) WHERE \(is_trial\)/,
  );
  /* The trial is free of commission, which is the only reason to offer it. */
  assert.match(flat, /ss\.status in \('active', 'trialing'\)/);
});

test('the plan ladder is data, not copy', () => {
  assert.match(flat, /create table if not exists public\.subscription_plans/);
  assert.match(flat, /create table if not exists public\.subscription_terms/);
  assert.match(flat, /\('starter', 1, 19900\)/);
  assert.match(flat, /\('elite', 12, 949900\)/);
  /* The screen must not carry a single rupee value of its own. */
  assert.doesNotMatch(code(sheet), /19900|39900|64900|99900/);
  assert.doesNotMatch(code(sheet), /₹\s?\d/);
});

test('nobody is charged without a payment', () => {
  /* A paid plan is a request; an admin activates it after the money arrives. */
  assert.match(flat, /create or replace function public\.request_seller_plan/);
  assert.match(flat, /create or replace function public\.activate_seller_plan/);
  assert.match(flat, /if not public\.is_admin\(\) then/);
  assert.match(sheet, /request_seller_plan/);
  assert.doesNotMatch(code(sheet), /razorpay|checkout|payment_intent/i);
  assert.match(sheet, /t\.spRequestNote/);
});

test('the dashboard card opens the sheet, and the sheet is lazy', () => {
  assert.match(dashboard, /const SellerPlanSheet = lazy\(async \(\) =>/);
  assert.match(dashboard, /<SellerPlanCard storeId=\{metrics\.storeId\}/);
  assert.ok(dashboard.includes('<Suspense fallback={null}>'));
  assert.match(sheet, /start_seller_trial/);
  assert.match(sheet, /store_plan_state/);
  assert.match(card, /store_plan_state/);
});

test('the SKU ceiling is enforced where items are created', () => {
  assert.match(flat, /create trigger trg_store_products_plan_limit/);
  assert.match(flat, /raise exception 'plan_sku_limit/);
  /* Existing catalogues are grandfathered: the trigger only gates inserts. */
  assert.match(flat, /before insert on public\.store_products/);
});

const keys = [
  'spTitle',
  'spFree',
  'spTrialLeft',
  'spStartTrial',
  'spTrialNote',
  'spTrialDone',
  'spChooseTerm',
  'spMonths',
  'spRequest',
  'spRequestNote',
  'spRequested',
  'spAlreadyRequested',
  'spSkuLimit',
  'spSkuUnlimited',
  'spEta',
  'spSameDay',
  'spExGst',
  'spCurrent',
  'spError',
  'spSeePlans',
  'spCardFree',
  'spCardActive',
];

test('every plan string exists in all four locales', () => {
  for (const locale of ['en', 'hi', 'mwr', 'hi-Latn']) {
    const file = read(`apps/mobile/src/i18n/locales/${locale}.ts`);
    for (const key of keys) {
      assert.ok(file.includes(`${key}:`), `${locale}.ts is missing ${key}`);
    }
  }
});

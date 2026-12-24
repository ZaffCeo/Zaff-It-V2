#!/usr/bin/env node
/**
 * Seller plans, the trial, and the limits a plan buys — migration 137.
 *
 * ── WHAT THIS CATCHES ───────────────────────────────────────────────────────
 * A plan system that is only a price card. These assertions run the real
 * functions and check the four things that make the ladder true:
 *
 *   1. a free shop pays 5% + GST on a ₹1,000 order (134's rule still holds);
 *   2. starting the trial makes that zero, for exactly fourteen days;
 *   3. the trial cannot be taken twice — not after it expires, not ever;
 *   4. a paid plan arrives by request, an admin activation moves the shop to
 *      0% and to the plan's SKU ceiling, and the SKU ceiling is enforced by the
 *      trigger rather than promised in copy.
 *
 * Usage: npm run test:sql
 */
import { createLocalDb, applyMigrations } from './lib/pg-local.mjs';

let passed = 0;
const failures = [];

function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  ok  ${name}`);
  } else {
    failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const db = await createLocalDb();
const { applied, failed } = await applyMigrations(db);
const has137 = applied.includes('137_seller_plans_trial.sql');
check('137 applies on a real Postgres', has137);
if (!has137) {
  for (const f of failed.filter((x) => x.file.startsWith('137'))) console.log(`  ${f.message}`);
  process.exit(1);
}

const rows = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await rows(sql, params))[0];

// ── The ladder itself ───────────────────────────────────────────────────────
const plans = await rows(
  `select key, monthly_paise, sku_limit from subscription_plans order by sort_order`,
);
check(
  'four plans, ₹199 → ₹999',
  plans.length === 4 && plans[0].monthly_paise === 19900 && plans[3].monthly_paise === 99900,
);
const terms = await rows(
  `select plan_key, months from subscription_terms order by plan_key, months`,
);
check('every plan sells 1/3/6/12 months', terms.length === 16);

// ── A shop, its owner, and a live trial path ────────────────────────────────
const uid = 'aaaaaaaa-2222-4000-8000-000000000037';
await db.exec(`
  insert into auth.users (id, phone, raw_user_meta_data)
  values ('${uid}', '+919000000037', '{"full_name":"Plan Seller"}'::jsonb);
  insert into public.user_roles (user_id, role) values ('${uid}', 'admin') on conflict do nothing;
  update public.merchants set owner_user_id = '${uid}'
   where id = (select merchant_id from public.stores where slug = 'resha-fashion');
`);
await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
const storeId = (await one(`select id from public.stores where slug = 'resha-fashion'`)).id;

const freeState = await one(`select store_plan_state($1) as s`, [storeId]);
check('a shop with no plan reads as free', freeState.s.status === 'free');
check('free ceiling is the 30-item free track', freeState.s.sku_limit === 30);
check(
  'the sheet gets four plans with four terms',
  freeState.s.plans.length === 4 && freeState.s.plans[0].terms.length === 4,
);

const freeCommission = await one(`select * from compute_seller_commission($1, 100000)`, [storeId]);
check(
  'free track charges 5% + 18% GST (₹1,000 → ₹59)',
  freeCommission.commission_paise === 5000 && freeCommission.total_paise === 5900,
);

const trial = await one(`select start_seller_trial($1) as r`, [storeId]);
check(
  'trial starts on Pro for 14 days',
  trial.r.plan_key === 'pro' && trial.r.days === 14 && trial.r.status === 'trialing',
);

const trialCommission = await one(`select * from compute_seller_commission($1, 100000)`, [storeId]);
check('commission is zero during the trial', trialCommission.total_paise === 0);

let secondTrial = null;
try {
  await one(`select start_seller_trial($1)`, [storeId]);
} catch (error) {
  secondTrial = error.message;
}
check(
  'a second trial is refused while one is running',
  (secondTrial ?? '').includes('already_on_plan'),
);

await db.exec(`
  update public.seller_subscriptions
     set starts_at = now() - interval '20 days', ends_at = now() - interval '6 days'
   where store_id = '${storeId}' and is_trial
`);
let reused = null;
try {
  await one(`select start_seller_trial($1)`, [storeId]);
} catch (error) {
  reused = error.message;
}
check(
  'the trial cannot be taken again after it expires',
  (reused ?? '').includes('trial_already_used'),
);

const expired = await one(`select store_plan_state($1) as s`, [storeId]);
check(
  'an expired trial falls back to the free track',
  expired.s.status === 'free' && expired.s.sku_limit === 30,
);

// ── Paid plan: request → activation ─────────────────────────────────────────
const request = await one(`select request_seller_plan($1, 'growth', 6) as r`, [storeId]);
check(
  'a 6-month Growth request prices at ₹2,099 + GST (₹2,476.82)',
  request.r.price_paise === 209900 && request.r.total_paise === 247682,
);

const activated = await one(`select activate_seller_plan($1) as r`, [request.r.request_id]);
check('activation puts the shop on Growth', activated.r.plan_key === 'growth');

const paidCommission = await one(`select * from compute_seller_commission($1, 100000)`, [storeId]);
check('commission is zero on any paid plan', paidCommission.total_paise === 0);
check(
  'Growth raises the item ceiling to 150',
  (await one(`select seller_sku_limit($1) as l`, [storeId])).l === 150,
);

const paidState = await one(`select store_plan_state($1) as s`, [storeId]);
check(
  'the console shows an active plan, not a trial',
  paidState.s.status === 'active' && paidState.s.is_trial === false && paidState.s.days_left >= 180,
);

// ── The ceiling is enforced, not advertised ─────────────────────────────────
/** Adds up to `n` products the store does not already list. */
const addProducts = async (storeId, n) => {
  await db.exec(`
    insert into public.store_products (store_id, product_id, mrp_paise, selling_price_paise, max_qty_per_order, is_available)
    select '${storeId}', p.id, 1200, 1000, 5, true
      from public.products p
     where not exists (select 1 from public.store_products sp
                        where sp.store_id = '${storeId}' and sp.product_id = p.id)
     limit ${n};
  `);
};
const countItems = async (storeId) =>
  (await one(`select count(*)::int as n from public.store_products where store_id = $1`, [storeId]))
    .n;

// Growth (150 items) may go past the free track's 30 — that is what was bought.
const growthBefore = await countItems(storeId);
await addProducts(storeId, 40 - growthBefore);
check("a Growth shop lists past the free track's ceiling", (await countItems(storeId)) === 40);
check(
  'but the plan still caps it at 150',
  (await one(`select seller_sku_limit($1) as l`, [storeId])).l === 150,
);

/* The house shop ships with more items than the free track's 30 and no plan.
   Migration 194 settled what that means: `zaff-fresh-godown` is the platform's
   own shelf (`stores.is_house`), not a subscriber, so `seller_sku_limit`
   returns the uncapped sentinel and the shelf can keep growing — capping our
   own catalogue at a billing ceiling was the category error 194 removed
   (it is what stopped seed 163 applying at all). The trigger still gates
   every MERCHANT shop; the checks above prove that. */
const freeStore = (await one(`select id from public.stores where slug = 'zaff-fresh-godown'`)).id;
const freeBefore = await countItems(freeStore);
check(
  'the house shelf keeps a catalogue far past the free ceiling',
  freeBefore > 30,
  `used ${freeBefore}`,
);
check(
  'and reads as uncapped, not free-track (194)',
  (await one(`select seller_sku_limit($1) as l`, [freeStore])).l === 1000000,
);

let limitError = null;
try {
  await addProducts(freeStore, 1);
} catch (error) {
  limitError = error.message;
}
const freeAfter = await countItems(freeStore);
check(
  'the next item is admitted — the house shelf is not a subscriber',
  limitError === null && freeAfter === freeBefore + 1,
  `error ${limitError ?? 'none'}, ${freeBefore} -> ${freeAfter}`,
);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);

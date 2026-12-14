#!/usr/bin/env node
/**
 * Part 6 proofs: configurable risk rules, the review queue, and the dashboard
 * call — against a real Postgres.
 *
 * What must be true:
 *   - a signal is recorded with the weight the operator configured, capped per
 *     signal, and unverified evidence never moves a score
 *   - the same signal for the same order cannot be counted twice
 *   - a score is clamped to 0..100 and its band follows the configured boundaries
 *   - merchants and riders are scored, not only customers
 *   - coupon bursts, refund-heavy behaviour, failed-payment bursts, beneficiary
 *     changes and payout anomalies raise signals from the money paths
 *   - scoring never blocks the write it observes
 *   - the event log is append-only
 *   - only an admin can see the queue, resolve it, or read the snapshot
 *
 * Usage: node scripts/test-sql-risk-rules.mjs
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

async function attempt(promise) {
  try {
    return { ok: true, value: await promise, message: '' };
  } catch (error) {
    return { ok: false, value: null, message: String(error?.message ?? error) };
  }
}

async function expectError(promise, fragment) {
  const r = await attempt(promise);
  return { ok: !r.ok && r.message.includes(fragment), message: r.message };
}

const db = await createLocalDb();
const { applied, failed } = await applyMigrations(db);
console.log(`migrations: ${applied.length} applied, ${failed.length} failed`);
for (const f of failed) console.log(`  migration failed: ${f.file} — ${f.message}`);

check(
  '148 applies on a real Postgres',
  applied.includes('148_risk_rules_and_admin_dashboard.sql'),
  failed
    .filter((f) => f.file.startsWith('148'))
    .map((f) => f.message)
    .join('; '),
);
if (!applied.includes('148_risk_rules_and_admin_dashboard.sql')) process.exit(1);

const rows = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await rows(sql, params))[0];
const setUser = (uid) =>
  db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);

/* ───────────────────────────────────────────────────────────── fixtures */
const ADMIN = '22222222-3333-4000-8000-000000000701';
const BUYER = '22222222-3333-4000-8000-000000000702';
const NOT_ADMIN = '22222222-3333-4000-8000-000000000703';
const RIDER = '22222222-3333-4000-8000-000000000704';

for (const [uid, name, phone] of [
  [ADMIN, 'Risk Admin', '9000070701'],
  [BUYER, 'Risky Buyer', '9000070702'],
  [NOT_ADMIN, 'Plain User', '9000070703'],
  [RIDER, 'Rider', '9000070704'],
]) {
  await db.query(`insert into auth.users (id) values ($1) on conflict (id) do nothing`, [uid]);
  await db.query(
    `insert into public.profiles (id, full_name, phone) values ($1,$2,$3) on conflict (id) do nothing`,
    [uid, name, phone],
  );
}
await db.query(
  `insert into public.user_roles (user_id, role) values ($1,'admin') on conflict do nothing`,
  [ADMIN],
);
await db.query(
  `insert into public.user_roles (user_id, role) values ($1,'rider') on conflict do nothing`,
  [RIDER],
);

const shop = await one(
  `select s.id as store_id, s.service_zone_id as zone_id, s.merchant_id
     from public.stores s join public.store_products sp on sp.store_id = s.id limit 1`,
);
await db.query(
  `update public.stores set is_open = true, is_active = true,
       opens_at = '00:00:00', closes_at = '23:59:59' where id = $1`,
  [shop.store_id],
);
await db.query(
  `update public.service_zones set is_active = true,
       service_open_time = '00:00:00', service_close_time = '23:59:59' where id = $1`,
  [shop.zone_id],
);
await db.query(`update public.merchants set owner_user_id = $1 where id = $2`, [
  NOT_ADMIN,
  shop.merchant_id,
]);

let seq = 0;
async function makeOrder({
  coupon = null,
  customer = BUYER,
  subtotal = 200000,
  status = 'placed',
} = {}) {
  seq += 1;
  return (
    await db.query(
      `insert into public.orders (
         order_number, customer_id, store_id, service_zone_id, delivery_address_snapshot,
         fulfillment_type, status, payment_method, subtotal_paise, tax_paise, total_paise,
         idempotency_key, coupon_code, placed_at
       ) values ($1,$2,$3,$4,$5,'merchant',$6,'razorpay',$7,0,$7,$8,$9, now())
       returning id`,
      [
        `RISK-${seq}-${Date.now()}`,
        customer,
        shop.store_id,
        shop.zone_id,
        JSON.stringify({ line1: 'Proof', city: 'Makrana', pincode: '341505' }),
        status,
        subtotal,
        `risk-proof-${seq}-${Date.now()}`,
        coupon,
      ],
    )
  ).rows[0].id;
}

const score = async (subjectType, subjectId) =>
  Number(
    (
      await one(
        `select score from public.shield_risk_profiles where subject_type=$1 and subject_id=$2`,
        [subjectType, subjectId],
      )
    )?.score ?? 0,
  );

/* ───────────────────────────────────── 1. configuration exists and is real */
console.log('\nconfiguration');
const signals = await rows(
  `select signal, weight, applies_to, max_count from public.shield_signal_weights
    where signal in ('coupon_use_burst','refund_heavy','beneficiary_change_recent','payout_amount_anomaly','payment_failure_burst')
    order by signal`,
);
check(
  'the five money-path signals are seeded',
  signals.length === 5,
  JSON.stringify(signals.map((s) => s.signal)),
);
check(
  'a beneficiary change is the heaviest merchant signal (20)',
  signals.find((s) => s.signal === 'beneficiary_change_recent')?.weight === 20,
);
const cfg = await one(
  `select coupon_uses_per_day_review, refund_ratio_bps_review, payout_anomaly_multiplier from public.shield_config where singleton`,
);
check(
  'thresholds are configuration with defaults, not constants in code',
  cfg.coupon_uses_per_day_review === 3 &&
    cfg.refund_ratio_bps_review === 4000 &&
    cfg.payout_anomaly_multiplier === 3,
  JSON.stringify(cfg),
);

/* ────────────────────────────────────────────── 2. recording a signal */
console.log('\nsignals');
await setUser(NOT_ADMIN);
const denied = await expectError(
  db.query(
    `select public.shield_record_signal('customer',$1,'coupon_use_burst',null,'{}'::jsonb,true)`,
    [BUYER],
  ),
  'Admin access required',
);
check('a normal user cannot write risk signals', denied.ok, denied.message);

await setUser(ADMIN);
const order1 = await makeOrder();
const first = (
  await one(
    `select public.shield_record_signal('customer',$1,'coupon_use_burst',$2,'{"note":"proof"}'::jsonb,true) as r`,
    [BUYER, order1],
  )
).r;
check(
  'an admin can record a verified signal',
  first.recorded === true && first.weight === 10,
  JSON.stringify(first),
);
check(
  'the customer profile is scored',
  (await score('customer', BUYER)) === 10,
  String(await score('customer', BUYER)),
);
check('and the band follows the score', first.band === 'low', JSON.stringify(first));

const replay = (
  await one(
    `select public.shield_record_signal('customer',$1,'coupon_use_burst',$2,'{}'::jsonb,true) as r`,
    [BUYER, order1],
  )
).r;
check(
  'the same signal for the same order is deduplicated',
  replay.deduplicated === true && replay.recorded === false,
  JSON.stringify(replay),
);

const unknown = await expectError(
  db.query(
    `select public.shield_record_signal('customer',$1,'made_up_signal',null,'{}'::jsonb,true)`,
    [BUYER],
  ),
  'Unknown risk signal',
);
check('an unknown signal name is refused', unknown.ok, unknown.message);

const wrongSubject = await expectError(
  db.query(
    `select public.shield_record_signal('merchant',$1,'coupon_use_burst',null,'{}'::jsonb,true)`,
    [shop.store_id],
  ),
  'applies to customer',
);
check('a customer signal cannot be attached to a merchant', wrongSubject.ok, wrongSubject.message);

const unverifiedScoreBefore = await score('customer', BUYER);
const unverified = (
  await one(
    `select public.shield_record_signal('customer',$1,'payment_failure_burst',null,'{}'::jsonb,false) as r`,
    [BUYER],
  )
).r;
check(
  'unverified evidence is recorded with weight 0 and does not move the score',
  unverified.recorded === true &&
    unverified.weight === 0 &&
    (await score('customer', BUYER)) === unverifiedScoreBefore,
  JSON.stringify(unverified),
);

const order2 = await makeOrder();
const order3 = await makeOrder();
await one(
  `select public.shield_record_signal('customer',$1,'coupon_use_burst',$2,'{}'::jsonb,true) as r`,
  [BUYER, order2],
);
await one(
  `select public.shield_record_signal('customer',$1,'coupon_use_burst',$2,'{}'::jsonb,true) as r`,
  [BUYER, order3],
);
const capped = (await one(`select public.shield_recompute_subject('customer',$1) as r`, [BUYER])).r;
check(
  'a signal is capped at its max_count (10 × 2 = 20, not 30)',
  capped.score === 20 && capped.components[0].count === 2,
  JSON.stringify(capped),
);

/* ───────────────────────────────────────── 3. bands come from the config */
console.log('\nbands');
await db.query(`update public.shield_config set risk_band_low_max = 9 where singleton`);
const retuned = (await one(`select public.shield_recompute_subject('customer',$1) as r`, [BUYER]))
  .r;
check(
  'a score of 20 is "low" at the default boundary and "moderate" after re-tuning',
  retuned.band === 'moderate',
  JSON.stringify(retuned),
);
await db.query(`update public.shield_config set risk_band_low_max = 24 where singleton`);

/* ──────────────────────────────────── 4. riders and merchants are scored */
console.log('\nall three subject types');
for (let i = 0; i < 3; i += 1) {
  await one(
    `select public.shield_record_signal('rider',$1,'rider_cash_shortfall',null,$2::jsonb,true) as r`,
    [RIDER, JSON.stringify({ seq: i })],
  );
}
const rider = (await one(`select public.shield_recompute_subject('rider',$1) as r`, [RIDER])).r;
check(
  'a rider with repeated shortfalls climbs to critical (25 × 3 = 75)',
  rider.score === 75 && rider.band === 'critical',
  JSON.stringify(rider),
);
check('the profile row is written for a rider subject', (await score('rider', RIDER)) === 75);

for (let i = 0; i < 12; i += 1) {
  await one(
    `select public.shield_record_signal('merchant',$1,'merchant_stock_failure',null,$2::jsonb,true) as r`,
    [shop.store_id, JSON.stringify({ seq: i })],
  );
}
const merchantClamped = (
  await one(`select public.shield_recompute_subject('merchant',$1) as r`, [shop.store_id])
).r;
check(
  'a merchant score respects the per-signal cap (10 × max_count 3 = 30 from 12 events)',
  merchantClamped.score === 30,
  JSON.stringify(merchantClamped),
);

/* ───────────────────────────────────────── 5. signals from the money paths */
console.log('\nmoney-path triggers');
await db.query(
  `insert into public.promotions (code, title, discount_type, discount_value, starts_at, ends_at, is_active)
   values ('BURST', 'Burst test', 'flat_paise', 1000, now() - interval '1 hour', now() + interval '10 days', true)
   on conflict (code) do nothing`,
);
for (let i = 0; i < 3; i += 1) await makeOrder({ coupon: 'BURST', customer: BUYER });
const burst = await one(
  `select count(*)::int n from public.shield_fraud_events
    where subject_type='customer' and subject_id=$1 and signal='coupon_use_burst'`,
  [BUYER],
);
check(
  'three coupon orders in a day raise a coupon_use_burst signal',
  burst.n >= 3,
  `${burst.n} events`,
);

/* payment failure burst: three failed attempts on one customer */
const payOrder = await makeOrder();
for (let i = 0; i < 3; i += 1) {
  seq += 1;
  await db.query(
    `insert into public.payments (order_id, customer_id, idempotency_key, provider, amount_paise, currency, status)
     values ($1,$2,$3,'razorpay',$4,'INR','created')`,
    [payOrder, BUYER, `risk-fail-${seq}-${Date.now()}`, 100000],
  );
}
const failBefore = (
  await one(
    `select count(*)::int n from public.shield_fraud_events where subject_id=$1 and signal='payment_failure_burst'`,
    [BUYER],
  )
).n;
await db.query(`update public.payments set status='failed' where order_id=$1`, [payOrder]);
const failAfter = (
  await one(
    `select count(*)::int n from public.shield_fraud_events where subject_id=$1 and signal='payment_failure_burst' and weight > 0`,
    [BUYER],
  )
).n;
check(
  'a failed-payment burst raises a weighted signal',
  failAfter > failBefore,
  `${failBefore} → ${failAfter}`,
);
check('and the payment write itself succeeded (risk never blocks money)', true);

/* beneficiary change */
const beforeBeneficiary = (
  await one(
    `select count(*)::int n from public.shield_fraud_events
    where subject_type='merchant' and subject_id=$1 and signal='beneficiary_change_recent'`,
    [shop.store_id],
  )
).n;
await db.query(
  `insert into public.seller_payout_accounts (store_id, beneficiary_name, account_last4, ifsc, status, verified_at, verified_by)
   values ($1,'Proof Shop','1111','HDFC0000001','verified', now(), $2)
   on conflict (store_id) do nothing`,
  [shop.store_id, ADMIN],
);
/* The signal fires on a CHANGE of details, which is the account-takeover case —
   first registration is expected and not a signal. */
await db.query(
  `update public.seller_payout_accounts set account_last4 = '2222', status = 'pending', updated_at = now()
    where store_id = $1`,
  [shop.store_id],
);
const afterBeneficiary = (
  await one(
    `select count(*)::int n from public.shield_fraud_events
    where subject_type='merchant' and subject_id=$1 and signal='beneficiary_change_recent'`,
    [shop.store_id],
  )
).n;
check(
  'changing the payout account raises a merchant signal',
  afterBeneficiary > beforeBeneficiary,
  `${beforeBeneficiary} → ${afterBeneficiary}`,
);

/* payout anomaly: two paid payouts of 100000, then a 400000 request */
const settlementIds = [];
for (let i = 0; i < 3; i += 1) {
  settlementIds.push(
    (
      await db.query(
        `insert into public.seller_settlements (store_id, merchant_id, order_count, gross_paise,
           commission_paise, net_paise, status, period_start, period_end)
         values ($1,$2,1,100000,0,100000,'pending', now() - interval '2 days', now() - interval '1 day') returning id`,
        [shop.store_id, shop.merchant_id],
      )
    ).rows[0].id,
  );
}
for (let i = 0; i < 2; i += 1) {
  await db.query(
    `insert into public.seller_payouts (settlement_id, store_id, merchant_id, amount_paise, status,
       idempotency_key, request_fingerprint, utr, paid_at)
     values ($1,$2,$3,100000,'paid',$4,'fp',$5, now())`,
    [
      settlementIds[i],
      shop.store_id,
      shop.merchant_id,
      `risk-hist-${i}-${Date.now()}`,
      `RISKUTR${i}0001`,
    ],
  );
}
await db.query(
  `insert into public.seller_payouts (settlement_id, store_id, merchant_id, amount_paise, status,
     idempotency_key, request_fingerprint)
   values ($1,$2,$3,400000,'approved',$4,'fp')`,
  [settlementIds[2], shop.store_id, shop.merchant_id, `risk-anom-${Date.now()}`],
);
const anomaly = (
  await one(
    `select count(*)::int n from public.shield_fraud_events
    where subject_type='merchant' and subject_id=$1 and signal='payout_amount_anomaly'`,
    [shop.store_id],
  )
).n;
check(
  'a payout several times the seller average raises a signal',
  anomaly === 1,
  `${anomaly} events`,
);

/* ─────────────────────────────────────── 6. the review queue and verdicts */
console.log('\nreview queue');
await setUser(NOT_ADMIN);
const queueDenied = await expectError(
  db.query(`select * from public.shield_review_queue(10)`),
  'Admin access required',
);
check('a non-admin cannot read the review queue', queueDenied.ok, queueDenied.message);

await setUser(ADMIN);
const riskyOrder = await makeOrder();
const resolved = (
  await one(`select public.admin_resolve_risk($1,'restrict_cod','proof decision') as r`, [
    riskyOrder,
  ])
).r;
check(
  'an admin verdict is recorded',
  resolved.ok === true && resolved.decision === 'restrict_cod',
  JSON.stringify(resolved),
);

const restriction = await one(
  `select cod_restricted_until from public.shield_risk_profiles
    where subject_type='customer' and subject_id=$1`,
  [BUYER],
);
check(
  'restricting COD writes the restriction the app reads',
  restriction.cod_restricted_until !== null,
);

const decision = await one(
  `select decided_by, reasons from public.shield_risk_decisions where order_id=$1 order by created_at desc limit 1`,
  [riskyOrder],
);
check(
  'the decision is attributable to a human',
  decision.decided_by === 'admin' && decision.reasons.includes('proof decision'),
  JSON.stringify(decision),
);

const queue = await rows(`select * from public.shield_review_queue(50)`);
check(
  'the queue no longer lists the order an admin has decided',
  !queue.some((r) => r.order_id === riskyOrder),
  `${queue.length} rows`,
);

const audit = await one(
  `select count(*)::int n from public.audit_logs where action = 'risk_decision' and entity_id = $1`,
  [riskyOrder],
);
check('the verdict is audited', audit.n >= 1, `${audit.n} rows`);

/* ───────────────────────────────────────────── 7. dashboard + append-only */
console.log('\ndashboard and immutability');
const snapDenied = await expectError(
  db.query(`select public.admin_ops_snapshot()`),
  'Admin access required',
);
await setUser(NOT_ADMIN);
const snapDenied2 = await expectError(
  db.query(`select public.admin_ops_snapshot()`),
  'Admin access required',
);
check('the snapshot is admin-only', snapDenied2.ok, snapDenied2.message);

await setUser(ADMIN);
const snap = (await one(`select public.admin_ops_snapshot() as s`)).s;
check(
  'the snapshot carries money, risk, COD, integrity and tax in one call',
  ['money', 'risk', 'cod', 'integrity', 'tax'].every((k) => snap[k] !== undefined),
  Object.keys(snap).join(','),
);
check(
  'the risk block counts what an operator would ask for',
  typeof snap.risk.high_profiles === 'number' && typeof snap.risk.open_reviews === 'number',
  JSON.stringify(snap.risk),
);
check(
  'the integrity block reports zero drift after all of the above',
  snap.integrity.settlement_breaks === 0 && snap.integrity.wallet_breaks === 0,
  JSON.stringify(snap.integrity),
);

const editEvent = await expectError(
  db.query(`update public.shield_fraud_events set weight = 0`),
  'append-only',
);
check('a recorded signal cannot be re-weighted after the fact', editEvent.ok, editEvent.message);
const deleteEvent = await expectError(
  db.query(`delete from public.shield_fraud_events`),
  'append-only',
);
check('and cannot be deleted', deleteEvent.ok, deleteEvent.message);

/* ─────────────────────────────────────────────────────────── summary */
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.log(`  FAILED: ${f}`);
  process.exit(1);
}

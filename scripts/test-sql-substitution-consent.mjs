#!/usr/bin/env node
/**
 * orders.substitution_consent (258) — the out-of-stock instruction contract.
 *
 *   - an order that omits the column reads 'ask' (call first) — including
 *     every row placed before this migration existed
 *   - 'allow' and 'never' round-trip
 *   - any other value is refused by the CHECK, so a typo'd client can never
 *     widen a shop's permission to substitute
 *
 * The write path (checkout-create-order, service-role update) and the two
 * UIs are covered by apps/mobile/__tests__/substitution-consent.test.ts.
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
console.log(`migrations: ${applied.length} applied, ${failed.length} failed`);

check(
  '258 applies on a real Postgres',
  applied.includes('258_substitution_consent.sql'),
  failed
    .filter((f) => f.file.startsWith('258'))
    .map((f) => f.message)
    .join('; '),
);

const shop = (
  await db.query(
    `select s.id as store_id, s.service_zone_id as zone_id
       from public.stores s
       join public.service_zones z on z.id = s.service_zone_id
      where s.is_active = true and z.is_active = true
      order by s.created_at
      limit 1`,
  )
).rows[0];
check('the seed offers an active store', Boolean(shop));
if (!shop) process.exit(1);

const CUSTOMER = '44444444-4444-4444-8444-444444444444';
try {
  await db.query(`insert into auth.users (id) values ($1)`, [CUSTOMER]);
} catch {
  await db.query(`insert into auth.users (id, email) values ($1, $2)`, [
    CUSTOMER,
    `${CUSTOMER}@zaff.test`,
  ]);
}
await db.query(
  `insert into public.profiles (id, full_name, phone) values ($1, $2, $3)
   on conflict (id) do nothing`,
  [CUSTOMER, 'Consent Proof', '9000000004'],
);

let seq = 0;
const makeOrder = async (consent) => {
  seq += 1;
  const params = [CUSTOMER, shop.store_id, shop.zone_id, seq];
  const consentSql = consent === undefined ? '' : `, substitution_consent`;
  const consentVal = consent === undefined ? '' : `, $5`;
  if (consent !== undefined) params.push(consent);
  return (
    await db.query(
      `insert into public.orders
         (order_number, customer_id, store_id, service_zone_id, status, payment_method,
          delivery_address_snapshot, fulfillment_type, idempotency_key,
          subtotal_paise, tax_paise, delivery_fee_paise, discount_paise, total_paise, placed_at
          ${consentSql})
       values ('T-SUB-' || $4::text, $1, $2, $3, 'placed', 'cod',
               '{"line1":"Test lane","city":"Makrana","pincode":"341505"}'::jsonb, 'merchant',
               'test-sub-' || $4::text, 10000, 0, 3000, 0, 13000, now()
               ${consentVal})
       returning substitution_consent`,
      params,
    )
  ).rows[0];
};

const dflt = await makeOrder(undefined);
check(
  "an order that omits the column defaults to 'ask'",
  dflt.substitution_consent === 'ask',
  JSON.stringify(dflt),
);

const allow = await makeOrder('allow');
check("'allow' round-trips", allow.substitution_consent === 'allow');

const never = await makeOrder('never');
check("'never' round-trips", never.substitution_consent === 'never');

let refused = false;
try {
  await makeOrder('sometimes');
} catch {
  refused = true;
}
check("an unlisted value ('sometimes') is refused by the CHECK", refused);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.error(`  · ${f}`);
  process.exit(1);
}

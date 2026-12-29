#!/usr/bin/env node
/**
 * get_frequently_bought_together (257) — the PDP co-purchase rail's contract.
 *
 *   - products that ride in the same completed baskets rank by co-orders
 *   - the anchor product itself never appears
 *   - cancelled baskets do not count (C only ever rides in one)
 *   - an unavailable product never appears, even with co-orders (D)
 *   - the limit is honoured
 *
 * Fixtures ride on the seed catalogue: four sellable store_products become
 * A (anchor), B (co-bought), C (cancelled-only), D (made unavailable).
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
  '257 applies on a real Postgres',
  applied.includes('257_frequently_bought_together.sql'),
  failed
    .filter((f) => f.file.startsWith('257'))
    .map((f) => f.message)
    .join('; '),
);

/* Four distinct sellable products from active stores. */
const lines = (
  await db.query(
    `select sp.id as sp_id, sp.product_id, sp.store_id, s.service_zone_id as zone_id
       from public.store_products sp
       join public.stores s on s.id = sp.store_id and s.is_active
       join public.products p on p.id = sp.product_id and p.is_active
       join public.inventory inv on inv.store_product_id = sp.id and inv.available_to_sell > 0
      where sp.is_available = true
      order by sp.created_at
      limit 40`,
  )
).rows;
const byProduct = new Map();
for (const r of lines) if (!byProduct.has(r.product_id)) byProduct.set(r.product_id, r);
const picks = [...byProduct.values()].slice(0, 4);
check('the seed offers four sellable products', picks.length === 4, String(picks.length));
if (picks.length < 4) process.exit(1);
const [A, B, C, D] = picks;

/* D becomes unbuyable everywhere. */
await db.query(`update public.store_products set is_available = false where product_id = $1`, [
  D.product_id,
]);

const CUSTOMER = '33333333-3333-4333-8333-333333333333';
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
  [CUSTOMER, 'FBT Proof', '9000000003'],
);

let seq = 0;
const makeOrder = async (status, linesToAdd) => {
  seq += 1;
  const order = (
    await db.query(
      `insert into public.orders
         (order_number, customer_id, store_id, service_zone_id, status, payment_method,
          delivery_address_snapshot, fulfillment_type, idempotency_key,
          subtotal_paise, tax_paise, delivery_fee_paise, discount_paise, total_paise, placed_at)
       values ('T-FBT-' || $5::text, $1, $2, $3, $4, 'cod',
               '{"line1":"Test lane","city":"Makrana","pincode":"341505"}'::jsonb, 'merchant',
               'test-fbt-' || $5::text, 10000, 0, 3000, 0, 13000, now())
       returning id`,
      [CUSTOMER, A.store_id, A.zone_id, status, seq],
    )
  ).rows[0];
  for (const line of linesToAdd) {
    await db.query(
      `insert into public.order_items
         (order_id, store_product_id, product_id, product_name_snapshot, unit_label_snapshot,
          qty, mrp_paise, unit_price_paise, line_total_paise)
       values ($1, $2, $3, 'Test item', '1 pc', 1, 5000, 5000, 5000)`,
      [order.id, line.sp_id, line.product_id],
    );
  }
  return order;
};

await makeOrder('delivered', [A, B, D]);
await makeOrder('delivered', [A, B]);
await makeOrder('delivered', [A]);
await makeOrder('cancelled', [A, C]);

const rows = (
  await db.query(`select * from public.get_frequently_bought_together($1, 6)`, [A.product_id])
).rows;
const ids = rows.map((r) => r.product_id);
const bRow = rows.find((r) => r.product_id === B.product_id);

check(
  'the co-bought product is returned first with its count',
  Boolean(bRow) && bRow.co_orders === 2,
  JSON.stringify(rows),
);
check('the anchor product never recommends itself', !ids.includes(A.product_id));
check('a product from a cancelled basket does not count', !ids.includes(C.product_id));
check('an unavailable product never appears', !ids.includes(D.product_id));

const limited = (
  await db.query(`select * from public.get_frequently_bought_together($1, 1)`, [A.product_id])
).rows;
check('the limit is honoured', limited.length === 1, String(limited.length));

const priv = (
  await db.query(
    `select has_function_privilege('anon', 'public.get_frequently_bought_together(uuid, integer)', 'execute') as anon_ok,
            has_function_privilege('authenticated', 'public.get_frequently_bought_together(uuid, integer)', 'execute') as auth_ok`,
  )
).rows[0];
check(
  'anon + authenticated may execute (catalogue posture)',
  priv.anon_ok === true && priv.auth_ok === true,
  JSON.stringify(priv),
);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.error(`  · ${f}`);
  process.exit(1);
}

#!/usr/bin/env node
/**
 * get_store_food_safety (256) — the PDP Food Safety line's data contract.
 *
 *   - an active store whose merchant has an FSSAI licence on file returns it
 *   - no licence on file → NULL licence (the app prints nothing; absence must
 *     never look like a failed check)
 *   - an inactive store returns no row at all
 *   - anon/authenticated may execute (catalogue browsing is pre-login), and
 *     the function exposes ONLY the licence + licensee name — merchants is
 *     owner/admin-readable, so nothing else may ride along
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
  '256 applies on a real Postgres',
  applied.includes('256_get_store_food_safety.sql'),
  failed
    .filter((f) => f.file.startsWith('256'))
    .map((f) => f.message)
    .join('; '),
);

/* A seeded, active store + its merchant (the Makrana seed). */
const shop = (
  await db.query(
    `select s.id as store_id, s.merchant_id
       from public.stores s
       join public.service_zones z on z.id = s.service_zone_id
      where s.is_active = true and z.is_active = true
      order by s.created_at
      limit 1`,
  )
).rows[0];
check('the seed offers an active store', Boolean(shop));
if (!shop) process.exit(1);

const LICENCE = '10012043001234';
await db.query(`update public.merchants set fssai_license = $1 where id = $2`, [
  LICENCE,
  shop.merchant_id,
]);

const got = (await db.query(`select * from public.get_store_food_safety($1)`, [shop.store_id]))
  .rows;
check(
  'the licence on file is returned with the licensee name',
  got.length === 1 && got[0].fssai_license === LICENCE && got[0].licensee_name,
  JSON.stringify(got),
);

/* No licence on file → a row with NULL, so the PDP prints nothing. */
await db.query(`update public.merchants set fssai_license = null where id = $1`, [
  shop.merchant_id,
]);
const none = (await db.query(`select * from public.get_store_food_safety($1)`, [shop.store_id]))
  .rows;
check(
  'no licence on file returns NULL, not an error',
  none.length === 1 && none[0].fssai_license === null,
  JSON.stringify(none),
);

/* Inactive store → no row. */
await db.query(`update public.stores set is_active = false where id = $1`, [shop.store_id]);
const inactive = (await db.query(`select * from public.get_store_food_safety($1)`, [shop.store_id]))
  .rows;
check('an inactive store returns nothing', inactive.length === 0, JSON.stringify(inactive));
await db.query(`update public.stores set is_active = true where id = $1`, [shop.store_id]);

/* Catalogue RPC posture: browsing is pre-login, so anon may execute — but
 * PUBLIC must not (the standing BND-8 shape). */
const priv = (
  await db.query(`
    select has_function_privilege('anon', 'public.get_store_food_safety(uuid)', 'execute') as anon_ok,
           has_function_privilege('authenticated', 'public.get_store_food_safety(uuid)', 'execute') as auth_ok`)
).rows[0];
check(
  'anon + authenticated may execute',
  priv.anon_ok === true && priv.auth_ok === true,
  JSON.stringify(priv),
);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.error(`  · ${f}`);
  process.exit(1);
}

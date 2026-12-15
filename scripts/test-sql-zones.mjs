#!/usr/bin/env node
/**
 * 161 — a zone is a row an admin creates, with the fee decisions made by a human.
 *
 * The thing this migration could get wrong is not "does it insert": it is a zone
 * that appears with a placeholder fee, a non-admin creating one, or an update
 * that silently resets a real delivery price. Each of those is a check below,
 * on PGlite running the repository's own migrations.
 *
 * The numbers in the fixture are test numbers, not Borawar's.
 *
 * Usage: node scripts/test-sql-zones.mjs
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

async function attempt(fn) {
  try {
    return { ok: true, value: await fn(), message: '' };
  } catch (error) {
    return { ok: false, value: null, message: String(error?.message ?? error) };
  }
}

const db = await createLocalDb();
const { applied, failed } = await applyMigrations(db);
console.log(`migrations: ${applied.length} applied, ${failed.length} failed`);
for (const f of failed) {
  if (!f.file.startsWith('010')) console.log(`  migration failed: ${f.file} — ${f.message}`);
}
const applies = applied.includes('161_admin_zone_writer.sql');
check(
  '161 applies',
  applies,
  failed
    .filter((f) => f.file.startsWith('161'))
    .map((f) => f.message)
    .join('; '),
);
const caseFix = applied.includes('162_zone_code_case.sql');
check(
  '162 applies (case-insensitive zone codes)',
  caseFix,
  failed
    .filter((f) => f.file.startsWith('162'))
    .map((f) => f.message)
    .join('; '),
);
if (!applies || !caseFix) process.exit(1);

const q = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];

check(
  'anon cannot create a zone',
  (
    await one(
      `select has_function_privilege('anon',
         'public.admin_upsert_zone(text,text,text,double precision,double precision,integer,integer,integer,text,jsonb,boolean)',
         'execute') as x`,
    )
  ).x === false,
);

/* ── fixture: one admin, one ordinary user ───────────────────────────────── */

const ADMIN = '22222222-3333-4444-8555-666666666666';
const STAFF = '33333333-4444-4555-8666-777777777777';
await q(`insert into auth.users (id) select unnest($1::uuid[]) on conflict (id) do nothing`, [
  [ADMIN, STAFF],
]);
await q(
  `insert into public.profiles (id, full_name, phone) values
     ($1, 'Zone Admin', '9000000161'),
     ($2, 'Not Admin', '9000000162')
   on conflict (id) do nothing`,
  [ADMIN, STAFF],
);
await q(`insert into public.user_roles (user_id, role) values ($1, 'admin')`, [ADMIN]);

const asUser = async (uid) => {
  await db.exec('set role authenticated');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  await db.query(`select set_config('request.jwt.claim.role', $1, false)`, ['authenticated']);
};
const asSuperuser = async () => db.exec('reset role');

/* production's zone codes are upper case (MKN-CENTRAL) — the writer must accept
 * that, and must never treat a case variant as a second zone */
await asSuperuser();
await q(
  `insert into public.service_zones
     (code, name, city, center_lat, center_lng, radius_meters,
      base_delivery_fee_paise, free_delivery_threshold_paise)
   values ('MKN-CENTRAL', 'Makrana Central', 'Makrana', 27.0378, 74.725, 5000, 2000, 19900)
   on conflict (code) do nothing`,
);

await asUser(ADMIN);
const upper = await attempt(() =>
  one(
    `select public.admin_upsert_zone('MKN-CENTRAL', 'Makrana Central', 'Makrana', 27.0378, 74.725, 5200, null, null) as r`,
  ),
);
check('an upper-case code is accepted', upper.ok, upper.message);
check('it updates instead of creating a twin', upper.value?.r?.created === false);
check(
  'the stored code keeps its case',
  upper.value?.r?.code === 'MKN-CENTRAL',
  String(upper.value?.r?.code),
);
const lowerCaseTwin = await attempt(() =>
  one(
    `select public.admin_upsert_zone('mkn-central', 'Makrana Central', 'Makrana', 27.0378, 74.725, 5200, null, null) as r`,
  ),
);
check('a lower-case variant is the same zone', lowerCaseTwin.value?.r?.created === false);
await asSuperuser();
check(
  'exactly one Central zone exists',
  (await q(`select code from public.service_zones where lower(code) = 'mkn-central'`)).length === 1,
);
check(
  'the radius of the existing zone changed',
  (await q(`select radius_meters from public.service_zones where code = 'MKN-CENTRAL'`))[0]
    ?.radius_meters === 5200,
);

await asUser(ADMIN);

const upsert = (args) =>
  one(
    `select public.admin_upsert_zone(
       $1, $2, $3, $4, $5, $6, $7, $8
     ) as r`,
    args,
  );

/* 1000 paise base + 19900 paise threshold — fixture numbers, not product ones */
const BASE = 1000;
const THRESHOLD = 19900;

await asUser(STAFF);
const denied = await attempt(() =>
  upsert(['borawar', 'Borawar', 'Borawar', 26.0, 74.0, 4000, BASE, THRESHOLD]),
);
check(
  'a non-admin cannot create a zone',
  !denied.ok && /Admin only/.test(denied.message),
  denied.ok ? 'accepted' : denied.message,
);

await asUser(ADMIN);
const missingFees = await attempt(() =>
  upsert(['borawar', 'Borawar', 'Borawar', 26.0, 74.0, 4000, null, null]),
);
check(
  'a new zone without fee numbers is refused',
  !missingFees.ok && /required for a new zone/.test(missingFees.message),
  missingFees.ok ? 'accepted' : missingFees.message,
);

const created = await attempt(() =>
  upsert(['borawar', 'Borawar', 'Borawar', 26.0, 74.0, 4000, BASE, THRESHOLD]),
);
check('an admin creates the zone', created.ok, created.message);
check('the call reports a creation', created.value?.r?.created === true);

await asSuperuser();
const rows = await q(`select * from public.service_zones where code = 'borawar'`);
check('exactly one zone row exists', rows.length === 1, `${rows.length} rows`);
check(
  'the fee is the number that was supplied',
  rows[0]?.base_delivery_fee_paise === BASE,
  String(rows[0]?.base_delivery_fee_paise),
);
check(
  'the threshold is the number that was supplied',
  rows[0]?.free_delivery_threshold_paise === THRESHOLD,
  String(rows[0]?.free_delivery_threshold_paise),
);
check('the zone is active by default', rows[0]?.is_active === true);

await asUser(ADMIN);
const updated = await attempt(() =>
  one(
    `select public.admin_upsert_zone('borawar', 'Borawar', 'Borawar', 26.0, 74.0, 4500, null, null) as r`,
  ),
);
check('re-running with the same code updates instead of duplicating', updated.ok, updated.message);
check('the update says it updated', updated.value?.r?.created === false);

await asSuperuser();
const after = await q(`select * from public.service_zones where code = 'borawar'`);
check('still exactly one zone row', after.length === 1, `${after.length} rows`);
check('the radius changed', after[0]?.radius_meters === 4500, String(after[0]?.radius_meters));
check(
  'the fee was NOT reset by an update that omitted it',
  after[0]?.base_delivery_fee_paise === BASE,
  String(after[0]?.base_delivery_fee_paise),
);

await asUser(ADMIN);
const badCode = await attempt(() =>
  upsert(['Borawar Zone!', 'Borawar', 'Borawar', 26.0, 74.0, 4000, BASE, THRESHOLD]),
);
check(
  'a malformed zone code is refused',
  !badCode.ok && /Invalid zone code/.test(badCode.message),
  badCode.ok ? 'accepted' : badCode.message,
);

const badRadius = await attempt(() =>
  upsert(['borawar-2', 'Borawar', 'Borawar', 26.0, 74.0, 40, BASE, THRESHOLD]),
);
check(
  'a 40 metre "zone" is refused',
  !badRadius.ok && /radius/.test(badRadius.message),
  badRadius.ok ? 'accepted' : badRadius.message,
);

const badLat = await attempt(() =>
  upsert(['borawar-3', 'Borawar', 'Borawar', 126.0, 74.0, 4000, BASE, THRESHOLD]),
);
check(
  'a centre outside the world is refused',
  !badLat.ok && /latitude/.test(badLat.message),
  badLat.ok ? 'accepted' : badLat.message,
);

const deactivate = await attempt(() =>
  one(
    `select public.admin_upsert_zone('borawar', 'Borawar', 'Borawar', 26.0, 74.0, 4500, null, null, 'Rajasthan', null, false) as r`,
  ),
);
check('a zone can be switched off', deactivate.ok, deactivate.message);
await asSuperuser();
check(
  'it is off in the row',
  (await q(`select is_active from public.service_zones where code = 'borawar'`))[0]?.is_active ===
    false,
);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);

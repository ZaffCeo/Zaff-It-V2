#!/usr/bin/env node
/**
 * 254 — launch parity RPCs and orders.allow_substitutions verified against PGlite.
 *
 * Tests:
 *   1. 264_launch_parity_rpcs.sql applies cleanly.
 *   2. public.orders has allow_substitutions boolean not null default true.
 *   3. anon cannot call admin_decide_barcode_proposal; non-admin fails closed.
 *   4. anon can read active rates via public_laundry_rates() and inactive rows stay hidden.
 *   5. admin can reject (note required) and apply (valid SKU + GTIN-14) barcode proposals.
 *
 * Usage: node scripts/test-sql-launch-parity.mjs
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

const applied254 = applied.includes('264_launch_parity_rpcs.sql');
check(
  '264_launch_parity_rpcs applies',
  applied254,
  failed
    .filter((f) => f.file.startsWith('264'))
    .map((f) => f.message)
    .join('; '),
);
if (!applied254) process.exit(1);

const q = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];

const subCol = await one(
  `select data_type, is_nullable, column_default
     from information_schema.columns
    where table_schema = 'public' and table_name = 'orders' and column_name = 'allow_substitutions'`,
);
check(
  'orders.allow_substitutions exists as non-null boolean defaulting to true',
  subCol?.data_type === 'boolean' &&
    subCol?.is_nullable === 'NO' &&
    /true/i.test(String(subCol?.column_default ?? '')),
  JSON.stringify(subCol),
);

check(
  'anon cannot execute admin_decide_barcode_proposal',
  (
    await one(
      `select has_function_privilege('anon', 'public.admin_decide_barcode_proposal(uuid,text,text,text)', 'execute') as x`,
    )
  ).x === false,
);

check(
  'anon can execute public_laundry_rates',
  (
    await one(
      `select has_function_privilege('anon', 'public.public_laundry_rates()', 'execute') as x`,
    )
  ).x === true,
);

/* ── fixture users ──────────────────────────────────────────────────────── */
const ADMIN = '44444444-1111-4222-8333-000000000001';
const USER = '44444444-1111-4222-8333-000000000002';
await q(`insert into auth.users (id) select unnest($1::uuid[]) on conflict (id) do nothing`, [
  [ADMIN, USER],
]);
await q(
  `insert into public.profiles (id, full_name, phone) values
     ($1, 'Parity Admin', '9000000254'),
     ($2, 'Regular Customer', '9000000255')
   on conflict (id) do nothing`,
  [ADMIN, USER],
);
await q(
  `insert into public.user_roles (user_id, role) values ($1, 'admin') on conflict do nothing`,
  [ADMIN],
);

/* Ensure an inactive laundry rate row stays hidden from public_laundry_rates */
await q(
  `insert into public.laundry_item_rates (item_key, label, label_hi, category, price_paise, sort_order, is_active)
   values ('hidden_test', 'Hidden', 'छिपा', 'special', 9900, 999, false)
   on conflict (item_key) do update set is_active = false`,
);

await db.exec('set role anon');
const pubRates = await q(`select * from public.public_laundry_rates()`);
check(
  'anon receives active Makrana laundry rates only',
  pubRates.length >= 6 &&
    pubRates.some((r) => r.item_key === 'pair' && r.price_paise === 4000) &&
    !pubRates.some((r) => r.item_key === 'hidden_test'),
  `count=${pubRates.length}`,
);
await db.exec('reset role');

/* Seed one un-barcoded catalogue row + two pending barcode proposals */
const existingSkuRow = await one(
  `select sku from public.catalogue_master where barcode is null limit 1`,
);
const testSku = existingSkuRow?.sku ?? 'TEST-SKU-254';
if (!existingSkuRow) {
  await q(
    `insert into public.catalogue_master (sku, name, category, unit_label, mrp_paise, is_active)
     values ($1, 'Launch Parity Flour', 'Staples', '1 kg', 5500, true)
     on conflict (sku) do nothing`,
    [testSku],
  );
}

const P_APPLY = 'aaaaaaaa-0000-4000-8000-000000000254';
const P_REJECT = 'bbbbbbbb-0000-4000-8000-000000000254';
await q(
  `insert into public.catalogue_barcode_proposals (id, barcode, external_name, source) values
     ($1, '00000000000017', 'Scanned Flour Pack', 'manual'),
     ($2, '00000000000024', 'Duplicate Mistake', 'manual')
   on conflict (id) do nothing`,
  [P_APPLY, P_REJECT],
);

const asUser = async (uid) => {
  await db.exec('set role authenticated');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
  await db.query(`select set_config('request.jwt.claim.role', 'authenticated', false)`);
};

await asUser(USER);
const nonAdminDenied = await attempt(() =>
  one(`select public.admin_decide_barcode_proposal($1::uuid, 'reject', null, 'nope') as r`, [
    P_REJECT,
  ]),
);
check(
  'non-admin cannot decide barcode proposals',
  !nonAdminDenied.ok && /admin access required/i.test(nonAdminDenied.message),
  nonAdminDenied.ok ? 'allowed!' : nonAdminDenied.message,
);

await asUser(ADMIN);
const blankReject = await attempt(() =>
  one(`select public.admin_decide_barcode_proposal($1::uuid, 'reject', null, '   ') as r`, [
    P_REJECT,
  ]),
);
check(
  'rejecting without a reason note is refused',
  !blankReject.ok && /say why/i.test(blankReject.message),
  blankReject.ok ? 'allowed!' : blankReject.message,
);

const rejected = await attempt(() =>
  one(
    `select public.admin_decide_barcode_proposal($1::uuid, 'reject', null, 'Wrong packet photo') as r`,
    [P_REJECT],
  ),
);
check(
  'admin can reject barcode proposal with note',
  rejected.ok && rejected.value?.r?.ok === true,
  rejected.message,
);

const appliedRes = await attempt(() =>
  one(`select public.admin_decide_barcode_proposal($1::uuid, 'apply', $2, null) as r`, [
    P_APPLY,
    testSku,
  ]),
);
check(
  'admin can apply barcode proposal to master SKU',
  appliedRes.ok && appliedRes.value?.r?.ok === true && appliedRes.value?.r?.master_sku === testSku,
  appliedRes.ok ? JSON.stringify(appliedRes.value) : appliedRes.message,
);

await db.exec('reset role');
const propRow = await one(
  `select status, master_sku from public.catalogue_barcode_proposals where id = $1`,
  [P_APPLY],
);
const masterRow = await one(
  `select barcode, barcode_source from public.catalogue_master where sku = $1`,
  [testSku],
);
check(
  'proposal accepted and catalogue_master updated cleanly',
  propRow?.status === 'accepted' &&
    propRow?.master_sku === testSku &&
    masterRow?.barcode === '00000000000017' &&
    masterRow?.barcode_source === 'packet',
  JSON.stringify({ propRow, masterRow }),
);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);

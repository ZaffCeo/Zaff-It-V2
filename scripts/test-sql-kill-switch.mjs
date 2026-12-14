#!/usr/bin/env node
/**
 * The kill switch has to stop a COD order, not just hide a button.
 *
 * `125_zone_feature_flags.sql` shipped a switch nothing enforced, and the app hid
 * the COD option on a flag it never even read. Migration 126 puts the gate where an
 * order actually appears — a BEFORE INSERT trigger on `orders`, under every path.
 *
 * These proofs run the real thing: `place_order()` (124) against a real Postgres.
 *
 *   - no flag row             -> COD accepted (absence means on)
 *   - platform row off        -> COD refused, with a message ops can act on
 *   - zone row on, global off  -> COD accepted (zone overrides global)
 *   - zone row off            -> COD refused even with the global row on
 *   - an online payment       -> untouched by the COD switch
 *
 * Usage: npm run test:sql
 */
import { readFileSync } from 'node:fs';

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

async function expectError(fn, fragment) {
  try {
    await fn();
    return { ok: false, message: 'no error raised' };
  } catch (error) {
    const message = String(error?.message ?? error);
    return { ok: message.includes(fragment), message };
  }
}

const db = await createLocalDb();
const { applied, failed } = await applyMigrations(db);
console.log(`migrations: ${applied.length} applied, ${failed.length} failed`);
const appliedOk =
  applied.includes('125_zone_feature_flags.sql') &&
  applied.includes('126_kill_switch_enforcement.sql');
check(
  '125 and 126 apply on a real Postgres',
  appliedOk,
  failed
    .filter((f) => /^12[56]/.test(f.file))
    .map((f) => `${f.file}: ${f.message}`)
    .join('; '),
);
if (!appliedOk) process.exit(1);

/* Seed: one sellable line and its store, from the same corpus place_order uses. */
const seed = await db.query(`
  select i.store_product_id, i.store_id, sp.selling_price_paise
  from public.inventory i
  join public.store_products sp on sp.id = i.store_product_id
  where sp.is_available and i.on_hand_qty > 1
  order by i.on_hand_qty desc
  limit 1
`);
const line = seed.rows[0];

/* A test database must not fail because it is 01:00 in Jaipur. The service-hours
 * guard is real and still runs; the fixture simply opens the window it needs. */
await db.query(
  `update public.stores set is_open = true, is_active = true,
     opens_at = '00:00:00', closes_at = '23:59:59' where id = $1`,
  [line.store_id],
);
await db.query(
  `update public.service_zones set is_active = true,
     service_open_time = '00:00:00', service_close_time = '23:59:59'
   where id = (select service_zone_id from public.stores where id = $1)`,
  [line.store_id],
);

check('the seed produces a sellable line', Boolean(line));
if (!line) process.exit(1);

const zoneRow = await db.query(`select id from public.service_zones order by created_at limit 1`);
/* Reassigned below from the order that actually landed: `place_order` resolves the
 * zone from the delivery address, and "the first zone by created_at" is only a guess
 * about which one that is. Scoping the switch to a guessed zone tests nothing. */
let zoneId = zoneRow.rows[0]?.id ?? null;
check('a zone exists to scope the switch to', Boolean(zoneId));

const CUSTOMER = '22222222-2222-4222-8222-222222222222';
await db.query(`insert into auth.users (id) values ($1) on conflict (id) do nothing`, [CUSTOMER]);
await db.query(
  `insert into public.profiles (id, full_name, phone) values ($1, 'Switch Test', '9000000126')
   on conflict (id) do nothing`,
  [CUSTOMER],
);
await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [CUSTOMER]);
await db.query(`select set_config('request.jwt.claim.role', $1, false)`, ['authenticated']);

const address = JSON.stringify({
  label: 'test',
  line1: 'Makrana',
  city: 'Makrana',
  pincode: '341505',
});
const oneLine = JSON.stringify([{ store_product_id: line.store_product_id, qty: 1 }]);

const order = (method, key) =>
  db.query(`select public.place_order($1, $2::jsonb, $3::jsonb, $4, $5) as result`, [
    line.store_id,
    oneLine,
    address,
    method,
    key,
  ]);

const setFlag = (enabled, scopeZone) =>
  db.query(
    `insert into public.zone_feature_flags (zone_id, flag, enabled, note)
     values ($1, 'payments.cod', $2, 'test-sql-kill-switch')
     on conflict (coalesce(zone_id, '00000000-0000-0000-0000-000000000000'::uuid), flag)
     do update set enabled = excluded.enabled`,
    [scopeZone, enabled],
  );

const noRow = await db.query(
  `select count(*)::int as n from public.zone_feature_flags where flag = 'payments.cod'`,
);
check('the switch starts with no row at all', noRow.rows[0].n === 0);

/* 1. Absence means on. */
const clean = await order('cod', 'switch-absent');
check('with no flag row, a COD order is accepted', clean.rows[0].result?.order_id?.length === 36);

const landed = await db.query(
  `select service_zone_id from public.orders where idempotency_key = 'switch-absent'`,
);
if (landed.rows[0]?.service_zone_id) zoneId = landed.rows[0].service_zone_id;
check('the accepted order records the zone the switch must be scoped to', Boolean(zoneId));

/* 2. Platform-wide off stops it. */
await setFlag(false, null);
const blocked = await expectError(
  () => order('cod', 'switch-off'),
  'Cash on delivery is temporarily unavailable',
);
check('a platform row switched off refuses a COD order', blocked.ok, blocked.message);
/* The customer sees the sentence, ops needs the switch name: the HINT carries it
 * and Postgres keeps hints out of `message`, so the hint is asserted at the source. */
const migration = readFileSync('infrastructure/database/126_kill_switch_enforcement.sql', 'utf8');
check(
  'the refusal carries a hint naming the switch for ops',
  /HINT = 'The payments\.cod switch is off/.test(migration),
);

const stillThere = await db.query(
  `select count(*)::int as n from public.orders where idempotency_key = 'switch-off'`,
);
check('and no order row was left behind by the refusal', stillThere.rows[0].n === 0);

/* 3. Zone on overrides global off. */
await setFlag(true, zoneId);
const zoneOn = await order('cod', 'switch-zone-on');
check(
  'a zone row switched on overrides the platform off',
  zoneOn.rows[0].result?.order_id?.length === 36,
);

/* 4. Zone off overrides global on. */
await setFlag(true, null);
await setFlag(false, zoneId);
const zoneOff = await expectError(
  () => order('cod', 'switch-zone-off'),
  'Cash on delivery is temporarily unavailable',
);
check('a zone row switched off overrides the platform on', zoneOff.ok, zoneOff.message);

/* 5. Online payments are unaffected. */
const online = await order('razorpay', 'switch-online');
check(
  'an online payment still goes through while COD is off',
  online.rows[0].result?.order_id?.length === 36,
);

/* 6. Flipping the switch leaves an audit row — 125 promised this and did not do it. */
const audits = await db.query(
  `select actor_role, action, old_data, new_data
   from public.audit_logs
   where entity_type = 'zone_feature_flags'
   order by created_at`,
);
check('every flip wrote an audit row', audits.rows.length >= 4, `${audits.rows.length} rows`);
check(
  'the audit says which flag and which way',
  audits.rows.some((r) => r.new_data?.flag === 'payments.cod' && r.new_data?.enabled === false),
  JSON.stringify(audits.rows[0] ?? {}),
);
check(
  'a change records the previous value too',
  audits.rows.some((r) => r.action === 'feature_flag.changed' && r.old_data !== null),
);

/* 7. Clearing a zone override — the way back to the platform switch. */
const beforeClear = await db.query(
  `select public.is_feature_enabled('payments.cod', $1) as zone_says`,
  [zoneId],
);
check('the zone override is in force before the clear', beforeClear.rows[0].zone_says === false);

const cleared = await db.query(
  `select public.clear_zone_feature_flag('payments.cod', $1, 'incident over') as cleared`,
  [zoneId],
);
check('the clear reports that it removed a row', cleared.rows[0].cleared === true);

const afterClear = await db.query(
  `select
     public.is_feature_enabled('payments.cod', $1) as zone_says,
     (select count(*)::int from public.zone_feature_flags
       where flag = 'payments.cod' and zone_id = $1) as zone_rows`,
  [zoneId],
);
check('the row is gone', afterClear.rows[0].zone_rows === 0);
check('the zone follows the platform switch again', afterClear.rows[0].zone_says === true);

const clearAudit = await db.query(
  `select action, old_data from public.audit_logs
   where action = 'feature_flag.cleared'`,
);
check('a clear is audited', clearAudit.rows.length === 1);
check(
  'the audit keeps the value that was overridden',
  clearAudit.rows[0]?.old_data?.enabled === false,
  JSON.stringify(clearAudit.rows[0] ?? {}),
);

/* 8. The console's reader says WHERE the decision came from — zone or platform. */
await db.query(`select public.set_zone_feature_flag('zaffy.chat', false, $1, 'chat spam')`, [
  zoneId,
]);
const scoped = await db.query(
  `select flag, enabled, scope, note from public.zone_feature_flags_for($1)`,
  [zoneId],
);
const chat = scoped.rows.filter((r) => r.flag === 'zaffy.chat');
check(
  'a zone override is reported as a zone row',
  chat.some((r) => r.scope === 'zone' && r.enabled === false),
  JSON.stringify(chat),
);
check(
  'the reason travels with it',
  chat.some((r) => r.note === 'chat spam'),
);
check(
  'a platform row is still visible, marked as platform',
  scoped.rows.some((r) => r.flag === 'payments.cod' && r.scope === 'platform'),
  JSON.stringify(scoped.rows.slice(0, 3)),
);
check(
  'and it is possible to tell that a zone has NO row at all',
  chat.filter((r) => r.scope === 'zone').length === 1,
  'one zone row means the others are inheriting',
);

/* 9. Clearing the platform row is refused — that would delete the decision itself. */
let platformClearRefused = false;
try {
  await db.query(`select public.clear_zone_feature_flag('payments.cod', null, 'oops')`);
} catch {
  platformClearRefused = true;
}
check('a clear without a zone is refused', platformClearRefused);

/* 10. The reader itself defaults to true — what the client relies on. */
const reader = await db.query(`select public.is_feature_enabled('never.set.flag', $1) as enabled`, [
  zoneId,
]);
check('an unknown flag reads as enabled', reader.rows[0].enabled === true);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exit(1);
}

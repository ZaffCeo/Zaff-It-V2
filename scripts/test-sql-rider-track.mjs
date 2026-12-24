#!/usr/bin/env node
/**
 * 157 — the rider's position, proved on a real Postgres.
 *
 * The feature this migration exists for is a dot on a map. What can go wrong is
 * never the dot: it is a table nobody writes, a write loop that grows without
 * bound, a rider reporting someone else's job, or a customer reading a delivery
 * that is not theirs. Each of those is a check below, against PGlite running the
 * repository's own migrations.
 *
 *   - the writer exists and stores one row, no matter how many pings arrive
 *   - a stationary rider inside 15 s is skipped (no write amplification)
 *   - a rider who has moved 25 m is written even inside the window
 *   - history is appended at most every 120 s, not per ping
 *   - a non-rider, a wrong task, `0,0`, and a closed task are all refused
 *   - the customer on that order reads the track; another customer reads null
 *   - `anon` cannot execute either RPC
 *   - no client can insert straight into the table
 *
 * Usage: node scripts/test-sql-rider-track.mjs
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
const applies = applied.includes('157_rider_live_track.sql');
check(
  '157 applies',
  applies,
  failed
    .filter((f) => f.file.startsWith('157'))
    .map((f) => f.message)
    .join('; '),
);
if (!applies) process.exit(1);

const q = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];
/*
 * Requests run as the `authenticated` role, not as the harness superuser: RLS is
 * bypassed by a superuser, so a check that runs as one proves nothing about the
 * policy. The definer functions are owned by the superuser role and still write.
 */
const asUser = async (uid) => {
  await db.exec('set role authenticated');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  await db.query(`select set_config('request.jwt.claim.role', $1, false)`, ['authenticated']);
};

/* ── Fixture: one zone, one shop, one customer, one rider, one delivery ───── */

const ZONE = '11111111-1111-4111-8111-111111111111';
const CUSTOMER = '22222222-2222-4222-8222-222222222222';
const RIDER = '33333333-3333-4333-8333-333333333333';
const STRANGER = '44444444-4444-4444-8444-444444444444';
const MERCHANT_USER = '55555555-5555-4555-8555-555555555555';
const STORE = '66666666-6666-4666-8666-666666666666';
const ORDER = '77777777-7777-4777-8777-777777777777';
const TASK = '88888888-8888-4888-8888-888888888888';

await q(`insert into auth.users (id) select unnest($1::uuid[]) on conflict (id) do nothing`, [
  [CUSTOMER, RIDER, STRANGER, MERCHANT_USER],
]);
await q(
  `insert into public.profiles (id, full_name, phone) values
     ($1, 'Track Customer', '9000000157'),
     ($2, 'Salim Rider', '9000000158'),
     ($3, 'Stranger', '9000000159'),
     ($4, 'Track Merchant', '9000000160')
   on conflict (id) do nothing`,
  [CUSTOMER, RIDER, STRANGER, MERCHANT_USER],
);
await q(
  `insert into public.user_roles (user_id, role) values ($1, 'rider'), ($2, 'merchant')
   on conflict (user_id, role) do nothing`,
  [RIDER, MERCHANT_USER],
);
await q(
  /* Always-open: the order insert below must pass 024's service-hours guard at
   * any hour of the day this suite runs (the 06:00-21:00 default made it fail
   * after 21:00 IST in CI, and only then). */
  `insert into public.service_zones
     (id, code, name, city, center_lat, center_lng, radius_meters,
      service_open_time, service_close_time)
   values ($1, 'makrana-157', 'Makrana', 'Makrana', 27.025, 74.72, 6000, '00:00', '23:59:59')
   on conflict (id) do nothing`,
  [ZONE],
);
await q(
  `insert into public.merchants (id, owner_user_id, business_name, phone, kyc_status)
   values ('99999999-9999-4999-8999-999999999999', $1, 'Track Store Co', '9000000161', 'verified')
   on conflict (id) do nothing`,
  [MERCHANT_USER],
);
await q(
  `insert into public.stores (id, merchant_id, service_zone_id, name, slug, address_line1, pincode, lat, lng, phone)
   values ($1, '99999999-9999-4999-8999-999999999999', $2, 'Track Store', 'track-store-157', 'Station Road', '341505', 27.02, 74.71, '9000000162')
   on conflict (id) do nothing`,
  [STORE, ZONE],
);
await q(
  `insert into public.orders
     (id, order_number, customer_id, store_id, service_zone_id, delivery_address_snapshot,
      fulfillment_type, status, payment_method, subtotal_paise, total_paise, idempotency_key)
   values ($1, 'ZAF-157-1', $2, $3, $4,
           '{"lat": 27.031, "lng": 74.725, "city": "Makrana"}'::jsonb,
           'merchant', 'rider_assigned', 'cod', 10000, 10000, 'track-157-1')
   on conflict (id) do nothing`,
  [ORDER, CUSTOMER, STORE, ZONE],
);
await q(
  `insert into public.delivery_tasks (id, order_id, store_id, rider_id, status, assigned_at)
   values ($1, $2, $3, $4, 'picked_up', now())
   on conflict (id) do nothing`,
  [TASK, ORDER, STORE, RIDER],
);

const report = (lat, lng, extra = {}) =>
  one(`select public.rider_report_location($1, $2, $3, $4, $5, $6) as r`, [
    TASK,
    lat,
    lng,
    extra.heading ?? null,
    extra.speed ?? null,
    extra.accuracy ?? null,
  ]);

/* ── 1. The writer ────────────────────────────────────────────────────────── */

console.log('\nthe writer stores one row and thickens history slowly');
await asUser(RIDER);
const first = (await report(27.02, 74.71, { heading: 90, speed: 6.5, accuracy: 12 })).r;
check('a rider reports a position', first?.ok === true, JSON.stringify(first));
check('the first ping also writes history', first?.history === true, JSON.stringify(first));

await db.exec('reset role');
/* 180 revoked SELECT on rider_live_position from authenticated — reads this
   suite does for assertion run as the owner; the writer RPC remains the
   only client door (proven in section 2). */
const live = await one(`select * from public.rider_live_position where rider_id = $1`, [RIDER]);
await asUser(RIDER);
check('one live row exists for the rider', Boolean(live));
check('the live row carries the task', live?.task_id === TASK);
const historyAfterFirst = await one(
  `select count(*)::int n from public.rider_locations where rider_id = $1`,
  [RIDER],
);
check('exactly one history row so far', historyAfterFirst.n === 1, String(historyAfterFirst.n));

const second = (await report(27.02, 74.71)).r;
check(
  'a stationary repeat ping is throttled',
  second?.skipped === 'throttled',
  JSON.stringify(second),
);
const stillOne = await one(
  `select count(*)::int n from public.rider_locations where rider_id = $1`,
  [RIDER],
);
check('a throttled ping writes no history', stillOne.n === 1, String(stillOne.n));
await db.exec('reset role');
const liveUnchanged = await one(
  `select recorded_at from public.rider_live_position where rider_id = $1`,
  [RIDER],
);
await asUser(RIDER);
check(
  'a throttled ping does not move recorded_at',
  new Date(liveUnchanged.recorded_at).getTime() === new Date(live.recorded_at).getTime(),
);

/* 60 m north inside the 15 s window: a different road, not jitter. */
const moved = (await report(27.02054, 74.71)).r;
check(
  'a 60 m move inside the window is written',
  moved?.ok === true && !moved?.skipped,
  JSON.stringify(moved),
);
check(
  '…but it does not append history inside 120 s',
  moved?.history === false,
  JSON.stringify(moved),
);

await db.exec('reset role');
const liveMoved = await one(`select lat from public.rider_live_position where rider_id = $1`, [
  RIDER,
]);
await asUser(RIDER);
check('the live row follows the rider', Number(liveMoved.lat) > 27.0205, String(liveMoved.lat));

/* Age the two timestamps instead of sleeping two minutes. */
await db.exec('reset role');
await db.query(
  `update public.rider_live_position
      set recorded_at = recorded_at - interval '3 minutes',
          history_at = history_at - interval '3 minutes'
    where rider_id = $1`,
  [RIDER],
);
await asUser(RIDER);
const aged = (await report(27.021, 74.71)).r;
check('after 3 minutes a ping appends history again', aged?.history === true, JSON.stringify(aged));
const historyNow = await one(
  `select count(*)::int n from public.rider_locations where rider_id = $1`,
  [RIDER],
);
check('history is now two rows, not four', historyNow.n === 2, String(historyNow.n));

/* ── 2. Refusals ──────────────────────────────────────────────────────────── */

console.log('\nnobody else writes, nothing invalid is written');
await asUser(CUSTOMER);
const customerWrite = await attempt(() => report(27.021, 74.71));
check(
  'a customer cannot report a rider position',
  !customerWrite.ok && /rider role required/.test(customerWrite.message),
  customerWrite.message,
);

const otherRider = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
await db.exec('reset role');
await db.query(`insert into auth.users (id) values ($1) on conflict (id) do nothing`, [otherRider]);
await db.query(
  `insert into public.profiles (id, full_name, phone) values ($1, 'Other Rider', '9000000163')
   on conflict (id) do nothing`,
  [otherRider],
);
await db.query(
  `insert into public.user_roles (user_id, role) values ($1, 'rider') on conflict do nothing`,
  [otherRider],
);
await asUser(otherRider);
const wrongTask = await attempt(() => report(27.021, 74.71));
check(
  "a rider cannot report someone else's task",
  !wrongTask.ok && /not your delivery task/.test(wrongTask.message),
  wrongTask.message,
);

await asUser(RIDER);
const origin = await attempt(() => report(0, 0));
check(
  '`0,0` is refused as a missing fix',
  !origin.ok && /invalid coordinates/.test(origin.message),
  origin.message,
);
const pole = await attempt(() => report(91, 74.71));
check(
  'out-of-range latitude is refused',
  !pole.ok && /invalid coordinates/.test(pole.message),
  pole.message,
);

await db.exec('reset role');
await db.query(`update public.delivery_tasks set status = 'delivered' where id = $1`, [TASK]);
await asUser(RIDER);
const closed = (await report(27.03, 74.71)).r;
check(
  'a closed task answers task_closed',
  closed?.reason === 'task_closed',
  JSON.stringify(closed),
);
await db.exec('reset role');
await db.query(`update public.delivery_tasks set status = 'picked_up' where id = $1`, [TASK]);
await asUser(RIDER);

const directInsert = await attempt(() =>
  db.query(
    `insert into public.rider_live_position (rider_id, task_id, lat, lng)
     values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', $1, 27.5, 74.5)`,
    [TASK],
  ),
);
check(
  'no client can insert straight into the live table',
  !directInsert.ok && /row-level security|permission denied/i.test(directInsert.message),
  directInsert.message,
);
/* The rider's own row is not writable either — the writer RPC is the only door. */
const directUpdate = await attempt(() =>
  db.query(`update public.rider_live_position set lat = 27.9 where rider_id = $1`, [RIDER]),
);
await db.exec('reset role');
const touched = await one(
  `select count(*)::int n from public.rider_live_position where rider_id = $1 and lat = 27.9`,
  [RIDER],
);
check(
  'a client update changes no row',
  directUpdate.ok === false || touched.n === 0,
  directUpdate.message,
);

/* ── 3. The reader ────────────────────────────────────────────────────────── */

console.log('\nthe customer on the order reads it; nobody else does');
await asUser(CUSTOMER);
const track = await one(`select public.get_order_rider_track($1) as t`, [ORDER]);
const t = track.t;
check('the customer gets a track', Boolean(t), JSON.stringify(t));
check(
  'the track names the order status',
  t?.order_status === 'rider_assigned',
  String(t?.order_status),
);
check(
  'the track carries the rider dot',
  t?.rider?.lat != null && t?.rider?.lng != null,
  JSON.stringify(t?.rider),
);
check('the track carries the drop point', t?.drop?.lat === 27.031, JSON.stringify(t?.drop));
check('the track carries the store point', t?.store?.lat === 27.02, JSON.stringify(t?.store));
check(
  'the track reports the ping age',
  Number(t?.rider?.age_seconds) >= 0,
  String(t?.rider?.age_seconds),
);
/* The profile name is whatever the signup trigger seeded; the contract here is
 * only that a name travels with the dot, so the card can say who is coming. */
check(
  'the rider is named for the customer',
  typeof t?.rider?.name === 'string' && t.rider.name.length > 0,
  String(t?.rider?.name),
);

await asUser(STRANGER);
const strangerTrack = await one(`select public.get_order_rider_track($1) as t`, [ORDER]);
check(
  'another customer reads null, not an error',
  strangerTrack.t === null,
  JSON.stringify(strangerTrack.t),
);

const missing = await one(`select public.get_order_rider_track($1) as t`, [
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
]);
check('an unknown order also reads null', missing.t === null, JSON.stringify(missing.t));

/* ── 4. Surface ───────────────────────────────────────────────────────────── */

console.log('\nthe endpoints start closed');
await db.exec('reset role');
const anonExecute = await q(
  `select p.proname
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('rider_report_location', 'get_order_rider_track')
      and has_function_privilege('anon', p.oid, 'execute')`,
);
check(
  'anon cannot execute either RPC',
  anonExecute.length === 0,
  anonExecute.map((r) => r.proname).join(','),
);

const authedExecute = await q(
  `select p.proname
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('rider_report_location', 'get_order_rider_track')
      and has_function_privilege('authenticated', p.oid, 'execute')
    order by 1`,
);
check(
  'authenticated can execute both RPCs',
  authedExecute.length === 2,
  authedExecute.map((r) => r.proname).join(','),
);

const rlsOn = await one(
  `select relrowsecurity from pg_class where oid = 'public.rider_live_position'::regclass`,
);
check('RLS is on for the live table', rlsOn?.relrowsecurity === true);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}

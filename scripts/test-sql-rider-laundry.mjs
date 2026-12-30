#!/usr/bin/env node
/**
 * Rider laundry board (259) — claim / pickup / deliver contract.
 *
 *   - a rider sees the unassigned pickup pool; a non-rider sees nothing
 *   - first claim wins; the loser gets TASK_UNAVAILABLE, not a double-book
 *   - only the assignee moves the order, and only along their two legs
 *     (pending_pickup→picked_up, out_for_delivery→delivered)
 *   - the admin path (set_laundry_status) still moves every state
 *   - a delivered order leaves the board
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
  '259 applies on a real Postgres',
  applied.includes('259_rider_laundry_tasks.sql'),
  failed
    .filter((f) => f.file.startsWith('259'))
    .map((f) => f.message)
    .join('; '),
);

const CUSTOMER = '55555555-5555-4555-8555-555555555555';
const RIDER1 = '66666666-6666-4666-8666-666666666666';
const RIDER2 = '77777777-7777-4777-8777-777777777777';
const ADMIN = '88888888-8888-4888-8888-888888888888';

const seedUser = async (id, name, phone, role) => {
  try {
    await db.query(`insert into auth.users (id) values ($1)`, [id]);
  } catch {
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${id}@zaff.test`]);
  }
  await db.query(
    `insert into public.profiles (id, full_name, phone) values ($1, $2, $3)
     on conflict (id) do nothing`,
    [id, name, phone],
  );
  if (role) {
    await db.query(
      `insert into public.user_roles (user_id, role, is_active) values ($1, $2, true)
       on conflict do nothing`,
      [id, role],
    );
  }
};
await seedUser(CUSTOMER, 'Laundry Customer', '9000000005', null);
await seedUser(RIDER1, 'Rider One', '9000000006', 'rider');
await seedUser(RIDER2, 'Rider Two', '9000000007', 'rider');
await seedUser(ADMIN, 'Ops Admin', '9000000008', 'admin');

const zone = (
  await db.query(
    `select id from public.service_zones where is_active = true order by created_at limit 1`,
  )
).rows[0];
check('the seed offers a zone', Boolean(zone));
if (!zone) process.exit(1);

const order = (
  await db.query(
    `insert into public.laundry_orders
       (customer_id, service_zone_id, pickup_slot, price_paise, items_json, item_count)
     values ($1, $2, 'today_evening', 12000, '[{"name":"Shirt","qty":4}]'::jsonb, 4)
     returning id`,
    [CUSTOMER, zone.id],
  )
).rows[0];

/** Runs `fn` as the given user (jwt sub claim), swallowing nothing. */
const asUser = async (userId, fn) => {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId ?? '']);
  try {
    return await fn();
  } finally {
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
  }
};
const expectThrow = async (userId, sql, params, needle) => {
  try {
    await asUser(userId, () => db.query(sql, params));
    return false;
  } catch (e) {
    return String(e.message ?? e).includes(needle);
  }
};

/* The pool is rider-only. */
const pool = await asUser(RIDER1, () => db.query(`select * from public.list_laundry_tasks()`)).then(
  (r) => r.rows,
);
const mine0 = pool.find((r) => r.order_id === order.id);
check(
  'an unassigned pickup shows in a rider pool as claimable',
  Boolean(mine0) && mine0.is_mine === false && mine0.status === 'pending_pickup',
  JSON.stringify(pool),
);
check(
  'a customer (no rider role) cannot list the board',
  await expectThrow(
    CUSTOMER,
    `select * from public.list_laundry_tasks()`,
    [],
    'Rider role required',
  ),
);

/* First claim wins; second loses cleanly. */
await asUser(RIDER1, () => db.query(`select public.claim_laundry_task($1)`, [order.id]));
const afterClaim = (
  await db.query(`select rider_id from public.laundry_orders where id = $1`, [order.id])
).rows[0];
check('claim assigns the order to rider1', afterClaim.rider_id === RIDER1);
check(
  'rider2 claiming the same order loses with TASK_UNAVAILABLE',
  await expectThrow(RIDER2, `select public.claim_laundry_task($1)`, [order.id], 'TASK_UNAVAILABLE'),
);

/* Only the assignee, only their legs. */
check(
  'a non-assignee rider cannot move the order',
  await expectThrow(
    RIDER2,
    `select public.rider_set_laundry_status($1, 'picked_up')`,
    [order.id],
    'not available to you',
  ),
);
check(
  'skipping the pickup leg (pending->delivered) is an invalid transition',
  await expectThrow(
    RIDER1,
    `select public.rider_set_laundry_status($1, 'delivered')`,
    [order.id],
    'invalid_transition',
  ),
);
await asUser(RIDER1, () =>
  db.query(`select public.rider_set_laundry_status($1, 'picked_up')`, [order.id]),
);
const picked = (
  await db.query(`select status from public.laundry_orders where id = $1`, [order.id])
).rows[0];
check('the assignee marks picked_up', picked.status === 'picked_up');

/* Admin supremacy + the rider's second leg. */
await asUser(ADMIN, () => db.query(`select public.set_laundry_status($1, 'in_wash')`, [order.id]));
await asUser(ADMIN, () =>
  db.query(`select public.set_laundry_status($1, 'out_for_delivery')`, [order.id]),
);
await asUser(RIDER1, () =>
  db.query(`select public.rider_set_laundry_status($1, 'delivered')`, [order.id]),
);
const done = (await db.query(`select status from public.laundry_orders where id = $1`, [order.id]))
  .rows[0];
check('admin moves the wash legs; rider1 marks delivered', done.status === 'delivered');

const afterDone = await asUser(RIDER1, () =>
  db.query(`select * from public.list_laundry_tasks()`),
).then((r) => r.rows);
check('a delivered order leaves the rider board', !afterDone.some((r) => r.order_id === order.id));

/* Grant posture. */
const priv = (
  await db.query(`
    select has_function_privilege('authenticated', 'public.claim_laundry_task(uuid)', 'execute') as auth_ok,
           has_function_privilege('anon', 'public.claim_laundry_task(uuid)', 'execute') as anon_ok`)
).rows[0];
check(
  'authenticated may claim; anon may not',
  priv.auth_ok === true && priv.anon_ok === false,
  JSON.stringify(priv),
);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.error(`  · ${f}`);
  process.exit(1);
}

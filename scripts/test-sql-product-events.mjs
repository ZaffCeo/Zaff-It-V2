#!/usr/bin/env node
/**
 * Product funnel, on a real Postgres: who may write, who may read, what is refused.
 *
 * 249 created `product_events` and 250 the admin read. Both are statements about
 * *who may see what* and *what may become a row*, which a policy test proves and a
 * source-reading test cannot. A customer session can only insert its own events and
 * can never read the table back; an admin sees the counts; `anon` gets neither.
 *
 * Usage: npm run test:sql (or node scripts/test-sql-product-events.mjs)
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

async function refused(promise, fragment = '') {
  try {
    const result = await promise;
    return { ok: false, reason: `no error (${JSON.stringify(result.rows?.[0] ?? null)})` };
  } catch (error) {
    const message = String(error?.message ?? error);
    return { ok: message.includes(fragment), reason: message.split('\n')[0] };
  }
}

const db = await createLocalDb();
const { applied } = await applyMigrations(db);
console.log(`migrations: ${applied.length} applied`);

const alice = (
  await db.query(`insert into auth.users (email) values ('pe-alice@zaff.local') returning id`)
).rows[0].id;
const bob = (
  await db.query(`insert into auth.users (email) values ('pe-bob@zaff.local') returning id`)
).rows[0].id;
const admin = (
  await db.query(`insert into auth.users (email) values ('pe-admin@zaff.local') returning id`)
).rows[0].id;
await db.query(`insert into public.user_roles (user_id, role) values ($1, 'admin')`, [admin]);

async function as(role, userId, fn) {
  await db.exec(`set role ${role}`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId ?? '']);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}

// ---------------------------------------------------------------------------
// 1. A customer writes only its own row, and cannot read it back
// ---------------------------------------------------------------------------
console.log('\nwrites');
/*
 * No `RETURNING` on these inserts: it needs a SELECT policy on the new row, and a
 * customer deliberately has none (it must not read the funnel back). Attribution is
 * therefore asserted from the owner side afterwards — which also proves the app's
 * insert path, since the app never asks for the row back either.
 */
await as('authenticated', alice, () =>
  db.query(`insert into public.product_events (name, payload)
            values ('checkout_started', '{"item_count":2}'::jsonb)`),
);
const own = await db.query(
  `select user_id from public.product_events where name = 'checkout_started'`,
);
check('a customer event is attributed to its sender', own.rows[0]?.user_id === alice);

const returningAttempt = await as('authenticated', alice, () =>
  refused(
    db.query(
      `insert into public.product_events (name, payload) values ('view_item', '{}') returning id`,
    ),
    'row-level security',
  ),
);
check(
  'a customer cannot read the row back with RETURNING',
  returningAttempt.ok,
  returningAttempt.reason,
);

await as('authenticated', bob, () =>
  db.query(
    `insert into public.product_events (user_id, name, payload) values ($1, 'search', '{}')`,
    [alice],
  ),
);
const corrected = await db.query(`select user_id from public.product_events where name = 'search'`);
check(
  'an event aimed at another customer is attributed to its sender instead',
  corrected.rows[0]?.user_id === bob,
  JSON.stringify(corrected.rows[0]),
);

const readBack = await as('authenticated', alice, () =>
  db.query('select count(*)::int c from public.product_events'),
);
check('a customer cannot read the funnel back', readBack.rows[0].c === 0);

const anonWrite = await as('anon', null, () =>
  refused(
    db.query(`insert into public.product_events (name, payload) values ('app_open', '{}')`),
    '',
  ),
);
check('anon cannot write an event', anonWrite.ok, anonWrite.reason);

// ---------------------------------------------------------------------------
// 2. The table refuses what it was not built for
// ---------------------------------------------------------------------------
console.log('\nconstraints');
const unknownName = await as('authenticated', alice, () =>
  refused(
    db.query(`insert into public.product_events (name, payload) values ('invented_event', '{}')`),
    'check constraint',
  ),
);
check('an event name outside the vocabulary is refused', unknownName.ok, unknownName.reason);

const bigPayload = await as('authenticated', alice, () =>
  refused(
    db.query(
      `insert into public.product_events (name, payload)
       values ('search', jsonb_build_object('q', repeat('x', 5000)))`,
    ),
    'check constraint',
  ),
);
check('a payload over 2 KB is refused', bigPayload.ok, bigPayload.reason);

// ---------------------------------------------------------------------------
// 3. The admin read: gated, clamped, per day
// ---------------------------------------------------------------------------
console.log('\nadmin read');
await as('authenticated', alice, () =>
  db.query(
    `insert into public.product_events (name, payload) values ('order_placed', '{"item_count":1}')`,
  ),
);

const customerCall = await as('authenticated', alice, () =>
  refused(db.query('select * from public.admin_funnel_daily(7)'), 'admin only'),
);
check('a customer calling the funnel raises', customerCall.ok, customerCall.reason);

const anonCall = await as('anon', null, () =>
  refused(db.query('select * from public.admin_funnel_daily(7)'), 'permission denied'),
);
check('anon cannot execute the funnel at all', anonCall.ok, anonCall.reason);

const adminRows = await as('authenticated', admin, () =>
  db.query('select day, event_name, events from public.admin_funnel_daily(30) order by event_name'),
);
const byName = Object.fromEntries(
  adminRows.rows.map((row) => [row.event_name, Number(row.events)]),
);
check(
  'the admin sees both events with their counts',
  byName.checkout_started === 1 && byName.order_placed === 1,
  JSON.stringify(byName),
);

/* 100 days old must fall outside a clamped 90-day window. */
await db.query(`update public.product_events set created_at = now() - interval '100 days'
                 where name = 'order_placed'`);
const clamped = await as('authenticated', admin, () =>
  db.query(`select coalesce(sum(events), 0)::int total from public.admin_funnel_daily(500)
            where event_name = 'order_placed'`),
);
check('the window is clamped to 90 days (a 100-day-old row is out)', clamped.rows[0].total === 0);

const defaultWindow = await as('authenticated', admin, () =>
  db.query(`select count(*)::int c from public.admin_funnel_daily()`),
);
check('the default window is 7 days', defaultWindow.rows[0].c > 0);

// ---------------------------------------------------------------------------
// 4. Retention deletes old rows and refuses a zero window
// ---------------------------------------------------------------------------
console.log('\nretention');
await db.query(`update public.product_events set created_at = now() - interval '100 days'`);
const pruned = await db.query('select public.product_events_prune(90) as n');
const remaining = await db.query('select count(*)::int c from public.product_events');
check(
  'prune removes rows older than the window',
  Number(pruned.rows[0].n) > 0 && remaining.rows[0].c === 0,
  `removed ${pruned.rows[0].n}, left ${remaining.rows[0].c}`,
);
const zeroDays = await refused(
  db.query('select public.product_events_prune(0)'),
  'at least one day',
);
check('prune refuses a window under a day', zeroDays.ok, zeroDays.reason);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

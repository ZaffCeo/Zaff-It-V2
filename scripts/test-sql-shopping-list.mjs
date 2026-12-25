#!/usr/bin/env node
/**
 * The shopping list, on a real Postgres.
 *
 * The properties that matter are all database properties: one default list per
 * customer, an item that cannot be written onto someone else's list, a clear
 * that actually deletes, and an audit trail nobody can skip. A source-level test
 * cannot see any of them.
 *
 * Usage: npm run test:sql (or node scripts/test-sql-shopping-list.mjs)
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

/** Refused by either layer: the policy (row-level security) or the owner trigger. */
async function refusedByEither(promise) {
  try {
    const result = await promise;
    return { ok: false, reason: `no error (${JSON.stringify(result.rows?.[0] ?? null)})` };
  } catch (error) {
    const message = String(error?.message ?? error);
    return {
      ok:
        message.includes('row-level security') ||
        message.includes('zaffy_list_item_owner_mismatch'),
      reason: message.split('\n')[0],
    };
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
  await db.query(`insert into auth.users (email) values ('list-alice@zaff.local') returning id`)
).rows[0].id;
const bob = (
  await db.query(`insert into auth.users (email) values ('list-bob@zaff.local') returning id`)
).rows[0].id;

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
// 1. The default list is created on demand and only once
// ---------------------------------------------------------------------------
console.log('\ndefault list');
const first = await as('authenticated', alice, () =>
  db.query('select public.zaffy_default_list() as id'),
);
const aliceList = first.rows[0].id;
check('the first call creates a list', typeof aliceList === 'string' && aliceList.length === 36);

const second = await as('authenticated', alice, () =>
  db.query('select public.zaffy_default_list() as id'),
);
check('the second call returns the same list', second.rows[0].id === aliceList);

const listCount = await db.query(
  'select count(*)::int as n from public.zaffy_shopping_lists where user_id = $1',
  [alice],
);
check(
  'exactly one list exists for the customer',
  listCount.rows[0].n === 1,
  `${listCount.rows[0].n}`,
);

const anon = await (async () => {
  await db.exec('set role authenticated');
  await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
  try {
    return await refused(db.query('select public.zaffy_default_list() as id'), 'not authenticated');
  } finally {
    await db.exec('reset role');
  }
})();
check('an anonymous session cannot get a list', anon.ok, anon.reason);

// ---------------------------------------------------------------------------
// 2. Items belong to the list owner
// ---------------------------------------------------------------------------
console.log('\nitems');
const added = await as('authenticated', alice, () =>
  db.query(
    `insert into public.zaffy_shopping_list_items (list_id, user_id, name, qty, unit)
     values ($1, $2, 'Amul Taaza Milk', 2, 'litre') returning id, checked, position`,
    [aliceList, alice],
  ),
);
check('the owner can add an item', added.rows.length === 1);
check('a new item is unchecked', added.rows[0].checked === false);

const bobList = (
  await as('authenticated', bob, () => db.query('select public.zaffy_default_list() as id'))
).rows[0].id;

const bobReadsAlice = await as('authenticated', bob, () =>
  db.query('select id from public.zaffy_shopping_list_items where user_id = $1', [alice]),
);
check('bob cannot read alice items', bobReadsAlice.rows.length === 0);

const bobWritesOnAlice = await as('authenticated', bob, () =>
  refusedByEither(
    db.query(
      `insert into public.zaffy_shopping_list_items (list_id, user_id, name)
       values ($1, $2, 'forged')`,
      [aliceList, bob],
    ),
  ),
);
check('bob cannot add an item to alice list', bobWritesOnAlice.ok, bobWritesOnAlice.reason);

const mismatch = await as('authenticated', bob, () =>
  refusedByEither(
    db.query(
      `insert into public.zaffy_shopping_list_items (list_id, user_id, name)
       values ($1, $2, 'forged')`,
      [bobList, alice],
    ),
  ),
);
check('a row claiming alice on bob list is refused', mismatch.ok, mismatch.reason);

const emptyName = await refused(
  db.query(
    `insert into public.zaffy_shopping_list_items (list_id, user_id, name)
     values ($1, $2, '   ')`,
    [aliceList, alice],
  ),
  'zaffy_shopping_list_items_name_check',
);
check('a blank name is refused', emptyName.ok, emptyName.reason);

const badQty = await refused(
  db.query(
    `insert into public.zaffy_shopping_list_items (list_id, user_id, name, qty)
     values ($1, $2, 'Zero', 0)`,
    [aliceList, alice],
  ),
  'zaffy_shopping_list_items_qty_check',
);
check('a zero quantity is refused', badQty.ok, badQty.reason);

// ---------------------------------------------------------------------------
// 3. Ticking an item, and the updated_at the trigger owns
// ---------------------------------------------------------------------------
console.log('\nticking');
const itemId = added.rows[0].id;
const tick = await as('authenticated', alice, () =>
  db.query(
    'update public.zaffy_shopping_list_items set checked = true where id = $1 returning checked',
    [itemId],
  ),
);
check('the owner can tick an item off', tick.rows[0].checked === true);

const bobTicks = await as('authenticated', bob, () =>
  db.query('update public.zaffy_shopping_list_items set checked = false where id = $1', [itemId]),
);
check('bob cannot tick alice item', bobTicks.rowCount === 0, `${bobTicks.rowCount} rows`);

const touched = await db.query(
  'select (updated_at >= created_at) as ok from public.zaffy_shopping_list_items where id = $1',
  [itemId],
);
check('updated_at is never before created_at', touched.rows[0].ok === true);

// ---------------------------------------------------------------------------
// 4. Clearing really clears
// ---------------------------------------------------------------------------
console.log('\nclearing');
await db.query(
  `insert into public.zaffy_shopping_list_items (list_id, user_id, name) values ($1, $2, 'Bread')`,
  [aliceList, alice],
);
const cleared = await as('authenticated', alice, () =>
  db.query('delete from public.zaffy_shopping_list_items where list_id = $1', [aliceList]),
);
check('the owner can clear the list', cleared.rowCount === 2, `${cleared.rowCount} rows`);

const left = await db.query(
  'select count(*)::int as n from public.zaffy_shopping_list_items where list_id = $1',
  [aliceList],
);
check('no rows survive the clear', left.rows[0].n === 0);

/* Deleting the list takes its items with it — the cascade, not a second call. */
await db.query(
  `insert into public.zaffy_shopping_list_items (list_id, user_id, name) values ($1, $2, 'Curd')`,
  [aliceList, alice],
);
await db.query('delete from public.zaffy_shopping_lists where id = $1', [aliceList]);
const afterCascade = await db.query(
  'select count(*)::int as n from public.zaffy_shopping_list_items',
);
check(
  'deleting a list removes its items',
  afterCascade.rows[0].n === 0,
  `${afterCascade.rows[0].n} left`,
);

// ---------------------------------------------------------------------------
// 5. Every change is audited
// ---------------------------------------------------------------------------
console.log('\naudit');
const audit = await db.query(
  `select entity_type, action, count(*)::int as n from public.audit_logs
    where entity_type in ('zaffy_shopping_list', 'zaffy_shopping_list_item')
    group by entity_type, action`,
);
const seen = audit.rows.map((r) => `${r.entity_type}:${r.action}`);
check('list inserts are audited', seen.includes('zaffy_shopping_list:insert'), seen.join(','));
check('item inserts are audited', seen.includes('zaffy_shopping_list_item:insert'), seen.join(','));
check('item updates are audited', seen.includes('zaffy_shopping_list_item:update'), seen.join(','));
check('item deletes are audited', seen.includes('zaffy_shopping_list_item:delete'), seen.join(','));

await db.close();

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exit(1);
}

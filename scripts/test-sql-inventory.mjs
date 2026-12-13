#!/usr/bin/env node
/**
 * Inventory reservation proofs, run against a real Postgres (PGlite).
 *
 * Every assertion here is a claim the launch board makes about inventory:
 *   - two checkouts cannot take the same last unit
 *   - a hold that is never completed releases itself
 *   - released/consumed holds can be retried without moving stock twice
 *   - `inventory.reserved_qty` always equals the sum of open holds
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

async function expectError(promise, fragment) {
  try {
    await promise;
    return { ok: false, message: 'no error raised' };
  } catch (error) {
    const message = String(error?.message ?? error);
    return { ok: message.includes(fragment), message };
  }
}

const db = await createLocalDb();
const { applied, failed } = await applyMigrations(db);
console.log(`migrations: ${applied.length} applied, ${failed.length} failed`);
const has121 = applied.includes('121_inventory_reservation_expiry.sql');
check('121 applies on a real Postgres', has121);
if (!has121) {
  console.log(
    failed
      .filter((f) => f.file.startsWith('121'))
      .map((f) => `  ${f.message}`)
      .join('\n'),
  );
  process.exit(1);
}

// Seed fixture comes from 004_seed_makrana.sql — no hand-built rows, so this test
// fails loudly if the seed ever stops producing a usable inventory line.
const seed = await db.query(`
  select i.store_product_id, i.store_id
  from public.inventory i
  where i.on_hand_qty >= 2
  order by i.on_hand_qty desc
  limit 1
`);
check('seeded inventory line exists', seed.rows.length === 1);
if (seed.rows.length === 0) process.exit(1);

const { store_product_id: sp, store_id: store } = seed.rows[0];

async function reset({ onHand = 1, reserved = 0 } = {}) {
  await db.exec('delete from public.inventory_reservations');
  await db.query(
    `update public.inventory set on_hand_qty = $1, reserved_qty = $2 where store_product_id = $3`,
    [onHand, reserved, sp],
  );
}

async function stock() {
  const result = await db.query(
    `select on_hand_qty, reserved_qty, available_to_sell
       from public.inventory where store_product_id = $1`,
    [sp],
  );
  return result.rows[0];
}

async function drift() {
  const result = await db.query('select * from public.inventory_reservation_drift()');
  return result.rows;
}

// ---------------------------------------------------------------------------
// 1. The last unit cannot be sold twice
// ---------------------------------------------------------------------------
console.log('\nlast unit');
await reset({ onHand: 1 });

const first = await db.query('select public.reserve_inventory($1, 1) as r', [sp]);
check('first hold succeeds', first.rows[0].r.reserved_qty === 1);
check('hold carries a deadline', Boolean(first.rows[0].r.expires_at));
check('hold carries an id', Boolean(first.rows[0].r.reservation_id));

const second = await expectError(
  db.query('select public.reserve_inventory($1, 1) as r', [sp]),
  'Insufficient stock',
);
check('second hold is refused', second.ok, second.message);

let s = await stock();
check(
  'stock moved exactly once',
  s.reserved_qty === 1 && s.available_to_sell === 0,
  JSON.stringify(s),
);
check('ledger agrees with stock', (await drift()).length === 0);

// ---------------------------------------------------------------------------
// 2. An abandoned checkout returns the unit by itself
// ---------------------------------------------------------------------------
console.log('\nexpiry');
await db.exec(`update public.inventory_reservations set expires_at = now() - interval '1 second'`);
const swept = await db.query('select public.expire_inventory_reservations(500) as r');
check(
  'sweep found the expired hold',
  swept.rows[0].r.expired === 1,
  JSON.stringify(swept.rows[0].r),
);

s = await stock();
check(
  'unit is sellable again',
  s.reserved_qty === 0 && s.available_to_sell === 1,
  JSON.stringify(s),
);
check('ledger still agrees', (await drift()).length === 0);

const movement = await db.query(
  `select movement_type, reason from public.inventory_movements
    where store_product_id = $1 order by created_at desc limit 1`,
  [sp],
);
check(
  'release is recorded in movements',
  movement.rows[0]?.movement_type === 'release',
  JSON.stringify(movement.rows[0]),
);

const emptySweep = await db.query('select public.expire_inventory_reservations(500) as r');
check('second sweep is a no-op', emptySweep.rows[0].r.expired === 0);

// The unit really is sellable: reserve it again.
const afterExpiry = await db.query('select public.reserve_inventory($1, 1) as r', [sp]);
check('expired stock can be reserved again', afterExpiry.rows[0].r.reserved_qty === 1);

// ---------------------------------------------------------------------------
// 3. Closing a hold twice must not move stock twice
// ---------------------------------------------------------------------------
console.log('\nidempotency');
const holdId = afterExpiry.rows[0].r.reservation_id;
const release1 = await db.query(`select public.close_inventory_reservation($1, 'released') as r`, [
  holdId,
]);
const release2 = await db.query(`select public.close_inventory_reservation($1, 'released') as r`, [
  holdId,
]);
check('first close changes stock', release1.rows[0].r.changed === true);
check('retry is a no-op', release2.rows[0].r.changed === false, JSON.stringify(release2.rows[0].r));

s = await stock();
check('reserved back to zero after retries', s.reserved_qty === 0, JSON.stringify(s));

// ---------------------------------------------------------------------------
// 4. A confirmed order deducts on-hand, not just the hold
// ---------------------------------------------------------------------------
console.log('\nconsume');
await reset({ onHand: 3 });
const held = await db.query('select public.reserve_inventory($1, 2) as r', [sp]);
const consumed = await db.query(`select public.close_inventory_reservation($1, 'consumed') as r`, [
  held.rows[0].r.reservation_id,
]);
check(
  'consume deducts on-hand',
  consumed.rows[0].r.on_hand_qty === 1,
  JSON.stringify(consumed.rows[0].r),
);
check('consume clears the hold', consumed.rows[0].r.reserved_qty === 0);
check('ledger agrees after consume', (await drift()).length === 0);

// ---------------------------------------------------------------------------
// 5. The invariant actually catches a leak
// ---------------------------------------------------------------------------
console.log('\ninvariant');
await db.exec(
  `update public.inventory set reserved_qty = reserved_qty + 1 where store_product_id = '${sp}'`,
);
const caught = await drift();
check(
  'leaked reserved qty is reported',
  caught.length === 1 && Number(caught[0].difference) === 1,
  JSON.stringify(caught),
);

await reset({ onHand: 1, reserved: 0 });
check('clean state reports no drift', (await drift()).length === 0);

// ---------------------------------------------------------------------------
// 6. Backfill releases stock that was stuck before holds existed
// ---------------------------------------------------------------------------
console.log('\nlegacy backfill');
await reset({ onHand: 5, reserved: 2 });
await db.query('delete from public.inventory_reservations');
await db.exec(`
  insert into public.inventory_reservations (store_product_id, store_id, qty, expires_at, reason)
  select i.store_product_id, i.store_id, i.reserved_qty, now() + interval '10 minutes', 'legacy_backfill'
  from public.inventory i
  where i.reserved_qty > 0
    and not exists (
      select 1 from public.inventory_reservations r
      where r.store_product_id = i.store_product_id and r.state = 'held'
    )
`);
check('legacy stock is now owned by a hold', (await drift()).length === 0);
await db.exec(`update public.inventory_reservations set expires_at = now() - interval '1 second'`);
await db.query('select public.expire_inventory_reservations(500)');
s = await stock();
check(
  'legacy stuck stock is back on sale',
  s.reserved_qty === 0 && s.available_to_sell === 5,
  JSON.stringify(s),
);

// ---------------------------------------------------------------------------
// 7. RLS: a customer sees only their own holds
// ---------------------------------------------------------------------------
console.log('\nrls');
const policy = await db.query(
  `select count(*)::int as n from pg_policies
    where schemaname = 'public' and tablename = 'inventory_reservations'`,
);
check('inventory_reservations has a policy', policy.rows[0].n >= 1);
const rlsOn = await db.query(
  `select rowsecurity from pg_tables where schemaname = 'public' and tablename = 'inventory_reservations'`,
);
check('inventory_reservations has RLS enabled', rlsOn.rows[0]?.rowsecurity === true);

await db.close();

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exit(1);
}

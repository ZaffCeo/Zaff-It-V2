#!/usr/bin/env node
/**
 * Shopping memory, on a real Postgres: consent, isolation, promotion, deletion.
 *
 * The brief's requirements are mostly statements about *who may see what* and
 * *what may become a fact*, which is exactly what a policy test can prove and a
 * source-reading test cannot. Two customers are created, each session becomes
 * `authenticated` with a JWT claim, and the assertions are made from that side.
 *
 * Usage: npm run test:sql (or node scripts/test-sql-shopping-memory.mjs)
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
  await db.query(`insert into auth.users (email) values ('mem-alice@zaff.local') returning id`)
).rows[0].id;
const bob = (
  await db.query(`insert into auth.users (email) values ('mem-bob@zaff.local') returning id`)
).rows[0].id;
/* auth.users already creates the profile via trigger; name it, do not insert it. */
await db.query(`update public.profiles set full_name = 'Alice' where id = $1`, [alice]);
await db.query(`update public.profiles set full_name = 'Bob' where id = $1`, [bob]);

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
// 1. Consent is OFF by default
// ---------------------------------------------------------------------------
console.log('\nconsent');
const defaultEnabled = (
  await db.query(`select column_default from information_schema.columns
                   where table_name = 'zaffy_user_settings' and column_name = 'memory_enabled'`)
).rows[0]?.column_default;
check(
  'memory_enabled defaults to false',
  String(defaultEnabled).includes('false'),
  String(defaultEnabled),
);

const settings = await as('authenticated', alice, () =>
  db.query('select memory_enabled from public.zaffy_user_settings'),
);
check('a customer with no settings row has no consent to read', settings.rows.length === 0);

const aliceInsertSettings = await as('authenticated', alice, () =>
  db.query(
    `insert into public.zaffy_user_settings (user_id, memory_enabled) values ($1, true)
     returning memory_enabled`,
    [alice],
  ),
);
check('alice may turn her own memory on', aliceInsertSettings.rows[0]?.memory_enabled === true);

const bobWritesAlice = await as('authenticated', bob, () =>
  refused(
    db.query(`insert into public.zaffy_user_settings (user_id, memory_enabled) values ($1, true)`, [
      alice,
    ]),
    'row-level security',
  ),
);
check('bob cannot write alice settings', bobWritesAlice.ok, bobWritesAlice.reason);

// ---------------------------------------------------------------------------
// 2. Isolation: each customer sees only their own memories
// ---------------------------------------------------------------------------
console.log('\nisolation');
await db.query(
  `insert into public.zaffy_user_memories (user_id, memory_type, memory_content, source, status, user_approved)
   values ($1, 'brand', 'prefers Amul milk', 'customer_confirmed', 'confirmed', true),
          ($2, 'brand', 'prefers Amul butter', 'customer_confirmed', 'confirmed', true)`,
  [alice, bob],
);

const aliceRows = await as('authenticated', alice, () =>
  db.query('select user_id, memory_content from public.zaffy_user_memories'),
);
check(
  'alice sees exactly her own memory',
  aliceRows.rows.length === 1 && aliceRows.rows[0].user_id === alice,
);

const bobReadsAlice = await as('authenticated', bob, () =>
  db.query('select memory_content from public.zaffy_user_memories where user_id = $1', [alice]),
);
check('bob cannot read alice rows even with a filter', bobReadsAlice.rows.length === 0);

const bobForge = await as('authenticated', bob, () =>
  refused(
    db.query(
      `insert into public.zaffy_user_memories (user_id, memory_type, memory_content, source, status, user_approved)
       values ($1, 'brand', 'forged', 'customer_confirmed', 'confirmed', true)`,
      [alice],
    ),
    'row-level security',
  ),
);
check('bob cannot write a memory onto alice', bobForge.ok, bobForge.reason);

const bobEditAlice = await as('authenticated', bob, () =>
  db.query(`update public.zaffy_user_memories set memory_content = 'hijacked' where user_id = $1`, [
    alice,
  ]),
);
check('bob cannot edit alice memory', bobEditAlice.rowCount === 0, `${bobEditAlice.rowCount} rows`);

// ---------------------------------------------------------------------------
// 3. An inferred preference cannot become a confirmed fact without approval
// ---------------------------------------------------------------------------
console.log('\npromotion');
const inferred = await as('authenticated', alice, () =>
  db.query(
    `insert into public.zaffy_user_memories (user_id, memory_type, memory_content, source, status, user_approved, evidence_count)
     values ($1, 'habit', '2 litre milk weekly', 'system_inferred', 'pending', false, 3)
     returning id`,
    [alice],
  ),
);
const inferredId = inferred.rows[0].id;

const unapprovedConfirm = await refused(
  db.query(`update public.zaffy_user_memories set status = 'confirmed' where id = $1`, [
    inferredId,
  ]),
  'zaffy_memories_confirmed_needs_approval',
);
check(
  'SQL refuses a confirmed row that was never approved',
  unapprovedConfirm.ok,
  unapprovedConfirm.reason,
);

const approvedButInferred = await refused(
  db.query(
    `update public.zaffy_user_memories set status = 'confirmed', user_approved = false where id = $1`,
    [inferredId],
  ),
  'zaffy_memories_confirmed_needs_approval',
);
check(
  'SQL refuses confirmed + not approved in one statement',
  approvedButInferred.ok,
  approvedButInferred.reason,
);

const promoted = await as('authenticated', alice, () =>
  db.query(
    `update public.zaffy_user_memories
        set status = 'confirmed', user_approved = true, source = 'customer_confirmed'
      where id = $1 returning status, source`,
    [inferredId],
  ),
);
check(
  'the customer can promote it, and it becomes customer_confirmed',
  promoted.rows[0]?.status === 'confirmed' && promoted.rows[0]?.source === 'customer_confirmed',
);

// ---------------------------------------------------------------------------
// 4. Deletion: one row, and clear-all
// ---------------------------------------------------------------------------
console.log('\ndeletion');
const deleteOne = await as('authenticated', alice, () =>
  db.query(`delete from public.zaffy_user_memories where id = $1`, [inferredId]),
);
check('alice can forget one memory', deleteOne.rowCount === 1);

const clearAll = await as('authenticated', alice, () =>
  db.query(`delete from public.zaffy_user_memories where user_id = $1`, [alice]),
);
check('alice can clear her memories', clearAll.rowCount >= 1);

const bobSurvives = await db.query(
  `select count(*)::int as n from public.zaffy_user_memories where user_id = $1`,
  [bob],
);
check(
  'clearing alice memory does not touch bob',
  bobSurvives.rows[0].n === 1,
  `${bobSurvives.rows[0].n} rows`,
);

// ---------------------------------------------------------------------------
// 5. Audit: every change is recorded by the trigger, not by the caller
// ---------------------------------------------------------------------------
console.log('\naudit');
const audit = await db.query(
  `select action, count(*)::int as n from public.audit_logs
    where entity_type = 'zaffy_user_memory' group by action order by action`,
);
const byAction = Object.fromEntries(audit.rows.map((r) => [r.action, r.n]));
check('inserts are audited', (byAction.insert ?? 0) >= 3, JSON.stringify(byAction));
check('updates are audited', (byAction.update ?? 0) >= 1, JSON.stringify(byAction));
check('deletes are audited', (byAction.delete ?? 0) >= 2, JSON.stringify(byAction));

const auditPayload = await db.query(
  `select new_data from public.audit_logs
    where entity_type = 'zaffy_user_memory' and action = 'update' limit 1`,
);
check(
  'the audit row carries the new value',
  /* jsonb comes back as an object from PGlite, not as a string. */
  JSON.stringify(auditPayload.rows[0]?.new_data ?? {}).includes('confirmed'),
);

// ---------------------------------------------------------------------------
// 6. Dedupe key is per user, and only when present
// ---------------------------------------------------------------------------
console.log('\ndedupe');
await db.query(
  `insert into public.zaffy_user_memories (user_id, memory_type, memory_content, source, status, user_approved, memory_key)
   values ($1, 'brand', 'Amul milk', 'customer_confirmed', 'confirmed', true, 'brand:amul-milk')`,
  [bob],
);
const dupe = await refused(
  db.query(
    `insert into public.zaffy_user_memories (user_id, memory_type, memory_content, source, status, user_approved, memory_key)
     values ($1, 'brand', 'Amul milk again', 'customer_confirmed', 'confirmed', true, 'brand:amul-milk')`,
    [bob],
  ),
  'uq_zaffy_mem_user_key',
);
check('the same key cannot be stored twice for one user', dupe.ok, dupe.reason);

await db.close();

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exit(1);
}

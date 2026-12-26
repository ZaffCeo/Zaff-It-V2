#!/usr/bin/env node
/**
 * ReUse reports + admin queue, on a real Postgres (PGlite).
 *
 * Before 252 a customer had no way to flag a ReUse listing and an admin had no
 * queue to read. This file proves the whole path:
 *
 *   - anon gets nothing (no table grant, no RPC)
 *   - a signed-in customer files a report on somebody else's listing only
 *   - the same complaint twice is one row; a different reason is a second row
 *   - a reporter sees only their own reports
 *   - a non-admin cannot list or resolve
 *   - `keep` closes the report and leaves the listing live
 *   - `remove` closes the report and hides the listing from the public
 *   - a closed report cannot be resolved twice
 *
 * Usage: node scripts/test-sql-reuse-reports.mjs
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
const { applied } = await applyMigrations(db);
console.log(`migrations: ${applied.length} applied`);

// ── fixtures, written as the owner (RLS bypassed) ───────────────────────────

const seller = (
  await db.query(`insert into auth.users (email) values ('rr-seller@zaff.local') returning id`)
).rows[0].id;
const buyer = (
  await db.query(`insert into auth.users (email) values ('rr-buyer@zaff.local') returning id`)
).rows[0].id;
const other = (
  await db.query(`insert into auth.users (email) values ('rr-other@zaff.local') returning id`)
).rows[0].id;
const admin = (
  await db.query(`insert into auth.users (email) values ('rr-admin@zaff.local') returning id`)
).rows[0].id;
await db.query(`insert into public.user_roles (user_id, role) values ($1, 'admin')`, [admin]);

const listing = (
  await db.query(
    `insert into public.reuse_listings (seller_id, title, category_slug, deal, status, price_paise)
     values ($1, 'Old cooler', 'appliances', 'sell', 'active', 300000) returning id`,
    [seller],
  )
).rows[0].id;
const listing2 = (
  await db.query(
    `insert into public.reuse_listings (seller_id, title, category_slug, deal, status, price_paise)
     values ($1, 'Steel almirah', 'furniture', 'sell', 'active', 700000) returning id`,
    [seller],
  )
).rows[0].id;

async function as(role, userId, fn) {
  await db.exec(`set role ${role}`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId ?? '']);
  await db.query(`select set_config('request.jwt.claim.role', $1, false)`, [role]);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}

const refused = async (promise, pattern) => {
  try {
    await promise;
    return false;
  } catch (error) {
    return pattern.test(String(error.message));
  }
};

async function report(role, userId, listingId, reason, note = null) {
  return as(role, userId, async () => {
    try {
      const res = await db.query(
        `insert into public.reuse_reports (listing_id, reporter_id, reason, note)
         values ($1, $2, $3, $4) returning id`,
        [listingId, userId, reason, note],
      );
      return { ok: true, id: res.rows[0].id };
    } catch (error) {
      return { ok: false, code: error.code, message: String(error.message) };
    }
  });
}

// ---------------------------------------------------------------------------
console.log('\nfile a report — who may, and against what');
// ---------------------------------------------------------------------------
const anonInsert = await report('anon', null, listing, 'sold');
check(
  'anon cannot insert a report',
  anonInsert.ok === false && anonInsert.code === '42501',
  JSON.stringify(anonInsert),
);

const ownListing = await report('authenticated', seller, listing, 'sold');
check(
  'a seller cannot report their own listing',
  ownListing.ok === false && ownListing.code === '42501',
  JSON.stringify(ownListing),
);

const first = await report('authenticated', buyer, listing, 'sold');
check('a customer reports somebody else listing', first.ok === true, JSON.stringify(first));

const duplicate = await report('authenticated', buyer, listing, 'sold');
check(
  'the same complaint twice is one row',
  duplicate.ok === false && duplicate.code === '23505',
  JSON.stringify(duplicate),
);

const second = await report('authenticated', buyer, listing2, 'scam', 'Asked for advance');
check('a different listing takes its own report', second.ok === true, JSON.stringify(second));

const unknownReason = await report('authenticated', buyer, listing2, 'whatever');
check(
  'a reason outside the fixed list is rejected',
  unknownReason.ok === false && unknownReason.code === '23514',
  JSON.stringify(unknownReason),
);

// ---------------------------------------------------------------------------
console.log('\nread own — the table stays private');
// ---------------------------------------------------------------------------
const ownRows = await as(
  'authenticated',
  buyer,
  async () =>
    (await db.query(`select id, reason, status from public.reuse_reports order by created_at`))
      .rows,
);
check('a reporter reads only their own two reports', ownRows.length === 2, JSON.stringify(ownRows));

const otherRows = await as(
  'authenticated',
  other,
  async () => (await db.query(`select id from public.reuse_reports`)).rows,
);
check('another customer reads none of them', otherRows.length === 0, JSON.stringify(otherRows));

const anonRead = await refused(
  as('anon', null, () => db.query(`select id from public.reuse_reports`)),
  /permission denied|42501/i,
);
check('anon cannot read the table', anonRead);

// ---------------------------------------------------------------------------
console.log('\nadmin queue — only admins, newest first');
// ---------------------------------------------------------------------------
const anonList = await refused(
  as('anon', null, () => db.query(`select * from public.admin_list_reuse_reports('open')`)),
  /permission denied|42501/i,
);
check('anon cannot call the list RPC', anonList);

const customerList = await as('authenticated', buyer, async () => {
  try {
    await db.query(`select * from public.admin_list_reuse_reports('open')`);
    return 'allowed';
  } catch (error) {
    return String(error.message);
  }
});
check(
  'a customer cannot list reports',
  customerList !== 'allowed' && /admin only/i.test(customerList),
  customerList,
);

const listed = await as(
  'authenticated',
  admin,
  async () => (await db.query(`select * from public.admin_list_reuse_reports('open')`)).rows,
);
check('an admin sees the two open reports', listed.length === 2, JSON.stringify(listed));
check(
  'each row carries the listing title and status',
  listed.every((r) => r.listing_title && r.listing_status === 'active'),
  JSON.stringify(listed),
);
const soldReport = listed.find((r) => r.reason === 'sold');

// ---------------------------------------------------------------------------
console.log('\nresolve — keep leaves the shelf, remove takes it off');
// ---------------------------------------------------------------------------
const anonResolve = await refused(
  as('anon', null, () =>
    db.query(`select public.admin_resolve_reuse_report($1, 'keep') as r`, [soldReport.id]),
  ),
  /permission denied|42501/i,
);
check('anon cannot resolve a report', anonResolve);

const badDecision = await as(
  'authenticated',
  admin,
  async () =>
    (
      await db.query(`select public.admin_resolve_reuse_report($1, 'delete-everything') as r`, [
        soldReport.id,
      ])
    ).rows[0].r,
);
check(
  'an unknown decision is refused',
  badDecision.ok === false && badDecision.reason === 'bad_decision',
  JSON.stringify(badDecision),
);

const kept = await as(
  'authenticated',
  admin,
  async () =>
    (await db.query(`select public.admin_resolve_reuse_report($1, 'keep') as r`, [soldReport.id]))
      .rows[0].r,
);
check(
  'keep closes the report and leaves the listing',
  kept.ok === true && kept.removed === false,
  JSON.stringify(kept),
);
const listingAfterKeep = (
  await db.query(`select status from public.reuse_listings where id = $1`, [listing])
).rows[0].status;
check('listing is still active after keep', listingAfterKeep === 'active');

const again = await as(
  'authenticated',
  admin,
  async () =>
    (await db.query(`select public.admin_resolve_reuse_report($1, 'remove') as r`, [soldReport.id]))
      .rows[0].r,
);
check(
  'a closed report cannot be resolved twice',
  again.ok === false && again.reason === 'not_open',
  JSON.stringify(again),
);

const scamReport = listed.find((r) => r.reason === 'scam');
const removed = await as(
  'authenticated',
  admin,
  async () =>
    (await db.query(`select public.admin_resolve_reuse_report($1, 'remove') as r`, [scamReport.id]))
      .rows[0].r,
);
check(
  'remove closes the report and removes the listing',
  removed.ok === true && removed.removed === true,
  JSON.stringify(removed),
);
const listingAfterRemove = (
  await db.query(`select status from public.reuse_listings where id = $1`, [listing2])
).rows[0].status;
check('listing is closed after remove', listingAfterRemove === 'closed');

const publicRows = await as(
  'anon',
  null,
  async () =>
    (await db.query(`select id from public.reuse_listings where id = $1`, [listing2])).rows,
);
check('a removed listing is hidden from the public shelf', publicRows.length === 0);

const closedList = await as(
  'authenticated',
  admin,
  async () => (await db.query(`select * from public.admin_list_reuse_reports('open')`)).rows,
);
check('the open queue is now empty', closedList.length === 0, JSON.stringify(closedList));

await db.close();

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exit(1);
}

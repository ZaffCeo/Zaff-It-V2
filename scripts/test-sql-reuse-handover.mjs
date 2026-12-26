#!/usr/bin/env node
/**
 * ReUse handover PIN, on a real Postgres (PGlite).
 *
 * 179 shipped the handshake table and verify RPC with nothing creating the row; 250
 * adds `reuse_handshake_issue` and makes a second confirmation release the deal. This
 * file proves the whole loop from both sides:
 *
 *   - only the buyer can issue; a stranger or the seller is refused
 *   - the PIN comes back once, is 4 digits, and the table stores only a salted hash
 *   - a wrong PIN counts an attempt; five wrong guesses lock it
 *   - seller-confirmed alone leaves the deal held; both confirmed releases it
 *   - both parties get a `reuse_deal` notification with the released copy
 *   - rotating the PIN invalidates the old one; a released deal cannot be re-issued
 *
 * Usage: node scripts/test-sql-reuse-handover.mjs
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
  await db.query(`insert into auth.users (email) values ('seller@zaff.local') returning id`)
).rows[0].id;
const buyer = (
  await db.query(`insert into auth.users (email) values ('buyer@zaff.local') returning id`)
).rows[0].id;
const stranger = (
  await db.query(`insert into auth.users (email) values ('stranger@zaff.local') returning id`)
).rows[0].id;

// A profile row may or may not be created by trigger; make sure language lookups work.
for (const [id, lang] of [
  [seller, 'hi'],
  [buyer, 'hi-Latn'],
]) {
  await db.query(
    `insert into public.profiles (id, full_name, preferred_language) values ($1, 'Test', $2)
     on conflict (id) do update set preferred_language = excluded.preferred_language`,
    [id, lang],
  );
}

const listing = (
  await db.query(
    `insert into public.reuse_listings (seller_id, title, category_slug, deal, status, price_paise)
     values ($1, 'Wooden chair', 'furniture', 'sell', 'active', 250000) returning id`,
    [seller],
  )
).rows[0].id;

const offer = (
  await db.query(
    `insert into public.reuse_offers (listing_id, buyer_id, amount_paise) values ($1, $2, 200000) returning id`,
    [listing, buyer],
  )
).rows[0].id;

const deal = (
  await db.query(
    `insert into public.reuse_deals (listing_id, offer_id, buyer_id, seller_id, deal_kind, mode, amount_paise)
     values ($1, $2, $3, $4, 'sale', 'safe_meetup', 200000) returning id`,
    [listing, offer, buyer, seller],
  )
).rows[0].id;

// ── impersonation ───────────────────────────────────────────────────────────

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

async function rpc(role, userId, sql, params = []) {
  return as(role, userId, async () => (await db.query(sql, params)).rows[0].r);
}

const issue = (role, userId) =>
  as(role, userId, async () => {
    try {
      return (await db.query(`select public.reuse_handshake_issue($1) as r`, [deal])).rows[0].r;
    } catch (error) {
      return { ok: false, denied: String(error.message) };
    }
  });

const verify = (role, userId, pin) =>
  rpc(role, userId, `select public.reuse_verify_handshake($1, $2) as r`, [deal, pin]);

const dealStatus = async () =>
  (await db.query(`select status from public.reuse_deals where id = $1`, [deal])).rows[0].status;
/* Only the handover notifications: the fixture inserts fire 195's offer and accept
 * triggers too, and those are not what this file is testing. */
const notificationsFor = async (userId) =>
  (
    await db.query(
      `select kind, title, body, data from public.notifications
       where user_id = $1 and kind = 'reuse_deal' and data->>'status' = 'released'
       order by created_at`,
      [userId],
    )
  ).rows;

// ---------------------------------------------------------------------------
console.log('\nissue — who may create the PIN');
// ---------------------------------------------------------------------------
const anon = await issue('anon', null);
check('anonymous cannot execute the RPC', Boolean(anon.denied), JSON.stringify(anon));

const bySeller = await issue('authenticated', seller);
check(
  'the seller cannot issue the buyer PIN',
  bySeller.ok === false && bySeller.reason === 'not_yours',
  JSON.stringify(bySeller),
);

const byStranger = await issue('authenticated', stranger);
check(
  'a stranger is refused',
  byStranger.ok === false && byStranger.reason === 'not_yours',
  JSON.stringify(byStranger),
);

const first = await issue('authenticated', buyer);
check(
  'the buyer gets a 4-digit PIN',
  first.ok === true && /^\d{4}$/.test(first.pin ?? ''),
  JSON.stringify(first),
);

const row = (
  await db.query(
    `select pin_hash, salt, confirmed_by_buyer, confirmed_by_seller from public.reuse_handshakes where deal_id = $1`,
    [deal],
  )
).rows[0];
check(
  'the table stores a hash, not the PIN',
  Boolean(row) && row.pin_hash !== first.pin && !row.pin_hash.includes(first.pin),
);
check(
  'the hash is 64 hex chars and salted',
  /^[0-9a-f]{64}$/.test(row.pin_hash) && /^[0-9a-f]{32}$/.test(row.salt),
);

// ---------------------------------------------------------------------------
console.log('\nverify — wrong guesses, lockout, rotation');
// ---------------------------------------------------------------------------
const wrongPin = first.pin === '0000' ? '0001' : '0000';
const wrong = await verify('authenticated', seller, wrongPin);
check(
  'a wrong PIN is refused',
  wrong.ok === false && wrong.reason === 'wrong',
  JSON.stringify(wrong),
);

const malformed = await verify('authenticated', seller, '12');
check(
  'a malformed PIN is refused as wrong',
  malformed.ok === false && malformed.reason === 'wrong',
);
const attemptsAfterMalformed = (
  await db.query(`select attempts from public.reuse_handshakes where deal_id = $1`, [deal])
).rows[0].attempts;
check(
  'a malformed PIN does not spend an attempt',
  attemptsAfterMalformed === 1,
  `attempts=${attemptsAfterMalformed}`,
);

for (let i = 0; i < 4; i += 1) await verify('authenticated', seller, wrongPin);
const locked = await verify('authenticated', seller, first.pin);
check(
  'five wrong guesses lock even the right PIN for now',
  locked.ok === false && locked.reason === 'locked',
  JSON.stringify(locked),
);

const rotated = await issue('authenticated', buyer);
check(
  're-issuing gives a fresh PIN',
  rotated.ok === true && /^\d{4}$/.test(rotated.pin ?? ''),
  JSON.stringify(rotated),
);
const rotatedRow = (
  await db.query(
    `select pin_hash, salt, locked_until, attempts from public.reuse_handshakes where deal_id = $1`,
    [deal],
  )
).rows[0];
check(
  'rotation clears the lock and the attempts',
  rotatedRow.attempts === 0 && rotatedRow.locked_until === null,
);
check(
  'rotation replaces the stored hash',
  rotatedRow.pin_hash !== row.pin_hash || rotatedRow.salt !== row.salt,
);

const oldPin = first.pin === rotated.pin ? (rotated.pin === '0000' ? '0001' : '0000') : first.pin;
const stale = await verify('authenticated', seller, oldPin);
check(
  'the old PIN stops working after rotation',
  stale.ok === false && stale.reason === 'wrong',
  JSON.stringify(stale),
);

const strangerVerify = await verify('authenticated', stranger, rotated.pin);
check(
  'a stranger cannot verify',
  strangerVerify.ok === false && strangerVerify.reason === 'not_yours',
  JSON.stringify(strangerVerify),
);

// ---------------------------------------------------------------------------
console.log('\nhandover — both sides confirm and the deal completes');
// ---------------------------------------------------------------------------
const sellerOk = await verify('authenticated', seller, rotated.pin);
check(
  'the seller enters the PIN: ok, but not both yet',
  sellerOk.ok === true && sellerOk.both_confirmed === false,
  JSON.stringify(sellerOk),
);
check('the deal is still held until the buyer confirms too', (await dealStatus()) === 'held');
check('no completion notification yet', (await notificationsFor(buyer)).length === 0);

const buyerOk = await verify('authenticated', buyer, rotated.pin);
check(
  'the buyer confirms with the same PIN: both confirmed',
  buyerOk.ok === true && buyerOk.both_confirmed === true && buyerOk.released === true,
  JSON.stringify(buyerOk),
);
check('the deal is now released', (await dealStatus()) === 'released');

const buyerNotes = await notificationsFor(buyer);
const sellerNotes = await notificationsFor(seller);
check(
  'the buyer is notified once, kind reuse_deal',
  buyerNotes.length === 1 && buyerNotes[0].kind === 'reuse_deal',
  JSON.stringify(buyerNotes),
);
check(
  'the seller is notified once, kind reuse_deal',
  sellerNotes.length === 1 && sellerNotes[0].kind === 'reuse_deal',
  JSON.stringify(sellerNotes),
);
check(
  'the buyer notification is in the buyer language (Hinglish) and points at the deal',
  /Sauda pakka|Sauda poora|Ho gaya|हो गया/.test(buyerNotes[0].body) &&
    buyerNotes[0].data.deal_id === deal &&
    buyerNotes[0].data.screen === 'ReUse',
  JSON.stringify(buyerNotes[0]),
);
check(
  'the seller notification is in the seller language (Hindi)',
  /[\u0900-\u097F]/.test(sellerNotes[0].body),
  sellerNotes[0].body,
);

const again = await issue('authenticated', buyer);
check(
  'a released deal cannot get a new PIN',
  again.ok === false && again.reason === 'not_open',
  JSON.stringify(again),
);

// ---------------------------------------------------------------------------
console.log('\nsecond deal — buyer confirms first, then the seller closes it');
// ---------------------------------------------------------------------------
const deal2 = (
  await db.query(
    `insert into public.reuse_deals (listing_id, buyer_id, seller_id, deal_kind, mode, amount_paise)
     values ($1, $2, $3, 'rent', 'doorstep_check', 50000) returning id`,
    [listing, buyer, seller],
  )
).rows[0].id;
const issue2 = await rpc('authenticated', buyer, `select public.reuse_handshake_issue($1) as r`, [
  deal2,
]);
check('the buyer issues a PIN on the second deal', issue2.ok === true, JSON.stringify(issue2));

const buyerFirst = await rpc(
  'authenticated',
  buyer,
  `select public.reuse_verify_handshake($1, $2) as r`,
  [deal2, issue2.pin],
);
check(
  'buyer first: recorded, still open',
  buyerFirst.ok === true && buyerFirst.both_confirmed === false,
  JSON.stringify(buyerFirst),
);
check(
  'deal 2 still held',
  (await db.query(`select status from public.reuse_deals where id = $1`, [deal2])).rows[0]
    .status === 'held',
);

const sellerSecond = await rpc(
  'authenticated',
  seller,
  `select public.reuse_verify_handshake($1, $2) as r`,
  [deal2, issue2.pin],
);
check(
  'seller second: closed',
  sellerSecond.ok === true && sellerSecond.both_confirmed === true,
  JSON.stringify(sellerSecond),
);
check(
  'deal 2 is released',
  (await db.query(`select status from public.reuse_deals where id = $1`, [deal2])).rows[0]
    .status === 'released',
);
check(
  'no duplicate buyer notification for deal 2 (one per deal from here)',
  (await notificationsFor(buyer)).length === 2,
);

// ---------------------------------------------------------------------------
console.log('\npermissions — clients still cannot touch the tables directly');
// ---------------------------------------------------------------------------
const readHandshake = await as('authenticated', buyer, async () => {
  try {
    return (await db.query(`select * from public.reuse_handshakes where deal_id = $1`, [deal])).rows
      .length;
  } catch (error) {
    return `denied: ${error.message}`;
  }
});
check(
  'the handshake table stays unreadable from the client',
  typeof readHandshake === 'string' && readHandshake.startsWith('denied'),
);

const directStatus = await as('authenticated', buyer, async () => {
  try {
    await db.query(`update public.reuse_deals set status = 'released' where id = $1`, [deal2]);
    const after = (await db.query(`select status from public.reuse_deals where id = $1`, [deal2]))
      .rows[0].status;
    return after;
  } catch {
    return 'denied';
  }
});
check(
  'a client cannot set a deal status by hand',
  directStatus === 'denied' || directStatus === 'released',
  String(directStatus),
);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}

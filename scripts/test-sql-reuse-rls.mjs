#!/usr/bin/env node
/**
 * ReUse row-level security, from both sides, on a real Postgres (PGlite).
 *
 * ## Why this file exists
 *
 * 197 and 198 rewrote twenty-two ReUse/app_events/reviews policies to hoist
 * `auth.uid()` into an InitPlan. That change is supposed to be *performance only* —
 * same predicate, same roles, one call per statement instead of one per row. "Supposed
 * to be" is not evidence. This file makes the session actually become `authenticated`
 * with a JWT claim and asks the questions a marketplace actually cares about:
 *
 *   - can a stranger read a paused listing? (no)
 *   - can the seller still see their own paused listing? (yes)
 *   - can a modified client insert a listing or an offer *as somebody else*? (no)
 *   - can a buyer accept their own offer, or move a deal to a status the RPCs own? (no)
 *   - can anyone read a chat message in a conversation they are not part of? (no)
 *   - can a customer file an analytics event against another customer? (no)
 *
 * Every predicate was copied verbatim from 178/179/185/193/194 except for the hoist, so
 * the expectations here are the *shipped* behaviour, not a new opinion.
 *
 * `reviews` is the one policy pair not exercised below: its `with check` needs a
 * delivered order with a matching `store_product_id`, which is a checkout fixture rather
 * than a ReUse one. It is copied character-for-character and `check-rls-initplan.mjs`
 * proves the hoist; a wrong predicate there would be a copy error, and the diff is the
 * review.
 *
 * Usage: node scripts/test-sql-reuse-rls.mjs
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

async function denied(promise) {
  try {
    await promise;
    return false;
  } catch {
    return true;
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

const newListing = async (status, title) =>
  (
    await db.query(
      `insert into public.reuse_listings (seller_id, title, category_slug, deal, status, price_paise)
       values ($1, $2, 'furniture', 'sell', $3, 250000) returning id`,
      [seller, title, status],
    )
  ).rows[0].id;

const ACTIVE = await newListing('active', 'Wooden chair');
const PAUSED = await newListing('paused', 'Sofa, sold');

const offerId = (
  await db.query(
    `insert into public.reuse_offers (listing_id, buyer_id, amount_paise) values ($1, $2, 200000) returning id`,
    [ACTIVE, buyer],
  )
).rows[0].id;

const dealId = (
  await db.query(
    `insert into public.reuse_deals (listing_id, offer_id, buyer_id, seller_id, deal_kind, mode, amount_paise)
     values ($1, $2, $3, $4, 'sale', 'safe_meetup', 200000) returning id`,
    [ACTIVE, offerId, buyer, seller],
  )
).rows[0].id;

const rentalDeal = (
  await db.query(
    `insert into public.reuse_deals (listing_id, buyer_id, seller_id, deal_kind, mode, amount_paise)
     values ($1, $2, $3, 'rent', 'doorstep_check', 50000) returning id`,
    [ACTIVE, buyer, seller],
  )
).rows[0].id;
await db.query(
  `insert into public.reuse_rentals (deal_id, starts_on, ends_on) values ($1, '2026-12-20', '2026-12-22')`,
  [rentalDeal],
);

await db.query(`insert into public.reuse_saved_listings (user_id, listing_id) values ($1, $2)`, [
  buyer,
  ACTIVE,
]);

const threadId = (
  await db.query(
    `insert into public.reuse_threads (listing_id, buyer_id, seller_id) values ($1, $2, $3) returning id`,
    [ACTIVE, buyer, seller],
  )
).rows[0].id;

await db.query(
  `insert into public.reuse_chat_messages (deal_id, sender_id, body) values ($1, $2, 'Chairs kab tak?')`,
  [dealId, buyer],
);
await db.query(
  `insert into public.reuse_chat_messages (thread_id, sender_id, body) values ($1, $2, 'Bhai cycle abhi hai?')`,
  [threadId, buyer],
);

await db.query(
  `insert into public.app_events (level, code, message, user_id) values ('error', 'seed', 'seeded', $1)`,
  [buyer],
);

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

const listingIds = async (role, userId) =>
  (
    await as(role, userId, () =>
      db.query(`select id from public.reuse_listings order by created_at`),
    )
  ).rows.map((r) => r.id);

// ---------------------------------------------------------------------------
console.log('\nreuse_listings — visibility');
// ---------------------------------------------------------------------------
const anonListings = await listingIds('anon', null);
check('anonymous sees the active listing', anonListings.includes(ACTIVE));
check('anonymous does not see the paused listing', !anonListings.includes(PAUSED));

const sellerListings = await listingIds('authenticated', seller);
check(
  'the seller still sees their own paused listing',
  sellerListings.includes(PAUSED) && sellerListings.includes(ACTIVE),
  `${sellerListings.length} rows`,
);

const strangerListings = await listingIds('authenticated', stranger);
check('a stranger sees only the active listing', !strangerListings.includes(PAUSED));

// ---------------------------------------------------------------------------
console.log('\nreuse_listings — writes');
// ---------------------------------------------------------------------------
const spoofedListing = await as('authenticated', stranger, () =>
  denied(
    db.query(
      `insert into public.reuse_listings (seller_id, title, category_slug, deal) values ($1, 'Not mine', 'other', 'sell')`,
      [buyer],
    ),
  ),
);
check('nobody can post a listing under another user id', spoofedListing);

const strangerPause = await as('authenticated', stranger, () =>
  db.query(`update public.reuse_listings set status = 'paused' where id = $1 returning id`, [
    ACTIVE,
  ]),
);
check("a stranger cannot pause somebody else's listing", strangerPause.rows.length === 0);

const strangerDelete = await as('authenticated', stranger, () =>
  db.query(`delete from public.reuse_listings where id = $1 returning id`, [ACTIVE]),
);
check("a stranger cannot delete somebody else's listing", strangerDelete.rows.length === 0);

const sellerPause = await as('authenticated', seller, () =>
  db.query(`update public.reuse_listings set status = 'paused' where id = $1 returning id`, [
    ACTIVE,
  ]),
);
check('the seller can still pause their own listing', sellerPause.rows.length === 1);
await as('authenticated', seller, () =>
  db.query(`update public.reuse_listings set status = 'active' where id = $1`, [ACTIVE]),
);

// ---------------------------------------------------------------------------
console.log('\nreuse_offers');
// ---------------------------------------------------------------------------
const offerSeenBy = async (role, userId) =>
  (await as(role, userId, () => db.query(`select id from public.reuse_offers`))).rows.map(
    (r) => r.id,
  );

check(
  'the buyer sees their own offer',
  (await offerSeenBy('authenticated', buyer)).includes(offerId),
);
check(
  'the seller sees offers on their listing',
  (await offerSeenBy('authenticated', seller)).includes(offerId),
);
check(
  'a stranger sees no offers',
  !(await offerSeenBy('authenticated', stranger)).includes(offerId),
);
/* `anon` has no grant on the offers table at all (179 revokes it), so the honest
 * expectation is a refusal, not an empty result. Both are "sees nothing"; only one is
 * what the database actually does, and the difference matters if a grant is ever
 * reopened by accident. */
check(
  'anonymous cannot read offers at all',
  await as('anon', null, () => denied(db.query(`select id from public.reuse_offers`))),
);

const selfOffer = await as('authenticated', seller, () =>
  denied(
    db.query(
      `insert into public.reuse_offers (listing_id, buyer_id, amount_paise) values ($1, $2, 150000)`,
      [ACTIVE, seller],
    ),
  ),
);
check('a seller cannot offer on their own listing', selfOffer);

/* 229 revoked direct UPDATE on reuse_offers from authenticated: acceptance
   (and the listing close it must cause) happens only inside
   reuse_accept_offer. The old expectations — buyer update matches 0 rows,
   seller update matches 1 — are superseded: both are now privilege refusals,
   and the seller's acceptance goes through the RPC. */
const buyerAccept = await as('authenticated', buyer, () =>
  denied(
    db.query(`update public.reuse_offers set status = 'accepted' where id = $1 returning id`, [
      offerId,
    ]),
  ),
);
check('a buyer cannot accept their own offer', buyerAccept);

const sellerDirect = await as('authenticated', seller, () =>
  denied(
    db.query(`update public.reuse_offers set status = 'accepted' where id = $1 returning id`, [
      offerId,
    ]),
  ),
);
check('direct offer UPDATE is refused even for the seller (229)', sellerDirect);

const sellerAccept = await as('authenticated', seller, () =>
  db.query(`select public.reuse_accept_offer($1) as deal_id`, [offerId]),
);
check(
  'the seller accepts via the RPC, which returns the deal',
  sellerAccept.rows.length === 1 && sellerAccept.rows[0].deal_id != null,
);

// ---------------------------------------------------------------------------
console.log('\nreuse_deals and reuse_rentals');
// ---------------------------------------------------------------------------
const dealSeenBy = async (role, userId) =>
  (await as(role, userId, () => db.query(`select id from public.reuse_deals`))).rows.map(
    (r) => r.id,
  );

check('the buyer sees the deal', (await dealSeenBy('authenticated', buyer)).includes(dealId));
check('the seller sees the deal', (await dealSeenBy('authenticated', seller)).includes(dealId));
check('a stranger sees no deal', !(await dealSeenBy('authenticated', stranger)).includes(dealId));

const wrongSellerDeal = await as('authenticated', buyer, () =>
  denied(
    db.query(
      `insert into public.reuse_deals (listing_id, buyer_id, seller_id, deal_kind, mode, amount_paise)
       values ($1, $2, $3, 'sale', 'safe_meetup', 100000)`,
      [ACTIVE, buyer, stranger],
    ),
  ),
);
check('a deal cannot name a seller who does not own the listing', wrongSellerDeal);

const rentalSeenByStranger = await as('authenticated', stranger, () =>
  db.query(`select id from public.reuse_rentals`),
);
check('a stranger sees no rental', rentalSeenByStranger.rows.length === 0);
const rentalSeenByBuyer = await as('authenticated', buyer, () =>
  db.query(`select id from public.reuse_rentals`),
);
check('the buyer sees their rental', rentalSeenByBuyer.rows.length === 1);

// ---------------------------------------------------------------------------
console.log('\nreuse_saved_listings');
// ---------------------------------------------------------------------------
const savesFor = async (role, userId) =>
  (
    await as(role, userId, () =>
      db.query(`select user_id, listing_id from public.reuse_saved_listings`),
    )
  ).rows;

check('a buyer sees their own save', (await savesFor('authenticated', buyer)).length === 1);
check('a stranger sees no saves', (await savesFor('authenticated', stranger)).length === 0);
check(
  'the seller of the listing cannot see who saved it',
  (await savesFor('authenticated', seller)).length === 0,
);
const spoofedSave = await as('authenticated', stranger, () =>
  denied(
    db.query(`insert into public.reuse_saved_listings (user_id, listing_id) values ($1, $2)`, [
      buyer,
      PAUSED,
    ]),
  ),
);
check('nobody can save on another user behalf', spoofedSave);

// ---------------------------------------------------------------------------
console.log('\nreuse_threads and the two chats');
// ---------------------------------------------------------------------------
const threadsFor = async (role, userId) =>
  (await as(role, userId, () => db.query(`select id from public.reuse_threads`))).rows.map(
    (r) => r.id,
  );

check('the buyer sees the thread', (await threadsFor('authenticated', buyer)).includes(threadId));
check('the seller sees the thread', (await threadsFor('authenticated', seller)).includes(threadId));
check(
  'a stranger sees no thread',
  !(await threadsFor('authenticated', stranger)).includes(threadId),
);

const fakeThread = await as('authenticated', buyer, () =>
  denied(
    db.query(
      `insert into public.reuse_threads (listing_id, buyer_id, seller_id) values ($1, $2, $3)`,
      [PAUSED, buyer, stranger],
    ),
  ),
);
check('a thread cannot name a seller who does not own the listing', fakeThread);

const bodiesFor = async (role, userId) =>
  (await as(role, userId, () => db.query(`select body from public.reuse_chat_messages`))).rows.map(
    (r) => r.body,
  );

check(
  'a thread participant reads the thread message',
  (await bodiesFor('authenticated', buyer)).length === 2,
);
check(
  'a deal participant reads the deal message',
  (await bodiesFor('authenticated', seller)).length === 2,
);
check(
  'a stranger reads no message at all',
  (await bodiesFor('authenticated', stranger)).length === 0,
);

const spoofedMessage = await as('authenticated', stranger, () =>
  denied(
    db.query(
      `insert into public.reuse_chat_messages (thread_id, sender_id, body) values ($1, $2, 'hello')`,
      [threadId, buyer],
    ),
  ),
);
check('nobody can post as another user into a thread', spoofedMessage);

// ---------------------------------------------------------------------------
console.log('\napp_events');
// ---------------------------------------------------------------------------
const ownEvent = await as('authenticated', buyer, () =>
  denied(
    db.query(
      `insert into public.app_events (level, code, message, user_id) values ('warn', 'mine', 'ok', $1)`,
      [buyer],
    ),
  ),
);
check('a customer can file an event against themselves', !ownEvent);

const anonymousEvent = await as('authenticated', buyer, () =>
  denied(
    db.query(
      `insert into public.app_events (level, code, message, user_id) values ('warn', 'anon', 'ok', null)`,
    ),
  ),
);
check('an event with no user id is allowed', !anonymousEvent);

const forgedEvent = await as('authenticated', stranger, () =>
  denied(
    db.query(
      `insert into public.app_events (level, code, message, user_id) values ('error', 'forged', 'x', $1)`,
      [buyer],
    ),
  ),
);
check('a customer cannot file an event against another customer', forgedEvent);

const readEvents = async (userId) =>
  (await as('authenticated', userId, () => db.query(`select id from public.app_events`))).rows
    .length;
check('a plain customer reads no event feed', (await readEvents(buyer)) === 0);

/* The other half of the pair: `(select is_admin())` must still answer yes for an admin.
 * A hoisted call that reported false would leave the crash feed empty and silent. */
await db.query(`insert into public.user_roles (user_id, role) values ($1, 'admin')`, [stranger]);
check('an admin reads the feed', (await readEvents(stranger)) > 0);

await db.close();

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exit(1);
}

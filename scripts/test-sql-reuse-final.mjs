#!/usr/bin/env node
/**
 * ReUse final pieces, on a real Postgres (PGlite): dated rentals, two-sided
 * reviews after a finished handover, and the public seller profile (migration 253).
 *
 * Proves:
 *
 *   - a rent offer carries `starts_on` + `days`; days 1..60 and both-or-neither
 *   - accepting it prices the deal on the server (day rate × days) no matter what
 *     amount the client offered, copies the listing's deposit, writes the
 *     `reuse_rentals` row with an inclusive `ends_on`, and closes the listing
 *   - a sale accepts exactly as before and writes no rental row
 *   - only a party of a `released` deal can review; a stranger, a held deal, a
 *     bad rating, a bad tag and a fourth tag are refused; one review per side
 *   - the seller can review the buyer too, with the buyer as the subject
 *   - clients cannot insert reviews directly (RPC only), anon can read them
 *   - `reuse_seller_profile` is public, counts only released deals, averages the
 *     ratings it was given, returns recent reviews, and answers `found:false`
 *     for an unknown id
 *
 * Usage: node scripts/test-sql-reuse-final.mjs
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
  await db.query(`insert into auth.users (email) values ('rf-seller@zaff.local') returning id`)
).rows[0].id;
const buyer = (
  await db.query(`insert into auth.users (email) values ('rf-buyer@zaff.local') returning id`)
).rows[0].id;
const stranger = (
  await db.query(`insert into auth.users (email) values ('rf-stranger@zaff.local') returning id`)
).rows[0].id;

for (const [id, name, lang] of [
  [seller, 'Sita Seller', 'hi'],
  [buyer, 'Ravi Buyer', 'hi-Latn'],
]) {
  await db.query(
    `insert into public.profiles (id, full_name, preferred_language) values ($1, $2, $3)
     on conflict (id) do update set full_name = excluded.full_name`,
    [id, name, lang],
  );
}

const rentListing = (
  await db.query(
    `insert into public.reuse_listings
       (seller_id, title, category_slug, deal, status, rent_per_day_paise, deposit_paise)
     values ($1, 'Drill machine', 'tools', 'rent', 'active', 5000, 50000) returning id`,
    [seller],
  )
).rows[0].id;

const saleListing = (
  await db.query(
    `insert into public.reuse_listings (seller_id, title, category_slug, deal, status, price_paise)
     values ($1, 'Old cooler', 'appliances', 'sell', 'active', 200000) returning id`,
    [seller],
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

const refused = async (promise) => {
  try {
    await promise;
    return null;
  } catch (error) {
    return String(error.message);
  }
};

// ---------------------------------------------------------------------------
console.log('\nrental dates on an offer');
// ---------------------------------------------------------------------------

const shapeErrors = await refused(
  db.query(
    `insert into public.reuse_offers (listing_id, buyer_id, amount_paise, days)
     values ($1, $2, 5000, 3)`,
    [saleListing, buyer],
  ),
);
check(
  'days without starts_on is refused by the shape check',
  Boolean(shapeErrors) && /reuse_offer_rental_shape/.test(shapeErrors),
  String(shapeErrors),
);

const zeroDayErrors = await refused(
  db.query(
    `insert into public.reuse_offers (listing_id, buyer_id, amount_paise, starts_on, days)
     values ($1, $2, 5000, '2026-12-28', 0)`,
    [saleListing, buyer],
  ),
);
check(
  'zero days is refused',
  Boolean(zeroDayErrors) && /reuse_offer_rental_shape/.test(zeroDayErrors),
  String(zeroDayErrors),
);

const sixtyOne = await refused(
  db.query(
    `insert into public.reuse_offers (listing_id, buyer_id, amount_paise, starts_on, days)
     values ($1, $2, 5000, '2026-12-28', 61)`,
    [saleListing, buyer],
  ),
);
check(
  'more than 60 days is refused',
  Boolean(sixtyOne) && /reuse_offer_rental_shape/.test(sixtyOne),
  String(sixtyOne),
);

/* The buyer sends only the day rate, not the total — the server must price it. */
const rentOffer = await as(
  'authenticated',
  buyer,
  async () =>
    (
      await db.query(
        `insert into public.reuse_offers (listing_id, buyer_id, amount_paise, kind, starts_on, days)
       values ($1, $2, 5000, 'reserve', '2026-12-28', 3) returning id`,
        [rentListing, buyer],
      )
    ).rows[0].id,
);
check('a signed-in buyer can send a dated rent offer', Boolean(rentOffer));

const anonAccept = await refused(
  as('anon', null, () => db.query(`select public.reuse_accept_offer($1)`, [rentOffer])),
);
check('anonymous cannot accept an offer', Boolean(anonAccept), String(anonAccept));

const strangerAccept = await refused(
  as('authenticated', stranger, () =>
    db.query(`select public.reuse_accept_offer($1)`, [rentOffer]),
  ),
);
check(
  'a stranger cannot accept an offer',
  Boolean(strangerAccept) && /only the seller can accept/.test(strangerAccept),
  String(strangerAccept),
);

const rentDeal = await as(
  'authenticated',
  seller,
  async () =>
    (await db.query(`select public.reuse_accept_offer($1, 'safe_meetup') as d`, [rentOffer]))
      .rows[0].d,
);
const rentDealRow = (
  await db.query(
    `select deal_kind, status, amount_paise, deposit_paise from public.reuse_deals where id = $1`,
    [rentDeal],
  )
).rows[0];
check(
  'accepting prices the rental on the server: ₹50 × 3 days = ₹150',
  rentDealRow.deal_kind === 'rent' && rentDealRow.amount_paise === 15000,
  JSON.stringify(rentDealRow),
);
check(
  'the listing deposit is copied to the deal',
  rentDealRow.deposit_paise === 50000,
  JSON.stringify(rentDealRow),
);

const rental = (
  await db.query(
    `select starts_on::text, ends_on::text, days from public.reuse_rentals where deal_id = $1`,
    [rentDeal],
  )
).rows[0];
check(
  'the deal has a rental row with inclusive dates and generated day count',
  rental &&
    rental.starts_on === '2026-12-28' &&
    rental.ends_on === '2026-12-30' &&
    rental.days === 3,
  JSON.stringify(rental),
);

const offerAfter = (
  await db.query(`select status, amount_paise from public.reuse_offers where id = $1`, [rentOffer])
).rows[0];
check(
  'the offer is accepted at the server-computed amount',
  offerAfter.status === 'accepted' && offerAfter.amount_paise === 15000,
  JSON.stringify(offerAfter),
);

const listingAfter = (
  await db.query(`select status from public.reuse_listings where id = $1`, [rentListing])
).rows[0];
check('accepting closes the listing', listingAfter.status === 'closed', listingAfter.status);

// ---------------------------------------------------------------------------
console.log('\na sale still accepts the old way');
// ---------------------------------------------------------------------------

const saleOffer = (
  await db.query(
    `insert into public.reuse_offers (listing_id, buyer_id, amount_paise)
     values ($1, $2, 180000) returning id`,
    [saleListing, buyer],
  )
).rows[0].id;
const saleDeal = await as(
  'authenticated',
  seller,
  async () => (await db.query(`select public.reuse_accept_offer($1) as d`, [saleOffer])).rows[0].d,
);
const saleDealRow = (
  await db.query(
    `select deal_kind, amount_paise, deposit_paise from public.reuse_deals where id = $1`,
    [saleDeal],
  )
).rows[0];
check(
  'a sale deal keeps the offered amount and zero deposit',
  saleDealRow.deal_kind === 'sale' &&
    saleDealRow.amount_paise === 180000 &&
    saleDealRow.deposit_paise === 0,
  JSON.stringify(saleDealRow),
);
const saleRentalCount = (
  await db.query(`select count(*)::int as n from public.reuse_rentals where deal_id = $1`, [
    saleDeal,
  ])
).rows[0].n;
check('a sale writes no rental row', saleRentalCount === 0, String(saleRentalCount));

// ---------------------------------------------------------------------------
console.log('\na held deal cannot be reviewed yet');
// ---------------------------------------------------------------------------

const heldOffer = (
  await db.query(
    `insert into public.reuse_offers (listing_id, buyer_id, amount_paise)
     values ($1, $2, 190000) returning id`,
    [saleListing, buyer],
  )
).rows[0].id;
const heldDeal = (
  await db.query(
    `insert into public.reuse_deals (listing_id, offer_id, buyer_id, seller_id, deal_kind, mode, amount_paise)
     values ($1, $2, $3, $4, 'sale', 'safe_meetup', 190000) returning id`,
    [saleListing, heldOffer, buyer, seller],
  )
).rows[0].id;

const review = (role, userId, dealId, rating, tags = [], body = null) =>
  as(role, userId, async () => {
    try {
      return (
        await db.query(`select public.reuse_submit_review($1, $2, $3::text[], $4) as r`, [
          dealId,
          rating,
          tags,
          body,
        ])
      ).rows[0].r;
    } catch (error) {
      return { ok: false, denied: String(error.message) };
    }
  });

const heldReview = await review('authenticated', buyer, heldDeal, 5);
check(
  'a held (not released) deal is refused',
  heldReview.ok === false && heldReview.reason === 'not_settled',
  JSON.stringify(heldReview),
);

// ---------------------------------------------------------------------------
console.log('\nreleasing the rent deal (handover) before reviewing');
// ---------------------------------------------------------------------------

const pin = (
  await as(
    'authenticated',
    buyer,
    async () =>
      (await db.query(`select public.reuse_handshake_issue($1) as r`, [rentDeal])).rows[0].r,
  )
).pin;
await as('authenticated', buyer, () =>
  db.query(`select public.reuse_verify_handshake($1, $2)`, [rentDeal, pin]),
);
const released = await as(
  'authenticated',
  seller,
  async () =>
    (await db.query(`select public.reuse_verify_handshake($1, $2) as r`, [rentDeal, pin])).rows[0]
      .r,
);
check(
  'both sides entering the PIN releases the rental deal',
  released.ok === true && released.released === true,
  JSON.stringify(released),
);

// ---------------------------------------------------------------------------
console.log('\nreviews — who, what, how often');
// ---------------------------------------------------------------------------

const anonReview = await review('anon', null, rentDeal, 5);
check(
  'anonymous cannot execute the review RPC',
  Boolean(anonReview.denied) || anonReview.reason === 'not_signed_in',
  JSON.stringify(anonReview),
);

const strangerReview = await review('authenticated', stranger, rentDeal, 5);
check(
  'a stranger is refused',
  strangerReview.ok === false && strangerReview.reason === 'not_yours',
  JSON.stringify(strangerReview),
);

const badRating = await review('authenticated', buyer, rentDeal, 6);
check(
  'a rating outside 1..5 is refused',
  badRating.ok === false && badRating.reason === 'invalid_rating',
  JSON.stringify(badRating),
);

const badTag = await review('authenticated', buyer, rentDeal, 5, ['rude']);
check(
  'an unknown tag is refused',
  badTag.ok === false && badTag.reason === 'invalid_tags',
  JSON.stringify(badTag),
);

const tooManyTags = await review('authenticated', buyer, rentDeal, 5, [
  'on_time',
  'as_described',
  'polite',
  'careful',
]);
check(
  'a fourth tag is refused',
  tooManyTags.ok === false && tooManyTags.reason === 'invalid_tags',
  JSON.stringify(tooManyTags),
);

const longBody = await review('authenticated', buyer, rentDeal, 5, [], 'x'.repeat(301));
check(
  'a body over 300 characters is refused',
  longBody.ok === false && longBody.reason === 'invalid_body',
  JSON.stringify(longBody),
);

const buyerReview = await review(
  'authenticated',
  buyer,
  rentDeal,
  5,
  ['on_time', 'as_described'],
  '  Drill was sharp and on time.  ',
);
check('the buyer reviews the seller', buyerReview.ok === true, JSON.stringify(buyerReview));

const duplicate = await review('authenticated', buyer, rentDeal, 4);
check(
  'a second review from the same side is refused',
  duplicate.ok === false && duplicate.reason === 'exists',
  JSON.stringify(duplicate),
);

const sellerReview = await review('authenticated', seller, rentDeal, 4, ['polite'], 'Neat return.');
check('the seller reviews the buyer too', sellerReview.ok === true, JSON.stringify(sellerReview));

const rows = (
  await db.query(
    `select reviewer_id, subject_id, rating, tags, body from public.reuse_reviews where deal_id = $1 order by rating desc`,
    [rentDeal],
  )
).rows;
check('two reviews exist for the deal', rows.length === 2, String(rows.length));
const buyerSide = rows.find((r) => r.reviewer_id === buyer);
check(
  'the buyer review is about the seller, trimmed, with the chosen tags',
  buyerSide &&
    buyerSide.subject_id === seller &&
    buyerSide.rating === 5 &&
    buyerSide.body === 'Drill was sharp and on time.' &&
    buyerSide.tags.length === 2,
  JSON.stringify(buyerSide),
);
const sellerSide = rows.find((r) => r.reviewer_id === seller);
check(
  'the seller review is about the buyer',
  sellerSide && sellerSide.subject_id === buyer && sellerSide.rating === 4,
  JSON.stringify(sellerSide),
);

const directInsert = await refused(
  as('authenticated', buyer, () =>
    db.query(
      `insert into public.reuse_reviews (deal_id, reviewer_id, subject_id, rating)
       values ($1, $2, $3, 5)`,
      [rentDeal, buyer, seller],
    ),
  ),
);
check('a client cannot insert a review directly', Boolean(directInsert), String(directInsert));

const anonRead = await as('anon', null, async () => ({
  count: (await db.query(`select id from public.reuse_reviews`)).rows.length,
  profile: (await db.query(`select public.reuse_seller_profile($1) as r`, [seller])).rows[0].r,
}));
check(
  'anonymous can read reviews (public reputation)',
  anonRead.count === 2,
  String(anonRead.count),
);

// ---------------------------------------------------------------------------
console.log('\nthe public seller profile');
// ---------------------------------------------------------------------------

const sellerProfile = anonRead.profile;
check(
  'anon gets the seller profile with name and member-since',
  sellerProfile.found === true &&
    sellerProfile.name === 'Sita Seller' &&
    typeof sellerProfile.member_since === 'string',
  JSON.stringify(sellerProfile),
);
check(
  'only released deals count as deals done',
  sellerProfile.deals_done === 1,
  JSON.stringify(sellerProfile),
);
check(
  'the rating is the average this seller was given',
  Number(sellerProfile.rating_avg) === 5 && sellerProfile.review_count === 1,
  JSON.stringify(sellerProfile),
);
check(
  'recent reviews carry rating, body and reviewer name',
  Array.isArray(sellerProfile.recent) &&
    sellerProfile.recent.length === 1 &&
    sellerProfile.recent[0].rating === 5 &&
    sellerProfile.recent[0].reviewer_name === 'Ravi Buyer' &&
    sellerProfile.recent[0].body === 'Drill was sharp and on time.',
  JSON.stringify(sellerProfile.recent),
);

const buyerProfile = (await db.query(`select public.reuse_seller_profile($1) as r`, [buyer]))
  .rows[0].r;
check(
  'the buyer is rated too: 4 stars from the seller',
  buyerProfile.found === true &&
    Number(buyerProfile.rating_avg) === 4 &&
    buyerProfile.review_count === 1 &&
    buyerProfile.recent[0].reviewer_name === 'Sita Seller',
  JSON.stringify(buyerProfile),
);

const unknownProfile = (
  await db.query(`select public.reuse_seller_profile($1) as r`, [
    '00000000-0000-0000-0000-000000000000',
  ])
).rows[0].r;
check(
  'an unknown seller answers found:false',
  unknownProfile.found === false,
  JSON.stringify(unknownProfile),
);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}

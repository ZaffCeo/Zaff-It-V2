/**
 * ReUse final pieces: rental dates, post-deal reviews, and the seller profile.
 *
 * Pins the pure rules (`core/reuse/final/reuseFinal.ts`) that mirror migration 253, the
 * shape of that migration, and the wiring in the screens that use them:
 *
 *   - rental total = day rate × days, ends_on is inclusive, 1..60 days;
 *   - a review is 1..5 stars, up to 3 of 4 fixed tags, 300 chars, once per side,
 *     only after `released`;
 *   - the seller profile parses defensively and rounds to whole stars;
 *   - `ReuseItemSheet` sends `starts_on` + `days` on a rent reservation and opens
 *     the seller sheet; the chat thread shows the review strip on a settled deal;
 *   - every new string exists in all four locales and no new file uses a hex
 *     colour outside the tokens.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  RENT_DAY_OPTIONS,
  RENT_DAY_MAX,
  RENT_DAY_MIN,
  REVIEW_TAGS,
  REVIEW_TAG_MAX,
  addDaysIso,
  canReview,
  filledStars,
  parseSellerProfile,
  prettyDate,
  rentalEndsOn,
  rentalProblem,
  rentalTotalPaise,
  reviewProblem,
  reviewTagLabel,
  startDateIso,
  toggleReviewTag,
  validReviewInput,
} from '../src/core/reuse/final/reuseFinal.ts';
import { dealStrip } from '../src/core/reuse/deal.ts';

const REPO = join(import.meta.dirname, '..', '..', '..');
const SRC = join(import.meta.dirname, '..', 'src');
const read = (p: string) => readFileSync(join(SRC, p), 'utf8');
const MIGRATION = readFileSync(
  join(REPO, 'infrastructure', 'database', '253_reuse_final.sql'),
  'utf8',
);

test('a rental total is the day rate times the days; bad input is zero', () => {
  assert.equal(rentalTotalPaise(5000, 3), 15000);
  assert.equal(rentalTotalPaise(5000, 1), 5000);
  assert.equal(rentalTotalPaise(5000, RENT_DAY_MAX), 5000 * 60);
  assert.equal(rentalTotalPaise(5000, 0), 0);
  assert.equal(rentalTotalPaise(5000, RENT_DAY_MAX + 1), 0);
  assert.equal(rentalTotalPaise(0, 3), 0);
  assert.equal(rentalTotalPaise(5000, 1.5), 0);
  for (const days of RENT_DAY_OPTIONS) {
    assert.ok(days >= RENT_DAY_MIN && days <= RENT_DAY_MAX);
  }
});

test('dates: local start, UTC-safe add, inclusive end', () => {
  assert.equal(startDateIso(0, new Date(2026, 11, 26, 23, 30)), '2026-12-26');
  assert.equal(startDateIso(1, new Date(2026, 11, 31, 8, 0)), '2027-01-01');
  assert.equal(addDaysIso('2026-12-28', 2), '2026-12-30');
  assert.equal(addDaysIso('2024-02-28', 1), '2024-02-29');
  assert.equal(addDaysIso('not-a-date', 1), null);
  assert.equal(rentalEndsOn('2026-12-28', 3), '2026-12-30');
  assert.equal(rentalEndsOn('2026-12-28', 1), '2026-12-28');
  assert.equal(rentalEndsOn('2026-12-28', 0), null);
});

test('a reservation is only sendable for a rent listing with valid dates', () => {
  const rent = { deal: 'rent', rent_per_day_paise: 5000 };
  assert.equal(rentalProblem(rent, 3, '2026-12-28'), null);
  assert.equal(rentalProblem({ deal: 'sell', rent_per_day_paise: null }, 3, '2026-12-28'), 'rate');
  assert.equal(rentalProblem({ deal: 'rent', rent_per_day_paise: null }, 3, '2026-12-28'), 'rate');
  assert.equal(rentalProblem(rent, 0, '2026-12-28'), 'days');
  assert.equal(rentalProblem(rent, 61, '2026-12-28'), 'days');
  assert.equal(rentalProblem(rent, 3, null), 'date');
  assert.equal(rentalProblem(rent, 3, '28-12-2026'), 'date');
});

test('prettyDate formats a date and never throws on junk', () => {
  assert.equal(typeof prettyDate('2026-12-28', 'en'), 'string');
  assert.ok(prettyDate('2026-12-28', 'hi').length > 0);
  assert.equal(prettyDate('garbage', 'en'), 'garbage');
  assert.equal(prettyDate(null, 'en'), '');
});

test('review tags toggle, cap at three, and unknown tags are refused', () => {
  assert.deepEqual(toggleReviewTag([], 'on_time'), ['on_time']);
  assert.deepEqual(toggleReviewTag(['on_time'], 'on_time'), []);
  let tags: string[] = [];
  for (const tag of REVIEW_TAGS) tags = toggleReviewTag(tags as never, tag);
  assert.equal(tags.length, REVIEW_TAG_MAX);
  assert.deepEqual(tags, ['on_time', 'as_described', 'polite']);
  // a toggled-off tag frees a slot again
  const freed = toggleReviewTag(['on_time', 'as_described', 'polite'], 'polite');
  assert.deepEqual(toggleReviewTag(freed, 'careful'), ['on_time', 'as_described', 'careful']);
});

test('a review is valid only inside the database limits', () => {
  assert.equal(validReviewInput(5, ['on_time'], ''), true);
  assert.equal(validReviewInput(1, [], 'ok'), true);
  assert.equal(validReviewInput(0, [], ''), false);
  assert.equal(validReviewInput(6, [], ''), false);
  assert.equal(validReviewInput(4.5, [], ''), false);
  assert.equal(validReviewInput(4, ['on_time', 'as_described', 'polite', 'careful'], ''), false);
  assert.equal(validReviewInput(4, ['rude'], ''), false);
  assert.equal(validReviewInput(4, [], 'x'.repeat(301)), false);
  assert.equal(validReviewInput(4, [], 'x'.repeat(300)), true);
});

test('review timing and refusal mapping', () => {
  assert.equal(canReview('released', false), true);
  assert.equal(canReview('released', true), false);
  assert.equal(canReview('held', false), false);
  assert.equal(canReview('cancelled', false), false);
  assert.equal(reviewProblem('exists'), 'exists');
  assert.equal(reviewProblem('not_settled'), 'not_settled');
  assert.equal(reviewProblem('not_yours'), 'not_yours');
  assert.equal(reviewProblem('invalid_rating'), 'invalid');
  assert.equal(reviewProblem('invalid_tags'), 'invalid');
  assert.equal(reviewProblem('invalid_body'), 'invalid');
  assert.equal(reviewProblem('something_else'), 'generic');
  assert.equal(reviewProblem(undefined), 'generic');
});

test('the seller profile parses defensively and rounds stars', () => {
  assert.deepEqual(parseSellerProfile(null), { found: false });
  assert.deepEqual(parseSellerProfile({ found: false }), { found: false });
  assert.deepEqual(parseSellerProfile('nope'), { found: false });
  const parsed = parseSellerProfile({
    found: true,
    seller_id: 's1',
    name: 'Sita',
    member_since: '2026-01-02T00:00:00Z',
    deals_done: 3,
    rating_avg: 4.4,
    review_count: 5,
    recent: [
      {
        rating: 5,
        tags: ['on_time'],
        body: 'Good',
        created_at: '2026-12-01T00:00:00Z',
        reviewer_name: 'Ravi',
      },
    ],
  });
  assert.equal(parsed.found, true);
  assert.equal(parsed.name, 'Sita');
  assert.equal(parsed.deals_done, 3);
  assert.equal(parsed.recent?.length, 1);
  assert.equal(filledStars(4.4), 4);
  assert.equal(filledStars(4.5), 5);
  assert.equal(filledStars(null), 0);
  assert.equal(filledStars(9), 5);
  const labels = { on_time: 'T', as_described: 'A', polite: 'P', careful: 'C' } as const;
  assert.equal(reviewTagLabel('polite', labels), 'P');
  assert.equal(reviewTagLabel('mystery', labels), 'mystery');
});

test('the deal strip carries rental dates and deposit for a rent deal', () => {
  const strip = dealStrip({
    role: 'buyer',
    offer: null,
    deal: {
      id: 'd1',
      amount_paise: 15000,
      status: 'held',
      deal_kind: 'rent',
      deposit_paise: 50000,
      starts_on: '2026-12-28',
      days: 3,
    },
  });
  assert.equal(strip.kind, 'deal');
  if (strip.kind === 'deal') {
    assert.equal(strip.dealKind, 'rent');
    assert.equal(strip.depositPaise, 50000);
    assert.equal(strip.startsOn, '2026-12-28');
    assert.equal(strip.rentalDays, 3);
  }
  const sale = dealStrip({
    role: 'seller',
    offer: null,
    deal: { id: 'd2', amount_paise: 200000, status: 'released' },
  });
  assert.equal(sale.kind === 'deal' && sale.dealKind, 'sale');
  assert.equal(sale.kind === 'deal' && sale.startsOn, null);
});

test('migration 253 keeps the database as the authority', () => {
  assert.match(MIGRATION, /create table if not exists public\.reuse_reviews/);
  assert.match(MIGRATION, /constraint reuse_review_rating check \(rating between 1 and 5\)/);
  assert.match(MIGRATION, /constraint reuse_review_once unique \(deal_id, reviewer_id\)/);
  assert.match(MIGRATION, /tags <@ array\['on_time', 'as_described', 'polite', 'careful'\]/);
  assert.match(MIGRATION, /cardinality\(tags\) <= 3/);
  assert.match(MIGRATION, /add column if not exists starts_on date/);
  assert.match(MIGRATION, /add column if not exists days integer/);
  assert.match(MIGRATION, /days between 1 and 60/);
  assert.match(MIGRATION, /v_amount := v_listing\.rent_per_day_paise \* v_offer\.days/);
  assert.match(MIGRATION, /insert into public\.reuse_rentals \(deal_id, starts_on, ends_on\)/);

  const submit = MIGRATION.slice(
    MIGRATION.indexOf('create or replace function public.reuse_submit_review'),
    MIGRATION.indexOf('-- ── 4. the seller profile'),
  );
  assert.match(submit, /security definer/);
  assert.match(submit, /if d\.status <> 'released' then/);
  assert.match(submit, /'reason', 'not_yours'/);
  assert.match(submit, /'reason', 'invalid_tags'/);
  assert.match(
    submit,
    /revoke all on function public\.reuse_submit_review\(uuid, integer, text\[\], text\)\s+from public, anon, authenticated/,
  );
  assert.match(
    submit,
    /grant execute on function public\.reuse_submit_review\([^)]*\)\s+to authenticated, service_role/,
  );

  const profile = MIGRATION.slice(
    MIGRATION.indexOf('create or replace function public.reuse_seller_profile'),
  );
  assert.match(profile, /security definer/);
  assert.match(profile, /where seller_id = p_seller_id and status = 'released'/);
  assert.match(
    profile,
    /grant execute on function public\.reuse_seller_profile\(uuid\) to anon, authenticated, service_role/,
  );

  // reviews are read-only to clients: no insert/update/delete grant
  assert.match(MIGRATION, /grant select on public\.reuse_reviews to anon, authenticated;/);
  assert.doesNotMatch(MIGRATION, /grant [^;]*insert[^;]* on public\.reuse_reviews/);
});

test('the screens wire the rental picker, seller sheet and review strip', () => {
  const sheet = read('screens/customer/reuse/ReuseItemSheet.tsx');
  assert.match(sheet, /starts_on: rentStart, days: rentDays/);
  assert.match(sheet, /rentalTotalPaise\(/);
  assert.match(sheet, /import \{ ReuseSellerSheet \}/);
  assert.match(sheet, /<ReuseSellerSheet/);
  assert.match(sheet, /isRent \? \[\] : offerPresets\(listing\)/);

  const seller = read('screens/customer/reuse/ReuseSellerSheet.tsx');
  assert.match(seller, /supabase\.rpc\('reuse_seller_profile'/);
  assert.match(seller, /parseSellerProfile/);

  const review = read('screens/customer/reuse/ReuseReviewStrip.tsx');
  assert.match(review, /supabase\.rpc\('reuse_submit_review'/);
  assert.match(review, /p_deal_id: dealId/);

  const chat = read('screens/customer/reuse/ReuseChatThreadScreen.tsx');
  assert.match(chat, /from\('reuse_rentals'\)/);
  assert.match(chat, /strip\.settled \? <ReuseReviewStrip dealId=\{strip\.dealId\} \/> : null/);

  const strip = read('screens/customer/reuse/ReuseHandoverStrip.tsx');
  assert.match(strip, /dealKind === 'rent' && startsOn && rentalDays/);

  for (const file of [
    'screens/customer/reuse/ReuseSellerSheet.tsx',
    'screens/customer/reuse/ReuseReviewStrip.tsx',
    'core/reuse/final/reuseFinal.ts',
  ]) {
    const src = read(file);
    assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b/, `${file} uses a hex colour`);
  }
});

test('every new string exists in all four locales and the dictionary', () => {
  const keys = [
    'reuseSellerView',
    'reuseSellerSheetTitle',
    'reuseSellerSince',
    'reuseSellerDealsDone',
    'reuseSellerReviewsTitle',
    'reuseSellerNoReviews',
    'reuseSellerRating',
    'reuseSellerNoListings',
    'reuseSellerLoadFailed',
    'reuseReviewTitle',
    'reuseReviewTagOnTime',
    'reuseReviewTagAsDescribed',
    'reuseReviewTagPolite',
    'reuseReviewTagCareful',
    'reuseReviewBodyPlaceholder',
    'reuseReviewSubmit',
    'reuseReviewSent',
    'reuseReviewFailed',
    'reuseReviewAlready',
    'reuseReviewStarA11y',
    'reuseRentPickStart',
    'reuseRentStartToday',
    'reuseRentStartTomorrow',
    'reuseRentDaysLabel',
    'reuseRentOneDay',
    'reuseRentDays',
    'reuseRentTotalLabel',
    'reuseRentDealLine',
  ];
  const types = read('i18n/types.ts');
  const locales = ['en', 'hi', 'hi-Latn', 'mwr'] as const;
  const sources = Object.fromEntries(
    locales.map((l) => [l, read(`i18n/locales/${l}.ts`)]),
  ) as Record<(typeof locales)[number], string>;
  const placeholders = (line: string) => [...line.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

  for (const key of keys) {
    assert.match(types, new RegExp(`\\b${key}: string;`), `types.ts missing ${key}`);
    const values: Record<string, string> = {};
    for (const locale of locales) {
      const m = new RegExp(`^\\s*${key}: '([^']*)',?$`, 'm').exec(sources[locale]);
      assert.ok(m, `${locale} missing ${key}`);
      values[locale] = m[1];
      const en = new RegExp(`^\\s*${key}: '([^']*)',?$`, 'm').exec(sources.en)?.[1] ?? '';
      assert.deepEqual(
        placeholders(m[1]),
        placeholders(en),
        `${locale}.${key} placeholders differ from en`,
      );
    }
    assert.notEqual(values['hi-Latn'], values.en, `hi-Latn.${key} must differ from English`);
  }
});

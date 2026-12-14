/**
 * Shield reviews — the queue behind "our team will review this".
 *
 * `file_appeal()` (086) answers the customer with *"Thanks — our team will review this
 * and get back to you."* and nothing in the app read `shield_reviews`, so there was no
 * team: the sentence was the end of the conversation, and `resolve_review()` — the only
 * function that both closes the ticket and applies the consequence — had no caller.
 *
 * The two failure modes these tests pin:
 *
 *   1. offering a cash action (`shortfall_waived`) on a COD-pause appeal. The RPC
 *      validates the action enum, not whether it fits the review, so it would accept
 *      it and quietly touch the wrong table.
 *   2. hiding a review the screen cannot settle. An invisible ticket is how a queue
 *      looks calm while it grows, so those rows are listed with no buttons and a
 *      sentence saying where they go.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  daysOpen,
  isRestrictionReview,
  parseShieldReviews,
  reviewChoices,
  reviewSummary,
  type ShieldReview,
} from '../src/features/admin/shieldReviews.ts';

const here = dirname(fileURLToPath(import.meta.url));
const read = (p: string) => readFileSync(join(here, '..', '..', '..', p), 'utf8');
const code = (src: string): string =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/--[^\n]*/g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const REVIEWS_SQL = code(read('infrastructure/database/086_shield_reviews_appeals.sql'));
const NOW = Date.parse('2026-11-26T18:00:00Z');

const APPEAL = {
  id: 'v1111111-1111-4111-8111-111111111111',
  subject_type: 'customer',
  subject_id: 'c1111111-1111-4111-8111-111111111111',
  order_id: null,
  review_type: 'appeal',
  status: 'open',
  priority: 2,
  summary: '  I paid online twice last week, please check my account  ',
  created_at: '2026-11-24T18:00:00Z',
};

const CASH = {
  ...APPEAL,
  id: 'v2222222-2222-4222-8222-222222222222',
  review_type: 'cash_discrepancy',
  priority: 1,
};
const RTO = {
  ...APPEAL,
  id: 'v3333333-3333-4333-8333-333333333333',
  review_type: 'rto_attribution',
  priority: 3,
};

test('rows parse, with the customer’s own words trimmed', () => {
  const [review] = parseShieldReviews([APPEAL], {}, NOW);
  assert.equal(review!.id, APPEAL.id);
  assert.equal(review!.summary, 'I paid online twice last week, please check my account');
  assert.equal(review!.priority, 2);
  assert.equal(review!.name, null, 'no profile read means no name, not a guessed one');
});

test('rows with no id or no subject are dropped', () => {
  assert.deepEqual(parseShieldReviews([{ ...APPEAL, id: null }]), []);
  assert.deepEqual(parseShieldReviews([{ ...APPEAL, subject_id: undefined }]), []);
  assert.deepEqual(parseShieldReviews(null), []);
});

test('priority first, oldest first within a priority', () => {
  const older = {
    ...APPEAL,
    id: 'v4444444-4444-4444-8444-444444444444',
    created_at: '2026-11-20T18:00:00Z',
  };
  const list = parseShieldReviews([RTO, APPEAL, older, CASH], {}, NOW);
  assert.deepEqual(
    list.map((r) => r.id),
    [CASH.id, older.id, APPEAL.id, RTO.id],
    'p1 cash, then the two p2 appeals oldest-first, then p3',
  );
});

test('a missing priority sorts last, not first', () => {
  const list = parseShieldReviews([{ ...APPEAL, priority: 'nonsense' }, CASH], {}, NOW);
  assert.equal(list[0]!.id, CASH.id);
});

test('only the three restriction actions are ever offered', () => {
  const [appeal] = parseShieldReviews([APPEAL], {}, NOW);
  assert.deepEqual(
    reviewChoices(appeal!).map((c) => c.action),
    ['restriction_lifted', 'restriction_upheld', 'no_action'],
  );
  /* Read from the migration: the client may not invent an action the RPC refuses. */
  const m = REVIEWS_SQL.match(/p_action not in \(([\s\S]*?)\)/);
  assert.ok(m, 'resolve_review no longer validates its action');
  const allowed = new Set([...m![1]!.matchAll(/'([a-z_]+)'/g)].map((x) => x[1]!));
  for (const choice of reviewChoices(appeal!)) assert.ok(allowed.has(choice.action), choice.action);
});

test('a cash or RTO review is listed but not actionable here', () => {
  for (const row of [CASH, RTO]) {
    const [review] = parseShieldReviews([row], {}, NOW);
    assert.equal(isRestrictionReview(review!), false);
    assert.deepEqual(reviewChoices(review!), []);
  }
  const all = parseShieldReviews([APPEAL, CASH, RTO], {}, NOW);
  assert.deepEqual(reviewSummary(all), { count: 3, actionable: 1 });
});

test('the summary counts what it shows', () => {
  assert.deepEqual(reviewSummary([]), { count: 0, actionable: 0 });
});

test('days open are whole, non-negative, 0 for garbage', () => {
  assert.equal(daysOpen('2026-11-24T18:00:00Z', NOW), 2);
  assert.equal(daysOpen('2026-11-27T00:00:00Z', NOW), 0);
  assert.equal(daysOpen('nonsense', NOW), 0);
});

/* ------------------------------- wiring -------------------------------- */

test('the hook reads open customer reviews and calls resolve_review', () => {
  const hook = code(read('apps/mobile/src/features/admin/hooks/useShieldReviews.ts'));
  assert.match(hook, /from\('shield_reviews'\)/);
  assert.match(hook, /\.eq\('subject_type', 'customer'\)/);
  assert.match(hook, /\.in\('status', \['open', 'in_review'\]\)/);
  assert.match(hook, /rpc\('resolve_review'/);
  /* The guard is against the row's own choices, so a wrong pairing never reaches the
   * server that would accept it. */
  assert.match(hook, /reviewChoices\(review\)\.some\(\(c\) => c\.action === action\)/);
});

test('the vault renders the appeals with dictionary copy', () => {
  const screen = code(read('apps/mobile/src/screens/admin/AdminVaultScreen.tsx'));
  const panel = code(read('apps/mobile/src/features/admin/components/CodShieldPanels.tsx'));
  assert.match(screen, /const reviews = useShieldReviews\(\)/);
  assert.match(panel, /reviews\.resolve\(review, choice\.action\)/);
  assert.match(panel, /t\.vaultReviewOther/);
  for (const key of [
    'vaultReviewsTitle',
    'vaultReviewsBody',
    'vaultReviewLoadFailed',
    'vaultReviewA11y',
    'vaultReviewWaited',
  ]) {
    assert.match(panel, new RegExp(`t\\.${key}`), key);
  }
  /* The three decision labels are a typed map, not three literals, so the lookup is
   * what has to be checked. */
  assert.match(panel, /lift: 'vaultReviewLift'/);
  assert.match(panel, /uphold: 'vaultReviewUphold'/);
  assert.match(panel, /close: 'vaultReviewNoAction'/);
  assert.match(panel, /t\[CHOICE_LABEL\[choice\.kind\]\]/);
  /* Three panels, one component: the vault itself stays a list of deposits. */
  assert.match(screen, /<CodShieldPanels/);
});

test('the appeal copy exists in all four dictionaries', () => {
  for (const locale of ['en', 'hi', 'hi-Latn', 'mwr']) {
    const src = read(`apps/mobile/src/i18n/locales/${locale}.ts`);
    for (const key of [
      'vaultReviewsTitle',
      'vaultReviewLift',
      'vaultReviewUphold',
      'vaultReviewNoAction',
    ]) {
      assert.match(src, new RegExp(`${key}:`), `${locale}/${key}`);
    }
    assert.match(src, /vaultReviewA11y: '[^']*\{name\}/, locale);
    assert.match(src, /vaultReviewWaited: '[^']*\{days\}/, locale);
  }
});

export type { ShieldReview };

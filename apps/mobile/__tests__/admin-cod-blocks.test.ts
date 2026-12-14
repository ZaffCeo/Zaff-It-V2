/**
 * COD blocks — the half of `084` that had no surface in either direction.
 *
 * The migration's own RLS policy says a customer "may see their own band — they need to
 * know COD is unavailable and why (brief §7)". Nothing in the app reads
 * `shield_risk_profiles`, so the customer is never told; and `lift_cod_restriction()`
 * had no caller, so support could not end a block early even when it was wrong. A
 * blocked customer could only wait out the timer.
 *
 * The rule that matters is that a block is a timestamp, not a flag: the list is exactly
 * the rows whose `cod_restricted_until` is still in the future. Expired rows must never
 * reach the screen, or an operator ends up "lifting" something that already lapsed.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  blockSummary,
  daysLeft,
  parseCodBlocks,
  type CodBlock,
} from '../src/features/admin/codBlocks.ts';

const here = dirname(fileURLToPath(import.meta.url));
const read = (p: string) => readFileSync(join(here, '..', '..', '..', p), 'utf8');
const code = (src: string): string =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/--[^\n]*/g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const NOW = Date.parse('2026-11-26T18:00:00Z');

const LIVE = {
  subject_type: 'customer',
  subject_id: 'c1111111-1111-4111-8111-111111111111',
  band: 'critical',
  score: 91,
  cod_restricted_until: '2026-12-03T18:00:00Z',
  restriction_reason: '  three RTOs in 30 days  ',
  updated_at: '2026-11-25T18:00:00Z',
};

const EXPIRED = {
  ...LIVE,
  subject_id: 'c2222222-2222-4222-8222-222222222222',
  cod_restricted_until: '2026-11-20T18:00:00Z',
};

test('only blocks still in force are listed', () => {
  const list = parseCodBlocks([LIVE, EXPIRED], {}, NOW);
  assert.equal(list.length, 1);
  assert.equal(list[0]!.customerId, LIVE.subject_id);
});

test('a block that ends exactly now is over', () => {
  assert.deepEqual(
    parseCodBlocks([{ ...LIVE, cod_restricted_until: '2026-11-26T18:00:00Z' }], {}, NOW),
    [],
  );
});

test('an unreadable expiry is not a live block', () => {
  assert.deepEqual(parseCodBlocks([{ ...LIVE, cod_restricted_until: 'soon' }], {}, NOW), []);
  assert.deepEqual(parseCodBlocks([{ ...LIVE, cod_restricted_until: null }], {}, NOW), []);
});

test('the row keeps its reason, band and score, trimmed', () => {
  const [block] = parseCodBlocks([LIVE], {}, NOW);
  assert.equal(block!.reason, 'three RTOs in 30 days');
  assert.equal(block!.band, 'critical');
  assert.equal(block!.score, 91);
  assert.equal(block!.name, null, 'no profile read means no name, not a fake one');
});

test('a name is attached when the profile read found one', () => {
  const [block] = parseCodBlocks([LIVE], { [LIVE.subject_id]: 'Anita Sharma' }, NOW);
  assert.equal(block!.name, 'Anita Sharma');
});

test('soonest to lapse comes first', () => {
  const later = {
    ...LIVE,
    subject_id: 'c3333333-3333-4333-8333-333333333333',
    cod_restricted_until: '2026-12-20T18:00:00Z',
  };
  const list = parseCodBlocks([later, LIVE], {}, NOW);
  assert.deepEqual(
    list.map((b) => b.customerId),
    [LIVE.subject_id, later.subject_id],
  );
});

test('garbage rows are dropped, not rendered', () => {
  assert.deepEqual(parseCodBlocks(null), []);
  assert.deepEqual(parseCodBlocks('nope'), []);
  assert.deepEqual(parseCodBlocks([{ subject_id: LIVE.subject_id }], {}, NOW), []);
  assert.deepEqual(
    parseCodBlocks([{ cod_restricted_until: LIVE.cod_restricted_until }], {}, NOW),
    [],
  );
});

test('days left counts up, never negative, and rounds a partial day up', () => {
  assert.equal(daysLeft('2026-12-03T18:00:00Z', NOW), 7);
  assert.equal(daysLeft('2026-11-27T06:00:00Z', NOW), 1, 'half a day left is still a day');
  assert.equal(daysLeft('2026-11-20T18:00:00Z', NOW), 0);
  assert.equal(daysLeft('not a date', NOW), 0);
});

test('the header counts blocks', () => {
  assert.deepEqual(blockSummary(parseCodBlocks([LIVE], {}, NOW)), { count: 1 });
  assert.deepEqual(blockSummary([]), { count: 0 });
});

/* ------------------------------- wiring -------------------------------- */

test('the hook filters on the live timestamp and calls the lift', () => {
  const hook = code(read('apps/mobile/src/features/admin/hooks/useCodBlocks.ts'));
  assert.match(hook, /from\('shield_risk_profiles'\)/);
  assert.match(hook, /\.eq\('subject_type', 'customer'\)/);
  assert.match(hook, /\.gt\('cod_restricted_until'/);
  assert.match(hook, /rpc\('lift_cod_restriction'/);
  /* The rule is applied twice on purpose: SQL keeps the list small, the parser keeps
   * the rule testable and survives clock skew. */
  assert.match(hook, /parseCodBlocks\(rows, names\)/);
});

test('the COD vault renders a lift, with dictionary copy', () => {
  const screen = code(read('apps/mobile/src/screens/admin/AdminVaultScreen.tsx'));
  const panel = code(read('apps/mobile/src/features/admin/components/CodShieldPanels.tsx'));
  assert.match(screen, /const blocks = useCodBlocks\(\)/);
  assert.match(panel, /blocks\.lift\(b\)/);
  for (const key of [
    'vaultBlockedTitle',
    'vaultBlockedBody',
    'vaultBlockedUntil',
    'vaultBlockedLift',
    'vaultBlockedLoadFailed',
    'vaultBlockedA11y',
  ]) {
    assert.match(panel, new RegExp(`t\\.${key}`), key);
  }
});

test('the block copy exists in all four dictionaries', () => {
  for (const locale of ['en', 'hi', 'hi-Latn', 'mwr']) {
    const src = read(`apps/mobile/src/i18n/locales/${locale}.ts`);
    for (const key of ['vaultBlockedTitle', 'vaultBlockedLift', 'vaultBlockedBody']) {
      assert.match(src, new RegExp(`${key}:`), `${locale}/${key}`);
    }
    assert.match(src, /vaultBlockedUntil: '[^']*\{days\}/, locale);
    assert.match(src, /vaultBlockedA11y: '[^']*\{name\}/, locale);
  }
});

export type { CodBlock };

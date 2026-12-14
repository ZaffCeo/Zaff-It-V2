/**
 * The kill switch, client side.
 *
 * `125_zone_feature_flags.sql` shipped the table, the reader, the writer and the
 * rule ("absence means on") — and no app code read a flag, so the switch changed
 * nothing. These tests pin the two things that make it safe to consult a remote
 * switch in a payment path: an unknown or failed read must never disable anything,
 * and only an explicit `false` may.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { ALL_FLAGS, FLAGS, FLAGS_ON, isOn } from '../src/core/flags/flagNames.ts';

test('flag names are area.feature, lowercase, and unique', () => {
  assert.equal(new Set(ALL_FLAGS).size, ALL_FLAGS.length, 'duplicate flag name');
  for (const flag of ALL_FLAGS) {
    assert.match(flag, /^[a-z]+\.[a-z_]+$/, `${flag} does not read like area.feature`);
  }
});

test('an empty map means everything is on', () => {
  for (const flag of ALL_FLAGS) assert.equal(isOn(FLAGS_ON, flag), true);
});

test('only an explicit false turns a feature off', () => {
  assert.equal(isOn({ [FLAGS.codPayments]: false }, FLAGS.codPayments), false);
  assert.equal(isOn({ [FLAGS.codPayments]: true }, FLAGS.codPayments), true);
  /* A missing key is absence, and absence means on — not "off by omission". */
  assert.equal(isOn({ [FLAGS.zaffyChat]: false }, FLAGS.codPayments), true);
  assert.equal(isOn({ [FLAGS.codPayments]: undefined }, FLAGS.codPayments), true);
});

test('the SQL rule the client relies on is still "absence means on"', () => {
  const sql = readFileSync(
    new URL('../../../infrastructure/database/125_zone_feature_flags.sql', import.meta.url),
    'utf8',
  );
  assert.match(sql, /Absence means on/i);
  /* The precedence the client deliberately does not re-implement. */
  assert.match(sql, /zone_id = p_zone_id/);
  assert.match(sql, /zone_id IS NULL/);
  assert.match(sql, /COALESCE\([\s\S]*?,\s*true\s*\)/, 'the fallback must be true, never false');
});

test('the client asks the function that applies zone precedence, not the raw table', () => {
  const src = readFileSync(new URL('../src/core/flags/featureFlags.ts', import.meta.url), 'utf8');
  assert.match(src, /rpc\('is_feature_enabled'/);
  assert.doesNotMatch(
    src,
    /from\('zone_feature_flags'\)/,
    'the table is revoked from authenticated; reads go through is_feature_enabled',
  );
});

test('a payment path consults the kill switch', () => {
  /* The flag has to gate something real, or it is still a comment. COD is the
   * migration's own example: a payment path that breaks at 9pm needs to be gone
   * before the next build. */
  const src = readFileSync(
    new URL('../src/screens/customer/cart/CartCheckoutScreen.tsx', import.meta.url),
    'utf8',
  );
  assert.match(src, /FLAGS\.codPayments/, 'checkout must consult the COD kill switch');
  assert.match(src, /useFeatureFlags\(/, 'and through the shared hook, not an ad-hoc call');
});

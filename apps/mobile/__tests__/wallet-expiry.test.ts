import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { daysUntilExpiry, expiryNotice } from '../src/features/customer/walletExpiry.ts';

test('the tighter window wins, because the month window contains the week', () => {
  /* Both numbers describe the same 40 coins; showing both would double-count them. */
  const notice = expiryNotice({ expiring7d: 40, expiring30d: 100 });
  assert.deepEqual(notice, { window: 'week', coins: 40 });
});

test('the month window is used only when nothing expires this week', () => {
  const notice = expiryNotice({ expiring7d: 0, expiring30d: 100 });
  assert.deepEqual(notice, { window: 'month', coins: 100 });
});

test('nothing expiring means nothing said', () => {
  assert.equal(expiryNotice({ expiring7d: 0, expiring30d: 0, nextExpiryAt: null }), null);
  assert.equal(expiryNotice(null), null);
  assert.equal(expiryNotice(undefined), null);
});

test('a summary from before 128 says nothing rather than guessing', () => {
  /* The old server returns neither field. Silence is the only honest answer: a
   * fabricated "your coins are about to expire" would be worse than the bug. */
  assert.equal(expiryNotice({}), null);
});

test('junk numbers cannot become a warning', () => {
  assert.equal(expiryNotice({ expiring7d: -5, expiring30d: Number.NaN }), null);
  assert.deepEqual(expiryNotice({ expiring7d: Number.POSITIVE_INFINITY, expiring30d: 12 }), {
    window: 'month',
    coins: 12,
  });
  assert.deepEqual(expiryNotice({ expiring7d: 12.9 }), { window: 'week', coins: 12 });
});

test('days left rounds up, so four hours is not "0 days"', () => {
  const now = Date.parse('2026-12-14T00:00:00Z');
  assert.equal(daysUntilExpiry('2026-12-14T04:00:00Z', now), 1);
  assert.equal(daysUntilExpiry('2026-12-20T00:00:00Z', now), 6);
  assert.equal(daysUntilExpiry('2026-12-21T00:00:00Z', now), 7);
  /* One second past seven days is eight days: rounding up is what keeps "0 days"
   * from ever being displayed on a coin that still exists. */
  assert.equal(daysUntilExpiry('2026-12-21T00:00:01Z', now), 8);
});

test('a past or unreadable expiry has no day count', () => {
  const now = Date.parse('2026-12-14T00:00:00Z');
  assert.equal(daysUntilExpiry('2026-12-13T00:00:00Z', now), null);
  assert.equal(daysUntilExpiry('not-a-date', now), null);
  assert.equal(daysUntilExpiry(null, now), null);
});

test('the numbers come from SQL, not from the screen', () => {
  /* Drift guard: if 128 ever loses a field, the card silently goes quiet instead of
   * failing — so the fields are asserted where they are defined. */
  const migration = readFileSync(
    new URL('../../../infrastructure/database/128_wallet_expiry_visibility.sql', import.meta.url),
    'utf8',
  );
  const body = migration
    .split('\n')
    .filter((line) => !/^\s*(\/\*|\*|\*\/|--)/.test(line))
    .join('\n');
  for (const field of ['expiring_7d', 'expiring_30d', 'next_expiry_at']) {
    assert.ok(body.includes(`'${field}'`), `128 must return ${field}`);
  }
  assert.match(body, /remaining_coins > 0/, 'spent coins are not a warning to give');
  assert.match(body, /expires_at > now\(\)/, 'already-expired coins are not "about to expire"');
});

test('the wallet screen shows the warning', () => {
  const screen = readFileSync(
    new URL('../src/screens/customer/account/WalletScreen.tsx', import.meta.url),
    'utf8',
  );
  assert.match(screen, /expiryNotice\(expiry\)/, 'the window rule is used, not re-derived');
  assert.match(screen, /<CoinsExpiryCard/, 'the card is rendered');
});

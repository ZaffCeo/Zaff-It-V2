/**
 * When the first-order slider may appear.
 *
 * It was an inline `&&` chain inside an 800-line screen, so "who sees the
 * discount" could only be answered by reading that screen. The middle condition
 * is the commercial one: without a configured backend, eligibility is unknown,
 * and a first-order discount shown to a returning customer is a promise the
 * checkout will refuse.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { shouldShowWelcomeOffers } from '../src/features/home/logic/welcomeVisibility.ts';

test('all three conditions are required', () => {
  const cases: Array<[boolean, boolean, number, boolean]> = [
    [true, true, 3, true],
    [false, true, 3, false],
    [true, false, 3, false],
    [true, true, 0, false],
    [false, false, 0, false],
    [true, false, 0, false],
    [false, true, 0, false],
    [false, false, 3, false],
  ];
  for (const [configured, firstTime, offerCount, expected] of cases) {
    assert.equal(
      shouldShowWelcomeOffers({ configured, isFirstTimeCustomer: firstTime, offerCount }),
      expected,
      `configured=${configured} firstTime=${firstTime} offers=${offerCount}`,
    );
  }
});

test('a negative offer count is not a sale', () => {
  assert.equal(
    shouldShowWelcomeOffers({ configured: true, isFirstTimeCustomer: true, offerCount: -1 }),
    false,
  );
});

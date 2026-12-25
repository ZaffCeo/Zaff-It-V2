/**
 * A server message must never reach the customer as visible text.
 *
 * The interesting case is the last one: a real PostgREST sentence is used as the
 * input, and the answer has to be the localised save-failure line, not the input.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { reviewErrorCopy } from '../src/screens/customer/orders/reviewErrorCopy.ts';
import type { TranslationDictionary } from '../src/i18n/types.ts';

const t = {
  rvNeedStars: 'need-stars',
  rvSignIn: 'sign-in',
  rvOffline: 'offline',
  rvFailed: 'save-failed',
} as unknown as TranslationDictionary;

test('no error means no line', () => {
  assert.equal(reviewErrorCopy(null, t), null);
});

test('each known code keeps its own copy', () => {
  assert.equal(reviewErrorCopy('empty', t), 'need-stars');
  assert.equal(reviewErrorCopy('signin', t), 'sign-in');
  assert.equal(reviewErrorCopy('offline', t), 'offline');
});

test('a raw database message becomes the localised save failure', () => {
  const raw = 'new row violates row-level security policy for table "reviews"';
  assert.equal(reviewErrorCopy(raw, t), 'save-failed');
  assert.notEqual(reviewErrorCopy(raw, t), raw);
});

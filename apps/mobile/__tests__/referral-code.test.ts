/**
 * Referral code entry.
 *
 * `apply_referral_code()` was deployed and never called: the invite screen showed
 * a code and a share sheet, and the person receiving the code had no way to type
 * it. These tests pin the two things a client can get wrong — munging the code
 * before it is sent, and telling the customer the wrong reason it failed.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  isPlausibleCode,
  normaliseReferralCode,
  referralErrorCopy,
  referralErrorKey,
} from '../src/features/customer/referralCode.ts';

test('a pasted code becomes the code the server generated', () => {
  assert.equal(normaliseReferralCode(' za ff-123 '), 'ZAFF123');
  assert.equal(normaliseReferralCode('zaf\u00a0f123'), 'ZAFF123');
  assert.equal(normaliseReferralCode('ZAFF123'), 'ZAFF123');
  assert.equal(normaliseReferralCode(''), '');
});

test('a code cannot smuggle punctuation or grow past the column', () => {
  assert.equal(normaliseReferralCode('AB!@#CD 12'), 'ABCD12');
  assert.equal(normaliseReferralCode('9'.repeat(40)).length, 16);
});

test('plausibility is about shape, not existence', () => {
  assert.equal(isPlausibleCode('ABC'), false, 'three characters cannot be a code');
  assert.equal(isPlausibleCode('ABCD'), true);
  assert.equal(isPlausibleCode('A'.repeat(16)), true);
  assert.equal(isPlausibleCode(''), false);
});

test('every failure the function can raise gets its own sentence', () => {
  assert.equal(referralErrorKey('Invalid referral code'), 'invalid');
  assert.equal(referralErrorKey('Self-referral not allowed'), 'self');
  assert.equal(referralErrorKey('Referral code already used for this account'), 'already');
  assert.equal(referralErrorKey('Device already used for a referral signup'), 'device');
  assert.equal(referralErrorKey('something exploded'), 'generic');
  /* Supabase wraps the exception; the wrapper must not defeat the match. */
  assert.equal(
    referralErrorKey('PostgrestError: Invalid referral code (code P0001, details: null)'),
    'invalid',
  );
});

test('"already used" is not mistaken for "invalid"', () => {
  const key = referralErrorKey('Referral code already used for this account');
  assert.notEqual(key, 'invalid');
});

test('each key maps to its own copy, never the generic line', () => {
  const strings = {
    invalid: 'invalid copy',
    self: 'self copy',
    already: 'already copy',
    device: 'device copy',
    generic: 'generic copy',
  } as const;
  for (const key of ['invalid', 'self', 'already', 'device', 'generic'] as const) {
    assert.equal(referralErrorCopy(key, strings), `${key} copy`);
  }
});

test('the invite screen actually calls the function that makes a referral real', () => {
  const src = readFileSync(
    new URL('../src/screens/customer/account/InviteScreen.tsx', import.meta.url),
    'utf8',
  );
  assert.match(
    src,
    /\.rpc\(\s*'apply_referral_code'/,
    'InviteScreen must call apply_referral_code — a code nobody can enter is not a referral',
  );
  assert.match(src, /p_code:/, 'the code must be sent as p_code');
});

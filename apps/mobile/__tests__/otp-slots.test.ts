import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  applyOtpBackspace,
  applyOtpBoxInput,
  computeOtpBoxLayout,
  createOtpSlots,
  joinedOtpCode,
  otpLengthForChannel,
} from '../src/core/auth/otpSlots.ts';

test('channel determines slot length (6 SMS, 8 Email)', () => {
  assert.equal(otpLengthForChannel('phone'), 6);
  assert.equal(otpLengthForChannel('email'), 8);
  assert.equal(createOtpSlots(otpLengthForChannel('email')).length, 8);
});

test('typing across all 8 email OTP boxes advances focus up to box 7 and joins code', () => {
  let slots = createOtpSlots(8);
  for (let i = 0; i < 8; i++) {
    const res = applyOtpBoxInput({
      slots,
      index: i,
      raw: String(i + 1),
      lastKey: null,
      nowMs: 1000,
    });
    slots = res.nextSlots;
    assert.equal(res.focusIndex, i < 7 ? i + 1 : null);
    assert.equal(res.allowAutoSubmit, true);
  }
  assert.equal(joinedOtpCode(slots), '12345678');
});

test('pasting an 8-digit email OTP fills all 8 slots cleanly without truncation', () => {
  const res = applyOtpBoxInput({
    slots: createOtpSlots(8),
    index: 0,
    raw: '87654321',
    lastKey: null,
    nowMs: 1000,
  });
  assert.equal(joinedOtpCode(res.nextSlots), '87654321');
  assert.equal(res.blurIndex, 7);
  assert.equal(res.allowAutoSubmit, true);
});

test('backspace on an empty 8th slot steps back to 7th slot and clears it', () => {
  const slots = ['1', '2', '3', '4', '5', '6', '7', ''];
  const back = applyOtpBackspace(slots, 7);
  assert.ok(back);
  assert.equal(back.focusIndex, 6);
  assert.deepEqual(back.nextSlots, ['1', '2', '3', '4', '5', '6', '', '']);
});

test('8-digit layout stays compact and tappable on 320dp phones', () => {
  const narrow = computeOtpBoxLayout(320, 8);
  assert.equal(narrow.gap, 5);
  assert.ok(narrow.boxHeight >= 46);
  assert.ok(narrow.fontSize <= 18);
});

test('LoginOtpScreen gates noSmsCard strictly to phone channel', () => {
  const src = readFileSync(
    join(process.cwd(), 'apps/mobile/src/screens/customer/auth/LoginOtpScreen.tsx'),
    'utf8',
  );
  assert.match(src, /channel === 'phone' \?[\s\S]*(?:noSmsCard|LoginSmsFallbackCard)/);
});

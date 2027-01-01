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

test('channel determines slot length (6 SMS, 6 Email)', () => {
  assert.equal(otpLengthForChannel('phone'), 6);
  assert.equal(otpLengthForChannel('email'), 6);
  assert.equal(createOtpSlots(otpLengthForChannel('email')).length, 6);
});

test('typing across all 6 email OTP boxes advances focus up to box 5 and joins code', () => {
  let slots = createOtpSlots(6);
  for (let i = 0; i < 6; i++) {
    const res = applyOtpBoxInput({
      slots,
      index: i,
      raw: String(i + 1),
      lastKey: null,
      nowMs: 1000,
    });
    slots = res.nextSlots;
    assert.equal(res.focusIndex, i < 5 ? i + 1 : null);
    assert.equal(res.allowAutoSubmit, true);
  }
  assert.equal(joinedOtpCode(slots), '123456');
});

test('pasting a 6-digit email OTP fills all 6 slots cleanly without truncation', () => {
  const res = applyOtpBoxInput({
    slots: createOtpSlots(6),
    index: 0,
    raw: '876543',
    lastKey: null,
    nowMs: 1000,
  });
  assert.equal(joinedOtpCode(res.nextSlots), '876543');
  assert.equal(res.blurIndex, 5);
  assert.equal(res.allowAutoSubmit, true);
});

test('backspace on an empty 6th slot steps back to 5th slot and clears it', () => {
  const slots = ['1', '2', '3', '4', '5', ''];
  const back = applyOtpBackspace(slots, 5);
  assert.ok(back);
  assert.equal(back.focusIndex, 4);
  assert.deepEqual(back.nextSlots, ['1', '2', '3', '4', '', '']);
});

test('6-digit layout stays comfortable and tappable on 320dp phones', () => {
  const narrow = computeOtpBoxLayout(320, 6);
  assert.equal(narrow.gap, 7);
  assert.ok(narrow.boxHeight >= 46);
  assert.ok(narrow.fontSize <= 22);
});

test('LoginOtpScreen gates noSmsCard strictly to phone channel', () => {
  const src = readFileSync(
    join(process.cwd(), 'apps/mobile/src/screens/customer/auth/LoginOtpScreen.tsx'),
    'utf8',
  );
  assert.match(src, /channel === 'phone' \?[\s\S]*(?:noSmsCard|LoginSmsFallbackCard)/);
});

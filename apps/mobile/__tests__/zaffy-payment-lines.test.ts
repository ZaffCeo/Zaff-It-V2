/**
 * Zaffy's payment-page quip: the rules the brief set, as tests.
 *
 * The one that matters most is "no repeat until the list is used up" — a bubble that says
 * the same thing twice is worse than no bubble, because the customer learns to ignore it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ZAFFY_PAYMENT_LINES,
  fallbackPaymentLine,
  nextPaymentLine,
  zaffyLanguageFor,
} from '../src/features/payment/zaffyPaymentLines.ts';

test('every app language maps to a voice that has lines', () => {
  assert.equal(zaffyLanguageFor('en'), 'en');
  assert.equal(zaffyLanguageFor('hi'), 'hi');
  assert.equal(zaffyLanguageFor('mwr'), 'marwari');
  assert.equal(zaffyLanguageFor('hi-Latn'), 'hinglish');
  assert.equal(zaffyLanguageFor(undefined), 'hinglish');
  for (const language of ['en', 'hi', 'hinglish', 'marwari'] as const) {
    assert.ok(ZAFFY_PAYMENT_LINES[language].length >= 15, language);
  }
});

test('a line is never repeated until its list is exhausted', () => {
  const seen: number[] = [];
  for (let i = 0; i < ZAFFY_PAYMENT_LINES.en.length; i += 1) {
    const { index } = nextPaymentLine({
      language: 'en',
      shown: seen,
      skipContextual: true,
      random: () => 0.42,
    });
    assert.equal(seen.includes(index), false, `repeat at ${i}`);
    seen.push(index);
  }
  // The list is used up; now it is allowed to start again.
  const wrapped = nextPaymentLine({ language: 'en', shown: seen, skipContextual: true });
  assert.ok(wrapped.index >= 0 && wrapped.index < ZAFFY_PAYMENT_LINES.en.length);
});

test('night gets the night line and a QR flow gets the QR line', () => {
  const night = nextPaymentLine({ language: 'hinglish', now: new Date('2026-01-01T23:30:00') });
  assert.match(night.line, /Raat ka order/);
  const qr = nextPaymentLine({ language: 'hinglish', preferFamilyQr: true });
  assert.match(qr.line, /QR scan/);
  const day = nextPaymentLine({
    language: 'hinglish',
    now: new Date('2026-01-01T13:00:00'),
    random: () => 0,
  });
  assert.equal(day.line, ZAFFY_PAYMENT_LINES.hinglish[0]);
});

test('the fallback is a real line, never an empty bubble', () => {
  assert.ok(fallbackPaymentLine('marwari').length > 0);
  assert.ok(fallbackPaymentLine().length > 0);
});

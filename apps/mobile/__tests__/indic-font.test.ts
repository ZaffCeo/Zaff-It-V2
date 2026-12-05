/**
 * Devanagari font routing tests.
 *
 * Rules pinned here:
 *  - English-only strings are never touched (no font override, no layout change).
 *  - The bug that shipped in the first pass: screens that set their own family
 *    (`PlusJakartaSans`, `Inter`) must have Noto APPENDED, not skipped — skipping
 *    is what left 42 boxes on screen.
 *  - Pure Devanagari strings get the bundled face on native.
 *  - Mixed strings ("₹500 में") keep the platform font on native, because the
 *    bundled face has no Latin digits / ₹ glyph and RN has no fallback lists.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { hasDevanagari, isDevanagariOnly } from '../src/i18n/fonts/devanagari.ts';

test('English-only text is left completely untouched', () => {
  for (const s of ['Delivered', 'Activate Your Wallet', 'Zaff-ID', '₹499', '2 km', '']) {
    assert.equal(hasDevanagari(s), false, s);
    assert.equal(isDevanagariOnly(s), false, s);
  }
});

test('pure Hindi and Marwari copy is detected', () => {
  for (const s of ['अपना वॉलेट सक्रिय करें', 'डिलीवरी पता', 'दुकानें', 'थारी Zaff-ID', 'प्रोडक्ट्स']) {
    assert.equal(hasDevanagari(s), true, s);
  }
});

test('pure Devanagari (with punctuation) qualifies for the bundled face', () => {
  for (const s of [
    'अपना वॉलेट सक्रिय करें',
    'डिलीवरी पता',
    'क्या आपको मदद चाहिए?',
    'ज़रूर — ठीक है।',
    'दुकानें (मकराना)',
    'हिन्दी', // contains ZWNJ
  ]) {
    assert.equal(isDevanagariOnly(s), true, s);
  }
});

test('mixed strings with Latin digits/letters/currency are excluded on native', () => {
  for (const s of [
    'थारी Zaff-ID',
    '₹500 में',
    '2 किमी दूर',
    '500 coins earned और → Gold',
    'OTP भेजें',
    '24/7 सपोर्ट',
  ]) {
    assert.equal(hasDevanagari(s), true, s);
    assert.equal(isDevanagariOnly(s), false, s);
  }
});

/**
 * The append rule, tested as a pure function of (text, currentFamily).
 * Mirrors `indicFontFamilyFor`'s web branch — that module imports React Native
 * and cannot run under plain Node, so the contract is asserted here.
 */
const webFamilyFor = (text: string, currentFamily?: string): string | null => {
  if (!text || !hasDevanagari(text)) return null;
  if (!currentFamily) return '"Noto Sans Devanagari"';
  if (currentFamily.includes('Noto Sans Devanagari')) return null;
  return `${currentFamily}, "Noto Sans Devanagari"`;
};

test('web: caller family is preserved and Noto appended (regression: 42 boxes)', () => {
  assert.equal(
    webFamilyFor('दवा डिलीवरी', 'PlusJakartaSans'),
    'PlusJakartaSans, "Noto Sans Devanagari"',
  );
  assert.equal(webFamilyFor('सत्यापित पेशेवरों से', 'Inter'), 'Inter, "Noto Sans Devanagari"');
  assert.equal(webFamilyFor('दुकानें'), '"Noto Sans Devanagari"');
});

test('web: already-handled and Latin-only strings are not re-styled', () => {
  assert.equal(webFamilyFor('दुकानें', '"Noto Sans Devanagari"'), null);
  assert.equal(webFamilyFor('Delivered', 'PlusJakartaSans'), null);
});

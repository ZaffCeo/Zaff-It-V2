/**
 * The money module: one formatter, one parser, one set of conversion ratios.
 *
 * The first block pins the bug this replaced — what each of the five old
 * implementations produced for the same amount — so the divergence is described
 * rather than remembered. Everything after it pins the replacement, including
 * every invalid input the type system cannot catch.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PAISE_PER_COIN,
  PAISE_PER_RUPEE,
  coinsToPaise,
  formatINR,
  formatINRCompact,
  formatPaise,
  formatRupees,
  groupIndianDigits,
  isValidPaise,
  paiseToCoins,
  paiseToRupeeInput,
  paiseToRupees,
  parseRupeesToPaise,
  rupeesToPaise,
} from '../src/money/index.ts';

// ── The divergence this module replaces ────────────────────────────────────

test('the five old formatters disagreed about the same amount', () => {
  const paise = 123450; // ₹1,234.50
  assert.equal(`₹${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, '0')}`, '₹1234.50'); // store
  assert.equal(`₹${(paise / 100).toFixed(2)}`, '₹1234.50'); // invoice
  assert.equal(`₹${Math.round(paise / 100).toLocaleString('en-IN')}`, '₹1,235'); // slider
  assert.equal(formatINR(paise), '₹1,234.50'); // one answer
});

test('the old slider formatter lost money on offers', () => {
  /* ₹99.50 displayed as ₹100 — a full rupee of drift on a promised price. */
  assert.equal(`₹${Math.round(9950 / 100).toLocaleString('en-IN')}`, '₹100');
  assert.equal(formatPaise(9950), '₹99.50');
});

// ── Defaults: document form ────────────────────────────────────────────────

test('default always includes ₹ and exactly two decimals', () => {
  assert.equal(formatINR(0), '₹0.00');
  assert.equal(formatINR(100), '₹1.00');
  assert.equal(formatINR(19900), '₹199.00');
  assert.equal(formatINR(123450), '₹1,234.50');
  assert.equal(formatINR(-9950), '-₹99.50');
  assert.equal(formatINR(123456700), '₹12,34,567.00');
});

test('symbol can be dropped for inputs that print their own ₹', () => {
  assert.equal(formatINR(123450, { symbol: false }), '1,234.50');
  assert.equal(formatINR(-100, { symbol: false }), '-1.00');
});

test('negative zero is not a thing', () => {
  assert.equal(formatINR(-0), '₹0.00');
  assert.doesNotMatch(formatINR(-0), /-/);
});

// ── trimZeros (price-tag form) ─────────────────────────────────────────────

test('trimZeros never drops real paise', () => {
  assert.equal(formatINR(19900, { trimZeros: true }), '₹199');
  assert.equal(formatINR(19950, { trimZeros: true }), '₹199.50');
  /* 19905 paise is ₹199.05. Without padStart this renders ₹199.5 — five paise
   * becoming fifty, which is the exact class of bug this module exists for. */
  assert.equal(formatINR(19905, { trimZeros: true }), '₹199.05');
  assert.equal(formatINR(19901, { trimZeros: true }), '₹199.01');
});

test('fixed wins over trimZeros', () => {
  assert.equal(formatINR(19900, { trimZeros: true, fixed: true }), '₹199.00');
});

test('formatPaise and formatRupees are the document form, same function', () => {
  /* A committed contract, not a preference: shared.test.ts has asserted
   * formatPaise(19900) === '₹199.00' since the package existed. The alias must
   * not change ~86 money strings as a side effect of a formatting refactor. */
  assert.equal(formatPaise(19900), '₹199.00');
  assert.equal(formatPaise(19950), '₹199.50');
  assert.equal(formatPaise(19900, { trimZeros: true }), '₹199');
  assert.equal(formatRupees, formatPaise);
  assert.equal(formatPaise(123450), formatINR(123450));
});

// ── Grouping ───────────────────────────────────────────────────────────────

test('grouping is Indian (pairs after the last three), not western', () => {
  assert.equal(groupIndianDigits('1234567'), '12,34,567');
  assert.equal(groupIndianDigits('12345678'), '1,23,45,678');
  assert.equal(groupIndianDigits('1234'), '1,234');
  assert.equal(groupIndianDigits('123'), '123');
  assert.equal(groupIndianDigits('12'), '12');
  assert.equal(groupIndianDigits(''), '');

  assert.equal(formatINR(100000), '₹1,000.00');
  assert.equal(formatINR(10000000), '₹1,00,000.00');
  assert.equal(formatINR(100000000), '₹10,00,000.00');
  assert.equal(formatINR(1000000000), '₹1,00,00,000.00');
});

// ── Invalid inputs ─────────────────────────────────────────────────────────

test('invalid amounts render an em dash, never a number', () => {
  for (const bad of [Number.NaN, Infinity, -Infinity]) {
    assert.equal(formatINR(bad), '₹—', `${bad}`);
    assert.equal(formatINR(bad, { symbol: false }), '—');
    assert.equal(formatINRCompact(bad), null);
  }
  assert.equal(formatPaise(Number.NaN), '₹—');
});

test('fractional amounts truncate at the paise', () => {
  assert.equal(formatINR(1234.9), '₹12.34');
  assert.equal(formatINR(99.999), '₹0.99');
  assert.equal(formatINR(-1234.9), '-₹12.34');
});

test('large values format without exponent notation or precision loss', () => {
  const max = Number.MAX_SAFE_INTEGER; // 9007199254740991 paise
  const out = formatINR(max);
  /* The tail is whatever the integer is: 9007199254740991 % 100 = 91. The point
   * is that it is exact and has no exponent, not that it ends in .99. */
  assert.match(out, /^₹[\d,]+\.91$/);
  assert.doesNotMatch(out, /e\+/i);
  assert.equal(formatINR(1e12), '₹10,00,00,00,000.00');
});

// ── Compact form ───────────────────────────────────────────────────────────

test('compact is opt-in by name and refuses to shorten small amounts', () => {
  assert.equal(formatINRCompact(99_900), null); // ₹999 — a chip should show the real number
  assert.equal(formatINRCompact(950_00), null); // ₹950
  assert.equal(formatINRCompact(1_200_00), '₹1.2K');
  assert.equal(formatINRCompact(12_00_000), '₹12K');
  assert.equal(formatINRCompact(1_20_00_000), '₹1.2L');
  assert.equal(formatINRCompact(1_20_00_00_000), '₹1.2Cr');
  assert.equal(formatINRCompact(-1_20_00_000), '-₹1.2L');
});

// ── Parsing ────────────────────────────────────────────────────────────────

test('typing a price round-trips through the formatter', () => {
  const cases: [string, number][] = [
    ['1234.50', 123450],
    ['₹1,234.50', 123450],
    ['99', 9900],
    ['99.5', 9950],
    ['0', 0],
    [' 1,234.50 ', 123450],
    ['100000', 10_000_000],
  ];
  for (const [input, paise] of cases) {
    assert.equal(parseRupeesToPaise(input), paise, `parsing ${JSON.stringify(input)}`);
  }
  assert.equal(formatINR(parseRupeesToPaise('₹1,234.50')!), '₹1,234.50');
});

test('bad input is refused, never half-read', () => {
  /* "12abc" must not become ₹12, and '' must not become ₹0 — an empty field is
   * not a free product. */
  for (const bad of ['12abc', '-5', '1.234', '', '   ', '1e5', '1.2K', 'abc', '₹', '1,2,3.4.5']) {
    assert.equal(parseRupeesToPaise(bad), null, `${JSON.stringify(bad)} must be refused`);
  }
  assert.equal(parseRupeesToPaise('99999999999999'), null); // 14 digits of rupees
});

test('non-string input is refused', () => {
  assert.equal(parseRupeesToPaise(1234 as unknown as string), null);
  assert.equal(parseRupeesToPaise(undefined as unknown as string), null);
});

test('paiseToRupeeInput is the exact inverse for editable fields', () => {
  /* This is the merchant-store edit sheet: a stored ₹1,234.50 must open as
   * '1234.50', not '1235'. */
  assert.equal(paiseToRupeeInput(123450), '1234.50');
  assert.equal(paiseToRupeeInput(19900), '199');
  assert.equal(paiseToRupeeInput(19905), '199.05');
  assert.equal(paiseToRupeeInput(0), '0');
  assert.equal(paiseToRupeeInput(-9950), '-99.50');
  assert.equal(paiseToRupeeInput(Number.NaN), '');
  for (const paise of [0, 1, 99, 100, 4950, 9950, 123450]) {
    assert.equal(parseRupeesToPaise(paiseToRupeeInput(paise)), paise);
  }
});

// ── Conversions ────────────────────────────────────────────────────────────

test('the two ratios are the documented ones', () => {
  assert.equal(PAISE_PER_RUPEE, 100);
  /* 025_w6_wallet_rules.sql: "10 coins = ₹1 (1 coin = 10 paise)". */
  assert.equal(PAISE_PER_COIN, 10);
});

test('coin conversion matches the SQL rounding', () => {
  assert.equal(coinsToPaise(10), 100); // 10 coins = ₹1
  assert.equal(coinsToPaise(1), 10);
  assert.equal(coinsToPaise(0), 0);
  /* FLOOR, not round: coins are spendable value, so rounding up would mint. */
  assert.equal(paiseToCoins(19900), 1990);
  assert.equal(paiseToCoins(19999), 1999);
  assert.equal(paiseToCoins(9), 0);
});

test('rupee conversion survives the float multiply', () => {
  /* 19.99 * 100 === 1998.9999999999998. Truncating there loses a paisa; this
   * assertion is why the implementation rounds. */
  assert.equal(19.99 * 100, 1998.9999999999998);
  assert.equal(rupeesToPaise(19.99), 1999);
  assert.equal(rupeesToPaise(0.29), 29);
  assert.equal(rupeesToPaise(4.35), 435);
  assert.equal(rupeesToPaise(1), 100);
  assert.equal(rupeesToPaise(1234.5), 123450);
});

test('paise to rupees truncates whole rupees for display', () => {
  assert.equal(paiseToRupees(19990), 199);
  assert.equal(paiseToRupees(19999), 199);
});

// ── Validity guard ─────────────────────────────────────────────────────────

test('isValidPaise accepts only non-negative integers', () => {
  assert.equal(isValidPaise(0), true);
  assert.equal(isValidPaise(19900), true);
  assert.equal(isValidPaise(-1), false);
  assert.equal(isValidPaise(19.99), false);
  assert.equal(isValidPaise(Number.NaN), false);
  assert.equal(isValidPaise(Infinity), false);
  assert.equal(isValidPaise('19900'), false);
  assert.equal(isValidPaise(null), false);
});

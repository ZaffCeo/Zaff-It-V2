/**
 * Parity contract: the edge-function copy of the formatter must match the app's.
 *
 * ── WHY THIS FILE EXISTS ────────────────────────────────────────────────────
 * `supabase/functions/_shared/money.ts` is a deliberate duplicate. Supabase
 * deploys a function directory, so an edge function cannot import
 * `packages/shared` — pointing at it would work in the monorepo and fail at
 * deploy time. The alternative to a copy is a build step that generates one, and
 * a build step that nobody runs is how the five drifted copies happened in the
 * first place.
 *
 * So: a copy, plus this test. The same table of amounts goes through both
 * implementations; any future edit to one without the other fails the build on
 * the exact amount that differs. That is what makes this duplication sanctioned
 * rather than the kind this refactor removed.
 *
 * The table deliberately includes the cases where the old formatters diverged:
 * amounts ending in .50, amounts exactly on a rupee, zero, negatives, lakh-scale
 * values, and inputs that are not numbers at all.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { formatINR, formatINRCompact, groupIndianDigits, parseRupeesToPaise } from '../src/money/index.ts';
import { inr } from '../../../supabase/functions/_shared/money.ts';

/** Every amount worth disagreeing about, plus the odd ones. */
const AMOUNTS = [
  0,
  1, // 1 paise
  5,
  10,
  99,
  100, // ₹1
  101,
  999,
  1000, // ₹10
  4950, // ₹49.50 — the slider bug
  9950, // ₹99.50 — the slider bug
  12345, // ₹123.45
  19900, // the free-delivery threshold
  29900,
  123450, // ₹1,234.50 — the five-way divergence
  123456700, // ₹12,34,567 — Indian grouping
  99999999,
  1_00_00_00_000, // ₹1 crore
  -1,
  -9950,
  -123450,
  Number.MAX_SAFE_INTEGER,
];

test('both implementations format every amount identically', () => {
  const mismatches: string[] = [];
  for (const paise of AMOUNTS) {
    for (const options of [{}, { trimZeros: true }, { fixed: true }, { symbol: false }]) {
      const app = formatINR(paise, options);
      const edge = inr(paise, options);
      if (app !== edge) {
        mismatches.push(`${paise} ${JSON.stringify(options)}: app=${app} edge=${edge}`);
      }
    }
  }
  assert.deepEqual(mismatches, [], `shared/edge formatters disagree:\n  ${mismatches.join('\n  ')}`);
});

test('the default is the document form: ₹ and exactly two decimals', () => {
  /* This is the rule the module exists to make true. If someone "simplifies"
   * the default to the price-tag form, these six assertions break together. */
  assert.equal(formatINR(19900), '₹199.00');
  assert.equal(formatINR(0), '₹0.00');
  assert.equal(formatINR(100), '₹1.00');
  assert.equal(inr(19900), '₹199.00');
  assert.equal(inr(0), '₹0.00');
  assert.equal(inr(100), '₹1.00');
});

test('trimZeros drops .00 but never drops real paise', () => {
  assert.equal(formatINR(19900, { trimZeros: true }), '₹199');
  assert.equal(formatINR(19950, { trimZeros: true }), '₹199.50');
  assert.equal(formatINR(19905, { trimZeros: true }), '₹199.05'); // not ₹199.5
  assert.equal(inr(19950, { trimZeros: true }), '₹199.50');
  assert.equal(inr(19905, { trimZeros: true }), '₹199.05');
});

test('grouping is Indian, on both sides', () => {
  for (const fn of [formatINR, inr]) {
    assert.equal(fn(123456700), '₹12,34,567.00');
    assert.equal(fn(100000000), '₹10,00,000.00'); // 1 crore paise = 10 lakh rupees
    assert.equal(fn(100000), '₹1,000.00'); // first group of three
    assert.equal(fn(10000000), '₹1,00,000.00'); // 1,00,000 rupees
  }
  assert.equal(groupIndianDigits('1234567'), '12,34,567');
  assert.equal(groupIndianDigits('123'), '123');
  assert.equal(groupIndianDigits(''), '');
});

test('non-numeric input renders as an em dash, never as ₹0', () => {
  /* A null RPC column coerced to a number must not look like a free order. */
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.equal(formatINR(bad), '₹—');
    assert.equal(inr(bad), '₹—');
  }
  /* The edge variant accepts unknown, because that is what Postgres hands it. */
  assert.equal(inr(null), '₹—');
  assert.equal(inr(undefined), '₹—');
  assert.equal(inr(''), '₹—');
  assert.equal(inr('abc'), '₹—');
  assert.equal(inr('19900'), '₹199.00'); // numeric strings are coerced, not rejected
});

test('decimal boundaries never lose or invent a paise', () => {
  const cases: [number, string][] = [
    [1, '₹0.01'],
    [9, '₹0.09'],
    [10, '₹0.10'],
    [99, '₹0.99'],
    [100, '₹1.00'],
    [101, '₹1.01'],
    [199, '₹1.99'],
    [999, '₹9.99'],
    [1000, '₹10.00'],
    [1001, '₹10.01'],
    [99999, '₹999.99'],
    [100000, '₹1,000.00'],
  ];
  for (const [paise, expected] of cases) {
    assert.equal(formatINR(paise), expected, `${paise} paise`);
    assert.equal(inr(paise), expected, `${paise} paise (edge)`);
  }
});

test('fractional paise truncate at the paise, not the rupee', () => {
  /* Only reachable if an upstream bug produced a float; truncating keeps the
   * display honest instead of rendering 12.345000000000001. */
  assert.equal(formatINR(1234.9), '₹12.34');
  assert.equal(formatINR(-1234.9), '-₹12.34');
  assert.equal(inr(1234.9), '₹12.34');
});

test('round-trip: format → parse → format is stable', () => {
  for (const paise of [0, 1, 99, 100, 4950, 9950, 123450, 123456700]) {
    const printed = formatINR(paise); // document form, always parseable
    const parsed = parseRupeesToPaise(printed);
    assert.equal(parsed, paise, `round-trip failed for ${paise} via ${printed}`);
    assert.equal(formatINR(parsed!), printed);
  }
});

test('compact form is opt-in and refuses to shorten below ₹1,000', () => {
  assert.equal(formatINRCompact(99_900), null);
  assert.equal(formatINRCompact(1_200_00), '₹1.2K');
  assert.equal(formatINRCompact(1_20_00_000), '₹1.2L');
  assert.equal(formatINRCompact(1_20_00_00_000), '₹1.2Cr');
  assert.equal(formatINRCompact(Number.NaN), null);
});

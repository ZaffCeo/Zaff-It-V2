/**
 * One rupee formatter, enforced.
 *
 * ── WHAT THIS CATCHES ───────────────────────────────────────────────────────
 * The audit found 36 places formatting money by hand; the migration collapsed
 * them into `@zaff-it/shared/money`. A migration without a gate is temporary, so
 * this test fails the build when a new hand-built formatter appears.
 *
 * The failures this guards against were not crashes — they were wrong numbers:
 *
 *   WelcomeOffersSlider   Math.round(paise/100)  → ₹99.50 shown as ₹100
 *   RatingTipScreen       toFixed(0)             → ₹50.50 tip promised as ₹51
 *   MerchantStoreScreen   Math.round(paise/100)  → ₹1,234.50 saved back as ₹1,235
 *   invoiceBill           toFixed(2)             → ₹1234.50 (no grouping)
 *   ProScreen             toFixed(2) on coins    → ₹1.00 where every price says ₹1
 *
 * ── THE TWO LINT GAPS THIS CLOSES ───────────────────────────────────────────
 * The eslint rule (`no-restricted-syntax`) only sees **template literals**
 * containing ₹. Six real sites wrote money as JSX text — `₹{(x / 100).toFixed(2)}`
 * inside `{...}` — and the rule could not see them; they were found by grepping
 * `₹{` by hand. This test checks both shapes, and also the arithmetic-only case
 * (a helper that divides paise without printing ₹ itself).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');

const sourceFiles = (): string[] =>
  execFileSync('git', ['ls-files', 'apps/mobile/src'], { cwd: root, encoding: 'utf8' })
    .trim()
    .split('\n')
    .filter((f) => /\.tsx?$/.test(f));

/**
 * Files allowed to build a rupee string by hand.
 *
 * Empty on purpose. If you need to add one, the answer is almost never this list
 * — it is `formatINR` with an option (`trimZeros`, `fixed`, `symbol`).
 */
const ALLOWED: Record<string, string> = {};

test('no screen builds a rupee string by hand (template literal or JSX)', () => {
  const offenders: string[] = [];
  for (const rel of sourceFiles()) {
    const src = readFileSync(join(root, rel), 'utf8');
    const short = rel.replace('apps/mobile/src/', '');

    /* Shape 1: `₹${...}` inside a template literal. */
    for (const m of src.matchAll(/`₹\$\{[^`]*`/g)) {
      if (/formatINR|formatPaise|formatRupees/.test(m[0])) continue;
      if (ALLOWED[short]) continue;
      offenders.push(`${short}: template ${m[0].replace(/\s+/g, ' ').slice(0, 70)}`);
    }

    /* Shape 2: ₹{...} as JSX text — the shape the lint rule cannot see. */
    const lines = src.split('\n');
    lines.forEach((line, i) => {
      if (!/₹\{/.test(line)) return;
      if (/formatINR|formatPaise|formatRupees/.test(line)) return;
      if (ALLOWED[short]) return;
      offenders.push(`${short}:${i + 1} jsx ${line.trim().slice(0, 70)}`);
    });
  }
  assert.deepEqual(
    offenders,
    [],
    `hand-built rupee strings (use formatINR from @zaff-it/shared/money):\n  ${offenders.join('\n  ')}`,
  );
});

test('no money is divided by 100 to be displayed', () => {
  /* A division by 100 next to a formatting call is the shape that produced the
   * float drift. `Math.ceil(x / 100) * 100` is allowed — it changes the amount
   * before formatting, deliberately (the free-delivery shortfall), and never
   * renders a float. */
  const offenders: string[] = [];
  for (const rel of sourceFiles()) {
    const src = readFileSync(join(root, rel), 'utf8');
    const short = rel.replace('apps/mobile/src/', '');
    for (const m of src.matchAll(
      /\b(?:paise|Paise|_paise)\s*\/\s*100\b[^\n]{0,40}\.to(?:Fixed|LocaleString)/g,
    )) {
      offenders.push(`${short}: ${m[0].trim()}`);
    }
    /* toFixed/toLocaleString on a /100 result anywhere near ₹ already caught
     * above; this catches the ones that print elsewhere. */
    /* Scoped to identifiers that actually hold money. An earlier version of this
     * check fired on `commission_bps / 100` — basis points to percent — and a
     * guard that cries wolf is a guard someone disables. */
    for (const m of src.matchAll(
      /\(\s*(?:[A-Za-z_][\w.]*?(?:paise|Paise|amount|Amount|total|Total|price|Price|fee|Fee|revenue|Revenue))\s*\/\s*100\s*\)\.to(?:Fixed|LocaleString)\(/g,
    )) {
      offenders.push(`${short}: ${m[0]}`);
    }
  }
  assert.deepEqual(
    [...new Set(offenders)],
    [],
    `float money formatting:\n  ${[...new Set(offenders)].join('\n  ')}`,
  );
});

test('the shared module is the only definition', () => {
  /* Multiple definitions are how the five-way drift started. Inside
   * `packages/shared/src/money/`, definitions are expected; anywhere else, an
   * `export function formatX` that returns a ₹ string is a new source of truth. */
  const definitions: string[] = [];
  for (const rel of sourceFiles()) {
    const src = readFileSync(join(root, rel), 'utf8');
    if (
      /export (?:function|const) (formatINR|formatPaise|formatRupees)\b(?!\s*=\s*formatPaise\b)/.test(
        src,
      )
    ) {
      definitions.push(rel.replace('apps/mobile/src/', ''));
    }
  }
  assert.deepEqual(
    definitions,
    [],
    `the app must re-export from @zaff-it/shared/money, not define its own:\n  ${definitions.join('\n  ')}`,
  );

  const money = readFileSync(join(root, 'packages/shared/src/money/formatCurrency.ts'), 'utf8');
  assert.match(money, /export function formatINR\(/);
  assert.equal(
    money.match(/export function formatINR\(/g)?.length,
    1,
    'formatINR must be defined exactly once',
  );
});

test('no Intl.NumberFormat currency formatting survives in the app', () => {
  /* Intl produced the right string on web and engine-dependent grouping on
   * Hermes/JSC. The shared formatter replaced it everywhere; this keeps it out. */
  const offenders: string[] = [];
  for (const rel of sourceFiles()) {
    const src = readFileSync(join(root, rel), 'utf8');
    if (!/Intl\.NumberFormat/.test(src)) continue;
    if (/^\s*\*|^\s*\/\//.test(src.split('\n').find((l) => l.includes('Intl.NumberFormat')) ?? ''))
      continue;
    offenders.push(rel.replace('apps/mobile/src/', ''));
  }
  assert.deepEqual(
    offenders,
    [],
    `Intl.NumberFormat currency formatting:\n  ${offenders.join('\n  ')}`,
  );
});

test('the call sites that were wrong now call the shared helper', () => {
  /* Spot-checks with teeth: each of these had a specific wrong output. */
  for (const [rel, needle] of [
    ['apps/mobile/src/components/WelcomeOffersSlider.tsx', 'formatPaise(paise)'],
    ['apps/mobile/src/screens/customer/orders/RatingTipScreen.tsx', 'formatPaise(done.tipPaise)'],
    [
      'apps/mobile/src/screens/customer/orders/invoiceBill.ts',
      'formatPaise(paise, { fixed: true })',
    ],
    ['apps/mobile/src/screens/customer/account/ProScreen.tsx', 'formatPaise(walletCoins * 10)'],
    ['apps/mobile/src/screens/merchant/MerchantStoreScreen.tsx', 'paiseToRupeeInput('],
    ['apps/mobile/src/screens/admin/AdminVaultScreen.tsx', 'formatINR('],
    ['apps/mobile/src/screens/customer/cart/RazorpayCheckoutScreen.tsx', 'formatINR(amountPaise)'],
  ]) {
    const src = readFileSync(join(root, rel), 'utf8');
    assert.ok(src.includes(needle), `${rel} no longer calls ${needle}`);
  }
});

test('the edge functions use their shared formatter, not inline arithmetic', () => {
  /* Deno cannot import the npm workspace, so `supabase/functions/_shared/money.ts`
   * is the one sanctioned copy — see the parity test that keeps it honest. */
  const functionsRoot = join(root, 'supabase/functions');
  const files = execFileSync('git', ['ls-files', 'supabase/functions'], {
    cwd: root,
    encoding: 'utf8',
  })
    .trim()
    .split('\n')
    .filter((f) => /index\.ts$/.test(f));

  const offenders: string[] = [];
  for (const rel of files) {
    const src = readFileSync(join(root, rel), 'utf8');
    for (const m of src.matchAll(/₹\$\{[^}]{0,60}/g))
      offenders.push(`${rel}: ${m[0].slice(0, 60)}`);
    for (const m of src.matchAll(/₹\$\{\(?\w+\s*\/\s*100\)?\.toFixed/g)) {
      offenders.push(`${rel}: ${m[0]}`);
    }
  }
  assert.deepEqual(
    offenders,
    [],
    `edge functions must use inr() from _shared/money.ts:\n  ${offenders.join('\n  ')}\n(functionsRoot: ${functionsRoot})`,
  );
});

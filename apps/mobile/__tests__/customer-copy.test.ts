/**
 * Customer-facing copy hygiene — pins the 2026-12-03 screen audit fixes.
 *
 * The audit found the same class of bug repeated across a dozen screens:
 * engineering vocabulary, version numbers, placeholder tokens and Hinglish
 * leaking into English customer UI. Each case below is a string that shipped
 * to production and was visible on a live route.
 *
 * These are deliberately string-level assertions against the source files. It
 * is a blunt tool, but it fails loudly the moment someone pastes the old copy
 * back, and it costs nothing at runtime.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', 'src');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

/**
 * Every customer-facing source file.
 *
 * This started as a hand-written list of six screens and immediately missed two
 * real leaks — the same string in `i18n/phrases/customer.ts` and a duplicate
 * "Included in Checkout v5" on the Home screen. Walk the tree instead: copy is
 * duplicated across screens and four dictionaries, so a curated list always
 * goes stale.
 */
const SCANNED_DIRS = [
  'screens/customer',
  // Stage 3 moved the home screen's rows, cards and data into the feature
  // folder. This list used to point at `screens/customer/home`, which no
  // longer exists — and `readdirSync` threw, which is the good outcome. If a
  // future move leaves a stale path here, the test must fail rather than
  // quietly scan fewer files and pass.
  'features/home',
  'i18n',
  'components',
];

function customerUiFiles(): string[] {
  const out: string[] = [];
  for (const dir of SCANNED_DIRS) {
    try {
      readdirSync(join(ROOT, dir), { withFileTypes: true });
    } catch {
      throw new Error(
        `customer-copy test: scanned directory "${dir}" does not exist. ` +
          `If the code moved, update SCANNED_DIRS — do not delete the entry.`,
      );
    }
  }
  const walk = (dir: string) => {
    for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(rel);
      else if (/\.tsx?$/.test(entry.name)) out.push(rel);
    }
  };
  for (const dir of SCANNED_DIRS) walk(dir);
  return out;
}

/** Strips block and line comments so a code comment explaining a fix is not a
 *  failure. Line numbers are preserved. */
function withoutComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/[^\n]*/g, (m, p1: string) => p1 + ' '.repeat(m.length - p1.length));
}

test('no backend vocabulary reaches customer copy', () => {
  const banned = [
    'RLS-protected',
    'Supabase Postgres',
    'row-level security',
    'server-side webhook',
    'wallet ledger',
    'Included in Checkout v',
  ];
  const offenders: string[] = [];
  for (const file of customerUiFiles()) {
    const src = withoutComments(read(file));
    for (const phrase of banned) {
      if (src.includes(phrase)) offenders.push(`${file}: "${phrase}"`);
    }
  }
  assert.deepEqual(offenders, []);
});

test('"CURRENT ACTIVE" (ungrammatical) never returns', () => {
  const src = withoutComments(read('screens/customer/account/AccountComplianceScreen.tsx'));
  assert.equal(src.includes('CURRENT ACTIVE'), false);
});

test('the company name is spelled "ZaffmIND" everywhere, never "ZaffMind"', () => {
  /*
   * This test used to assert the opposite — that `ZaffmIND` was the typo — and
   * the founder corrected it on 2026-12-09: the brand is **ZaffmIND**, with the
   * capital IND for "India". The old assertion was protecting a mistake.
   *
   * It also only checked three files. The name appears in eleven, including all
   * four locale dictionaries and the brand footer, so a fix in three would have
   * left the wrong spelling on the login screen the founder was looking at.
   */
  const offending: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!/\.(ts|tsx)$/.test(entry.name)) continue;
      if (readFileSync(full, 'utf8').includes('ZaffMind')) {
        offending.push(full.slice(ROOT.length + 1));
      }
    }
  };
  walk(ROOT);

  assert.deepEqual(
    offending,
    [],
    `these files still spell the company "ZaffMind" — it is "ZaffmIND": ${offending.join(', ')}`,
  );
});

test('guest mode never shows a fake phone number or a destructive account action', () => {
  // The demo address book seeded +91 9876543210 into a Guest's Address screen.
  const address = read('screens/customer/account/AddressBookScreen.tsx');
  assert.equal(
    withoutComments(address).includes('9876543210'),
    false,
    'AddressBookScreen must not seed a placeholder phone',
  );

  // Delete/logout are meaningless without an account, and were shown anyway.
  const account = withoutComments(read('screens/customer/account/AccountComplianceScreen.tsx'));
  for (const marker of ['deleteAccountTitle', 'logoutBtn']) {
    const idx = account.indexOf(marker);
    assert.notEqual(idx, -1, `${marker} disappeared — update this test`);
    const window = account.slice(Math.max(0, idx - 400), idx);
    assert.match(window, /!isGuest/, `${marker} must be guarded by !isGuest`);
  }
});

test('Wallet shows an empty state instead of a blank card', () => {
  /*
   * The string moved when the passbook was extracted out of the 1,019-line wallet
   * screen into `PassbookList` — into the file that now owns all four of its
   * states (loading, failed, empty, rows). Asserted on the owning file, which is
   * the stricter place to assert it: the wallet screen no longer *can* render an
   * empty card, because it does not render the card at all.
   */
  const passbook = read('screens/customer/account/PassbookList.tsx');
  assert.match(passbook, /No transactions yet/);
  // And the screen must still route through the component that owns it.
  const wallet = read('screens/customer/account/WalletScreen.tsx');
  assert.match(wallet, /<PassbookList/);
});

test('the wallet cannot mount a signed-in customer on invented money', () => {
  /*
   * The bug this pins: `useState(isGuest ? 0 : 425)` plus `SEED_LEDGER` meant a
   * customer saw four hundred coins they did not have until the RPC answered.
   * Checked at the source level so a future copy-paste of the old initialiser
   * fails here as well as in `wallet-state.test.ts`.
   */
  /*
   * Scanned *without comments*, deliberately. The old initialiser survives in this
   * file as a comment explaining what was wrong, and a naive text scan flagged the
   * explanation as the bug — which is its own small lesson: a source-scanning test
   * must scan code, not prose about code.
   */
  const wallet = withoutComments(read('screens/customer/account/WalletScreen.tsx'));
  assert.doesNotMatch(
    wallet,
    /useState\(\s*isGuest\s*\?\s*0\s*:\s*425\s*\)/,
    'the wallet must not seed a fabricated balance',
  );
  assert.match(
    wallet,
    /initialWalletState\(/,
    'the balance must come from the tested initial state',
  );
});

test('the tier bar can actually read 0%', () => {
  const wallet = read('screens/customer/account/WalletScreen.tsx');
  // A floor like Math.max(6, …) painted progress at zero coins.
  assert.equal(
    /Math\.max\(\s*[1-9]\d*\s*,\s*Math\.round\(tier\.progress/.test(wallet),
    false,
    'tier progress must not have a non-zero floor',
  );
});

test('English Pro copy carries no Hinglish', () => {
  const pro = withoutComments(read('screens/customer/account/ProScreen.tsx'));
  for (const phrase of ['har dost join', 'Iske baad', 'pehla month', 'Har order pe']) {
    assert.equal(pro.includes(phrase), false, `ProScreen still says "${phrase}"`);
  }
});

test('the Pro button never rests on an ellipsis', () => {
  const pro = read('screens/customer/account/ProScreen.tsx');
  assert.equal(pro.includes("? '…'"), false);
});

test('Zaffy prompt has a real question, not the ZAF placeholder', () => {
  const zaffy = read('screens/customer/support/ZaffyChatScreen.tsx');
  assert.equal(zaffy.includes('my order ZAF'), false);
});

test('localized TextInput applies the Indic face to its placeholder', () => {
  // The ▯▯▯ bug: the placeholder was translated to Devanagari but the input
  // applied no font, so browsers without an Indic face drew boxes.
  const src = read('components/LocalizedText.tsx');
  const inputBlock = src.slice(src.indexOf('export const TextInput'));
  assert.match(inputBlock, /indicFontFamilyFor\(/, 'TextInput must resolve an Indic family');
  assert.match(inputBlock, /style=\{style\}/, 'TextInput must apply the resolved style');
});

test('web placeholder inherits the input font', () => {
  const html = readFileSync(join(ROOT, '..', 'public', 'index.html'), 'utf8');
  assert.match(html, /input::placeholder[\s\S]{0,120}font-family:\s*inherit/);
});

test('a coming-soon tile never says "LIVE"', () => {
  // The Services tile sits under a "Coming Soon" heading. Its note read
  // "LIVE · Repair · Cleaning · Appliance" — the word LIVE next to a
  // direction the customer cannot actually order from yet.
  for (const lang of ['en', 'hi', 'hi-Latn', 'mwr']) {
    const src = read(`i18n/locales/${lang}.ts`);
    const m = src.match(/homeServiceNote:\s*'([^']*)'/);
    assert.ok(m, `${lang} is missing homeServiceNote`);
    assert.equal(/\bLIVE\b/i.test(m![1]), false, `${lang} promises LIVE: "${m![1]}"`);
  }
});

test('the medicine tile does not promise checkout it cannot reach', () => {
  // "Coming to checkout soon" read as a promise about an existing checkout
  // flow; the tile itself is a placeholder that only raises a toast.
  for (const lang of ['en', 'hi', 'hi-Latn', 'mwr']) {
    const src = read(`i18n/locales/${lang}.ts`);
    const m = src.match(/homeMedicineNote:\s*'([^']*)'/);
    assert.ok(m, `${lang} is missing homeMedicineNote`);
    assert.doesNotMatch(m![1], /coming to checkout/i, `${lang} still says "${m![1]}"`);
  }
});

test('the replace-basket modal uses its own button labels', () => {
  /*
   * homeReplaceBasketCancel / Confirm were declared in all four locales and
   * never rendered: the modal fell back to the generic Cancel / Confirm.
   *
   * Pass 14 moved the modal into its own file, so the check follows it there.
   * The modal now receives the strings as a `labels` prop — which means the
   * *screen* is the place that must pass the specific keys, and the modal is the
   * place that must render `labels.cancel` / `labels.confirm` rather than a
   * hardcoded word. Both halves are asserted, because either one alone would let
   * the original bug come back: a screen that passes the generic keys, or a
   * modal that ignores what it was handed.
   */
  const screen = read('screens/customer/home/CustomerHomeScreen.tsx');
  const modal = read('screens/customer/home/ReplaceBasketModal.tsx');

  assert.match(
    screen,
    /cancel: t\.homeReplaceBasketCancel/,
    'the screen must pass the specific cancel key',
  );
  assert.match(
    screen,
    /confirm: t\.homeReplaceBasketConfirm/,
    'the screen must pass the specific confirm key',
  );
  assert.match(modal, /label=\{labels\.cancel\}/, 'the modal must render the label it was given');
  assert.match(modal, /label=\{labels\.confirm\}/);
});

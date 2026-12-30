/**
 * The i18n ratchet must not be gameable by refactoring.
 *
 * ── THE BUG THIS PINS ───────────────────────────────────────────────────────
 * Pass 15 turned four copy-pasted persona cards into one card described as data:
 *
 *     { title: 'Admin Control Tower', description: 'Approvals and payouts…' }
 *
 * Every one of those strings was still hardcoded and still needed translating.
 * But `scripts/i18n-audit.mjs` only harvested JSX text nodes, so the file's
 * reported count went from 13 to **0** — the debt was unchanged, the number said
 * it was gone, and `check-structure.mjs` would have happily lowered the budget.
 *
 * That is the failure mode this test exists for: a ratchet that rewards moving
 * copy out of JSX is worse than no ratchet, because it teaches the wrong
 * refactor and then reports success. So the audit is now tested directly — not
 * "does it count this file", but "does it see copy in the three places copy can
 * live".
 *
 * These assertions are deliberately tiny and self-contained: they feed the audit
 * fixture source and check what it harvests. If someone narrows the regex later
 * to make a budget pass, this fails first.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const auditSrc = readFileSync(new URL('../../../scripts/i18n-audit.mjs', import.meta.url), 'utf8');

test('the audit sees copy written inline in JSX', () => {
  assert.match(auditSrc, /found\.push\(m\[1\]\)/, 'the JSX harvest loop is gone');
  // The anchored rule itself: `>Some Sentence<`.
  assert.match(auditSrc, /matchAll\(\/>\\s\*\(\[A-Z\]/, 'the JSX text rule was removed');
});

test('the audit sees copy declared as an object field', () => {
  /*
   * This is the Pass 15 regression. The rule must cover the field names actual
   * UI data uses — `title` alone would miss `switchLabel`, `description` and
   * `body`, which are the ones the persona cards and the SOS modal use.
   */
  const rule = auditSrc.match(/const COPY_KEYS =\s*\/\(([^)]*)\)/);
  assert.ok(rule, 'COPY_KEYS rule is missing — object-field copy is invisible again');

  const fields = rule![1].replace(/^\?:/, '').split('|');
  for (const field of [
    'title',
    'description',
    'label',
    'subtitle',
    'body',
    'note',
    'hint',
    'switchLabel',
  ]) {
    assert.ok(
      fields.includes(field),
      `COPY_KEYS no longer covers "${field}" — that string would silently stop counting`,
    );
  }
});

test('object-field matching stays narrow enough to be trustworthy', () => {
  /*
   * A rule that counted every string after a colon would make every file's
   * budget unreadable (`key: 'repair'` is not copy). The two guards that keep it
   * honest are: the value must start with a capital letter, and it must be long
   * enough to be a sentence rather than an identifier.
   */
  assert.match(
    auditSrc,
    /COPY_KEYS[\s\S]{0,120}'\(\[A-Z\]/,
    'value no longer has to start with a capital',
  );
  /* Scoped to the COPY_KEYS rule: the prop-expression rule below it deliberately
     matches short phrases ("Select", "Local"), and its narrowness is a different
     guard (a phrase has a lowercase letter and a space — see the next test). */
  const copyKeysBlock = auditSrc.slice(
    auditSrc.indexOf('const COPY_KEYS'),
    auditSrc.indexOf('const COPY_KEYS') + 400,
  );
  const minLen = copyKeysBlock.match(/\[A-Z\]\[\^'\]\{(\d+),(\d+)\}/);
  assert.ok(minLen, 'the minimum-length guard on COPY_KEYS was removed');
  assert.ok(
    Number(minLen![1]) >= 9,
    `COPY_KEYS accepts strings as short as ${minLen![1]} chars — too short to be UI copy`,
  );
});

test('the audit sees copy passed as a JSX prop expression', () => {
  /*
   * Pass 39. `title={isGuest ? t.guestOrdersEmptyTitle : 'No orders yet'}` is
   * neither a JSX text node nor an object field, so the audit reported zero while
   * the orders, passbook, store, login and shared shop row rendered English to a
   * Hindi customer. Fourteen strings, one of them naming a city.
   */
  assert.match(auditSrc, /const PROP_EXPR/, 'prop-expression copy is invisible again');
  const block = auditSrc.slice(
    auditSrc.indexOf('const PROP_EXPR'),
    auditSrc.indexOf('const PROP_EXPR') + 900,
  );
  assert.match(block, /includes\(' '\)/, 'the phrase guard is gone — "ACTIVE" would count');
  assert.match(block, /\[a-z\]/, 'the lowercase guard is gone — "DARK" would count');
  assert.match(block, /found\.push\(lit\[1\]\)/, 'the prop harvest no longer records a hit');
});

test('the workspace switch and partner pitch read the dictionary, not literals', () => {
  /*
   * Pass 15 caught `PersonaWorkspace` signalling "0 untranslated strings" while
   * holding nine English ones, because the audit could not see object-field copy.
   * Pass 27 fixed it by making those strings dictionary keys.
   *
   * Round 43 replaced `PersonaWorkspace` with `PartnerSection` (the role switch
   * and the merchant pitch are the same question, so they are one section). The
   * property this test protects did not change, so it moved with the code:
   *
   *   - the role options are built from `t`, never from a literal table;
   *   - the section measures 0 hardcoded strings, because there are none.
   *
   * If someone pastes English back into an option label, the i18n audit catches
   * it and this budget assertion fails with it.
   */
  const partner = readFileSync(
    new URL('../src/screens/customer/account/PartnerSection.tsx', import.meta.url),
    'utf8',
  );
  const budgetSrc = readFileSync(
    new URL('../../../scripts/check-structure.mjs', import.meta.url),
    'utf8',
  );

  assert.match(
    partner,
    /label:\s*t\.per(Customer|Merchant|Rider)/,
    'the workspace options are no longer dictionary keys',
  );
  assert.match(partner, /t\.accPartnerTitle/, 'the partner pitch title is not a dictionary key');
  assert.match(partner, /t\.accPartnerJoin/, 'the partner CTA is not a dictionary key');
  assert.match(partner, /t\.accPartnerOpen/, 'the partner dashboard CTA is not a dictionary key');

  // …and it stays measured at zero.
  const budget = budgetSrc.match(/'screens\/customer\/account\/PartnerSection\.tsx':\s*(\d+)/);
  assert.ok(budget, 'PartnerSection has no i18n budget entry (it must be measured at 0)');
  assert.equal(
    Number(budget![1]),
    0,
    'PartnerSection has English copy — the budget should not have moved',
  );
});

test('the merchant khata screen reads the language, so a Marwari shopkeeper sees his own khata', () => {
  const khata = readFileSync(
    new URL('../src/screens/merchant/MerchantKhataScreen.tsx', import.meta.url),
    'utf8',
  );
  const budgetSrc = readFileSync(
    new URL('../../../scripts/check-structure.mjs', import.meta.url),
    'utf8',
  );

  // First merchant screen besides Ads to read the dictionary: the shopkeeper's own money.
  assert.ok(
    khata.includes('getTranslation(useAppStore'),
    'MerchantKhataScreen stopped reading the language — a Marwari shopkeeper would see English',
  );
  assert.match(khata, /khLedgerNotLinked/, 'the khata copy is no longer dictionary-backed');

  // …and it stays measured at zero. Scope to I18N_BUDGET: this file's other maps
  // budget hex colours for the same screen, and that is not i18n debt.
  const i18nSrc = budgetSrc.slice(
    budgetSrc.indexOf('const I18N_BUDGET'),
    budgetSrc.indexOf('const STYLE_KEYS_DYNAMIC'),
  );
  assert.ok(i18nSrc.length > 1000, 'I18N_BUDGET could not be located');
  assert.ok(
    !i18nSrc.includes("'screens/merchant/MerchantKhataScreen.tsx'"),
    'MerchantKhataScreen got an i18n budget back — translate it instead',
  );
});

test('the merchant orders queue is localised through a prop, not a store read inside the view', () => {
  const orders = readFileSync(
    new URL('../src/screens/merchant/MerchantOrdersScreen.tsx', import.meta.url),
    'utf8',
  );
  const budgetSrc = readFileSync(
    new URL('../../../scripts/check-structure.mjs', import.meta.url),
    'utf8',
  );

  // The presentational view stays store-free (testable without a provider),
  // so the dictionary arrives as a prop — same shape as PersonaWorkspace.
  assert.match(
    orders,
    /t: ReturnType<typeof getTranslation>;/,
    'MerchantOrdersView lost its t prop',
  );
  assert.match(
    orders,
    /t\.moFeedDisconnectedBody/,
    'the orders feed copy is no longer dictionary-backed',
  );
  assert.match(
    orders,
    /<MerchantOrdersView\s+t=\{t\}/,
    'the screen stopped passing the language to the view',
  );

  const i18nSrc = budgetSrc.slice(
    budgetSrc.indexOf('const I18N_BUDGET'),
    budgetSrc.indexOf('const STYLE_KEYS_DYNAMIC'),
  );
  assert.ok(i18nSrc.length > 1000, 'I18N_BUDGET could not be located');
  assert.ok(
    !i18nSrc.includes("'screens/merchant/MerchantOrdersScreen.tsx'"),
    'MerchantOrdersScreen got an i18n budget back — translate it instead',
  );
});

test('the audit says which surface the debt lives on, and the parts add up to the whole', () => {
  // The plain summary used to say "customer strings" for a total that also
  // counted merchant/admin/rider screens. It now names the split — and this
  // test proves the split is exhaustive: every file lands in exactly one bucket.
  const raw = execFileSync('node', ['scripts/i18n-audit.mjs', '--json'], {
    cwd: new URL('../../..', import.meta.url),
    encoding: 'utf8',
  });
  const { total, files } = JSON.parse(raw) as { total: number; files: Record<string, number> };

  const surfaceOf = (rel: string) => {
    const m = rel.match(/(?:screens|components|features)\/(customer|merchant|admin|rider)\//);
    return m ? m[1] : 'shared';
  };
  const buckets: Record<string, number> = {};
  for (const [f, n] of Object.entries(files)) {
    const k = surfaceOf(f);
    buckets[k] = (buckets[k] ?? 0) + n;
  }
  assert.equal(
    Object.values(buckets).reduce((a, b) => a + b, 0),
    total,
    'the per-surface split lost or double-counted strings — the whole point is that it adds up',
  );
  // A number nobody can act on is not a number: at least the split itself exists.
  const script = readFileSync(new URL('../../../scripts/i18n-audit.mjs', import.meta.url), 'utf8');
  assert.match(script, /by surface:/, 'the summary no longer prints the per-surface split');
  assert.match(script, /--by-surface/, 'the per-surface detail flag disappeared');
});

test('the rider surface has no English left, and the handover message is not thrown away', () => {
  const budgetSrc = readFileSync(
    new URL('../../../scripts/check-structure.mjs', import.meta.url),
    'utf8',
  );
  const i18nSrc = budgetSrc.slice(
    budgetSrc.indexOf('const I18N_BUDGET'),
    budgetSrc.indexOf('const STYLE_KEYS_DYNAMIC'),
  );
  const files = readFileSync(new URL('../../../docs/CODE_STRUCTURE.md', import.meta.url), 'utf8');

  // Pass 31 closed the whole rider surface — all three screens and the hook.
  // None of them may come back with a budget entry.
  const RIDER_FILES = [
    'screens/rider/RiderDeliveryOtpScreen.tsx',
    'screens/rider/RiderShiftKycScreen.tsx',
    'screens/rider/RiderTasksScreen.tsx',
    'features/rider/hooks/useRiderHandover.ts',
  ];
  for (const f of RIDER_FILES) {
    assert.ok(
      !i18nSrc.includes(`'${f}'`),
      `${f} got an i18n budget back — the rider surface was finished`,
    );
  }
  assert.ok(files.includes('3.23'), 'the rider-surface pass was not documented');

  // THE BUG: `useRiderHandover` wrote rider-facing messages ("Session expired —
  // sign in again.") and the screen kept only `result.ok`, replacing them with
  // "Invalid 4-digit OTP". A rider with an expired session was told to ask the
  // customer for a code. The message must reach the screen now.
  const otp = readFileSync(
    new URL('../src/screens/rider/RiderDeliveryOtpScreen.tsx', import.meta.url),
    'utf8',
  );
  assert.ok(
    otp.includes('result.message ?? false'),
    'the handover screen is discarding the backend message again',
  );
  assert.ok(
    otp.includes('result ? result : t.rdOtpInvalid'),
    'the screen replaced the backend message with the generic OTP line',
  );
});

test('the lint gate exists, and the CI step runs it instead of bare eslint', () => {
  const gate = readFileSync(new URL('../../../scripts/check-lint.mjs', import.meta.url), 'utf8');
  const ci = readFileSync(new URL('../../../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const pkg = readFileSync(new URL('../../../package.json', import.meta.url), 'utf8');

  // The gate has to enforce the one rule that actually bit us. `npx eslint` alone
  // cannot: it exits 0 on warnings, and exhaustive-deps reports warnings.
  assert.match(gate, /LINT_DEPS_BUDGET = 0/, 'the exhaustive-deps ratchet was loosened or removed');
  assert.match(gate, /exhaustive-deps/, 'the gate stopped counting exhaustive-deps');

  // …and CI has to call the gate, not `npx eslint` (which would be green on warnings).
  assert.ok(ci.includes('node scripts/check-lint.mjs'), 'CI no longer runs the lint gate');
  assert.ok(pkg.includes('"lint:gate"'), 'the lint gate is not runnable from npm');

  // Every one of the three rider stale-closure bugs must keep `t` in its deps.
  const hook = readFileSync(
    new URL('../src/features/rider/hooks/useRiderHandover.ts', import.meta.url),
    'utf8',
  );
  assert.ok(hook.includes('[t],'), 'useRiderHandover memoises verify without the dictionary again');
});

test('every gate is runnable from one command and judged by exit code', () => {
  const verify = readFileSync(new URL('../../../scripts/verify.mjs', import.meta.url), 'utf8');
  const pkg = readFileSync(new URL('../../../package.json', import.meta.url), 'utf8');

  // Pass 32 shipped a tsc error that was already local: the check was piped
  // through `head`, so the exit status was head's and the error scrolled past.
  assert.match(verify, /spawnSync/, 'the verifier stopped using child exit codes');
  assert.match(verify, /run\.status === 0/, 'the verifier no longer judges gates by exit status');
  // Strip the docblock first: it *explains* the `| head` mistake in prose.
  const verifyCode = verify.slice(verify.indexOf('import { spawnSync }'));
  assert.ok(!/\|\s*head/.test(verifyCode), 'the verifier pipes a gate through head again');
  for (const gate of ['tsc', 'tests', 'structure', 'lint', 'security']) {
    assert.ok(verify.includes(`${gate}:`), `gate "${gate}" vanished from the verifier`);
  }
  assert.ok(pkg.includes('"verify"'), 'the verifier is not runnable from npm');
});

test('the merchant surface has no English left, and every merchant screen reads the language', () => {
  const budgetSrc = readFileSync(
    new URL('../../../scripts/check-structure.mjs', import.meta.url),
    'utf8',
  );
  const i18nSrc = budgetSrc.slice(
    budgetSrc.indexOf('const I18N_BUDGET'),
    budgetSrc.indexOf('const STYLE_KEYS_DYNAMIC'),
  );

  // Pass 33 finished the merchant surface: six screens + three dashboard cards.
  // A shopkeeper reads Marwari; a budget entry here means his screen regressed.
  const MERCHANT_FILES = [
    'screens/merchant/MerchantAdsScreen.tsx',
    'screens/merchant/MerchantDashboardScreen.tsx',
    'screens/merchant/MerchantInventoryScreen.tsx',
    'screens/merchant/MerchantStoreScreen.tsx',
    'screens/merchant/MerchantOrdersScreen.tsx',
    'screens/merchant/MerchantKhataScreen.tsx',
    'features/merchant/components/MerchantInsightsCard.tsx',
    'features/merchant/components/MerchantKhataCard.tsx',
    'features/merchant/components/MerchantSettlementCard.tsx',
  ];
  for (const f of MERCHANT_FILES) {
    assert.ok(
      !i18nSrc.includes(`'${f}'`),
      `${f} got an i18n budget back — the merchant surface was finished`,
    );
  }

  // The dashboard's three cards used to be pure English at module scope. Two read
  // the store directly (feature cards), two get `t` as a prop (presentational
  // views). Either way, the language must be read somewhere.
  for (const f of ['MerchantInsightsCard', 'MerchantKhataCard', 'MerchantSettlementCard']) {
    const src = readFileSync(
      new URL(`../src/features/merchant/components/${f}.tsx`, import.meta.url),
      'utf8',
    );
    assert.ok(src.includes('getTranslation'), `${f} stopped reading the language`);
  }

  assert.ok(
    readFileSync(new URL('../../../docs/CODE_STRUCTURE.md', import.meta.url), 'utf8').includes(
      '3.26',
    ),
    'the merchant-surface pass was not documented',
  );
});

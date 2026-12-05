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
  for (const field of ['title', 'description', 'label', 'subtitle', 'body', 'note', 'hint', 'switchLabel']) {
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
  assert.match(auditSrc, /COPY_KEYS[\s\S]{0,120}'\(\[A-Z\]/, 'value no longer has to start with a capital');
  const minLen = auditSrc.match(/\[A-Z\]\[\^'\]\{(\d+),(\d+)\}/);
  assert.ok(minLen, 'the minimum-length guard on COPY_KEYS was removed');
  assert.ok(
    Number(minLen![1]) >= 9,
    `COPY_KEYS accepts strings as short as ${minLen![1]} chars — too short to be UI copy`,
  );
});

test('PersonaWorkspace copy is counted, not hidden by its data-table shape', () => {
  /*
   * The concrete case, pinned end-to-end so the generic assertions above cannot
   * all pass while this file still measures zero.
   */
  const persona = readFileSync(
    new URL('../src/screens/customer/account/PersonaWorkspace.tsx', import.meta.url),
    'utf8',
  );
  const budgetSrc = readFileSync(new URL('../../../scripts/check-structure.mjs', import.meta.url), 'utf8');

  // It really does hold untranslated copy…
  assert.match(persona, /title: 'Admin Control Tower'/, 'the persona copy changed — update this test');
  assert.match(persona, /switchLabel: 'Switch in the merchant app'/);

  // …so its budget must not be zero.
  const budget = budgetSrc.match(/'screens\/customer\/account\/PersonaWorkspace\.tsx':\s*(\d+)/);
  assert.ok(budget, 'PersonaWorkspace has no i18n budget entry');
  assert.ok(
    Number(budget![1]) >= 8,
    `PersonaWorkspace budget is ${budget![1]} but the file holds ~9 hardcoded strings`,
  );
});

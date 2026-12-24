/**
 * One vocabulary for the quantity stepper, and no English on the pill.
 *
 * Two failures, both visible only to a customer:
 *
 *   1. The same `+` was announced as "Increase Parle-G" on the grid card and
 *      "Add one more Parle-G" on two rails, and the `−` as "Decrease" or
 *      "Reduce". A screen-reader user heard four phrasings for two buttons, and
 *      nothing said which card they were on.
 *   2. The rail card's add pill printed a literal "ADD", so a Hindi or Marwari
 *      customer read English on the one control that rail exists to offer.
 *
 * The rule is a source ratchet rather than a render test because the failure is a
 * *choice of phrase*, and a phrase can only be pinned where it is written.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(import.meta.dirname, '..', 'src');

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return walk(full);
    return /\.tsx?$/.test(entry) ? [full] : [];
  });

const sources = walk(SRC).map((path) => ({ path, text: readFileSync(path, 'utf8') }));
/* The dictionary is where a retired phrase is *defined*; only its use is banned. */
const usage = sources.filter(({ path }) => !path.includes('/i18n/phrases/'));
/* The cards, which is where both failures were: the grid card and the rail card. */
const cards = sources.filter(({ path }) => /features\/home\/components\/\w*Card\.tsx$/.test(path));

const rel = (path: string) => path.slice(SRC.length + 1);

test('the stepper has one vocabulary: Increase and Decrease', () => {
  /* Both retired phrases, in the dictionary of a phrase nobody may ask for again. */
  const banned = ["'Add one more {x0}'", "'Reduce {x0}'"];
  const offenders = usage
    .filter(({ text }) => banned.some((phrase) => text.includes(phrase)))
    .map(({ path }) => rel(path));
  assert.deepEqual(offenders, [], 'use Increase {x0} / Decrease {x0} instead');
});

test('the add pill is translated, never a typed "ADD"', () => {
  /* `ADD` as a whole string literal in JSX text or in a label. `addBtn` is the
   * dictionary key; the grid card and the rail card must read the same one. */
  const offenders = cards
    .filter(({ text }) => /^\s*ADD\s*$/m.test(text) || />\s*ADD\s*</.test(text))
    .map(({ path }) => rel(path));
  assert.deepEqual(offenders, [], 'read the label from getTranslation(language).addBtn');
});

/*
 * The card container is named "{name}, {price}" and must not also be a button.
 *
 * Every product card holds the add control (and a stepper once in the basket), so
 * a role on the container is a button inside a button: invalid HTML on the web and
 * one giant announcement instead of the actions that exist. The signature below is
 * the container specifically — the controls keep their own roles.
 */
test('no product card announces its whole tile as a button', () => {
  const offenders = cards
    .filter(({ text }) =>
      /accessibilityRole="button"\s*\n\s*accessibilityLabel=\{translateTemplate\('\{x0\}, \{x1\}'/.test(
        text,
      ),
    )
    .map(({ path }) => rel(path));
  assert.deepEqual(offenders, [], 'the tile opens the product; its controls are the buttons');
});

/*
 * The add label is one phrase, not two glued together.
 *
 * `"{addBtn} {name}"` reads "Add Parle-G" in English and "जोड़ें Parle-G" in Hindi —
 * the verb in front of the noun, because the two halves are concatenated in the
 * wrong order for the language. The dictionary entry `Add {x0}` is "{x0} जोड़ें",
 * which is the order Hindi wants, so every card asks for that phrase and the
 * visible pill keeps its own short label.
 */
test('the add label is one translatable phrase, not two glued halves', () => {
  const offenders = cards
    .filter(({ text }) =>
      /translateTemplate\('\{x0\} \{x1\}'[\s\S]{0,120}?(addLabel|t\.addBtn)/.test(text),
    )
    .map(({ path }) => rel(path));
  assert.deepEqual(offenders, [], "use translateTemplate('Add {x0}')");
});

test('the ratchet is not vacuous: it can see the cards it governs', () => {
  const names = cards.map(({ path }) => rel(path));
  assert.ok(names.length >= 2, `expected both product cards, saw ${names.join(', ')}`);

  const stepper = sources.find(({ path }) => /components\/ProductCard\.tsx$/.test(path));
  assert.ok(stepper, 'the grid card must be in the scan');
  assert.match(stepper.text, /'Increase \{x0\}'/, 'the rule the other cards copy');
});

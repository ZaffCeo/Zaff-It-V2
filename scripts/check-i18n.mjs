#!/usr/bin/env node
/**
 * Whole-UI language coverage.
 *
 * The app renders professional English and `LocalizedText` looks each string up in
 * the phrase catalog (`apps/mobile/src/i18n/phrases/*`). A string with no entry
 * silently stays English — which is exactly the bug a customer reports as "poora
 * UI translate nahi hua". Nothing in the build fails when that happens, so this
 * check fails instead.
 *
 * What counts as copy:
 *   - JSX text nodes with at least two letters
 *   - the props that reach the screen: placeholder, label, title, subtitle,
 *     message, heading, accessibilityLabel, cta*, confirm/cancel labels
 *
 * What does not: single lowercase tokens (style-ish), URLs, pure numbers, SCREAMING
 * identifiers (`enable_dark_store`), and the entries in ALLOWED (proper nouns and
 * sample values that must not move between languages).
 *
 * Ratchet: `scripts/i18n-baseline.json` holds the strings still untranslated. New
 * copy fails the check; fixing copy fails it too, until the baseline is updated
 * with `--update`, so the list can only get shorter on purpose.
 *
 *   node scripts/check-i18n.mjs            # verify
 *   node scripts/check-i18n.mjs --update   # rewrite the baseline after translating
 *   node scripts/check-i18n.mjs --list     # print every missing string with a location
 */
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

const ROOT = 'apps/mobile/src';
const CATALOG_DIR = 'apps/mobile/src/i18n/phrases';
const BASELINE = 'scripts/i18n-baseline.json';
const SKIP_DIRS = new Set(['__tests__', 'assets', 'variants']);

/** Proper nouns, place names and sample values that must keep their Latin form. */
const ALLOWED = new Set([
  'Makrana',
  'Makrana · Borawar',
  '08ABCDE1234F1Z5',
  'enable_dark_store',
  'enable_p1_verticals',
  'ZYNDICATE LABS LLP',
  'ZaffmIND Technology',
  'Zaff Pro',
  'Zaffy AI',
  'ZAFF-IT',
]);

const PROPS = new Set([
  'placeholder',
  'label',
  'title',
  'subtitle',
  'message',
  'heading',
  'accessibilityLabel',
  'cta',
  'ctaLabel',
  'emptyText',
  'hint',
  'description',
  'buttonLabel',
  'confirmLabel',
  'cancelLabel',
]);

const decode = (value) =>
  value
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'");

const normalise = (value) => decode(value).replace(/\s+/g, ' ').trim();

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      if (!SKIP_DIRS.has(entry)) walk(path, out);
      continue;
    }
    if (/\.tsx$/.test(entry) && !/\.test\./.test(entry)) out.push(path);
  }
  return out;
}

/** Every source string the catalog can answer, from both table shapes it uses. */
function catalogKeys() {
  const keys = new Set();
  for (const file of readdirSync(CATALOG_DIR).filter((f) => f.endsWith('.ts'))) {
    const path = join(CATALOG_DIR, file);
    const sf = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
    const visit = (node) => {
      if (
        ts.isPropertyAssignment(node) &&
        (ts.isStringLiteral(node.name) || ts.isIdentifier(node.name)) &&
        ts.isObjectLiteralExpression(node.initializer)
      ) {
        keys.add(normalise(node.name.text));
      }
      // `rows: Row[]` tuples — [source, hi, hinglish, marwari]
      if (
        ts.isArrayLiteralExpression(node) &&
        node.elements.length === 4 &&
        node.elements.every((element) => ts.isStringLiteral(element))
      ) {
        keys.add(normalise(node.elements[0].text));
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return keys;
}

/** Templates live in `phrases/index.ts` as sentences with `{named}` slots. */
function templateCount() {
  const src = readFileSync(join(CATALOG_DIR, 'index.ts'), 'utf8');
  const start = src.indexOf('const TEMPLATES');
  const end = src.indexOf('export function translateTemplate');
  const block = src.slice(start, end);
  return (block.match(/^\s*'\{/gm) ?? []).length;
}

function looksLikeCopy(value) {
  if (ALLOWED.has(value)) return false;
  if (!/[A-Za-z]{2}/.test(value)) return false;
  if (/^[a-z][a-z-]*$/.test(value)) return false; // single lowercase token
  if (/^(https?:|\/\/|\/)/.test(value)) return false;
  if (/^[\d\s.,₹%:(){}+-]+$/.test(value)) return false;
  if (!/\s/.test(value) && value.replace(/[^A-Za-z]/g, '').length < 7) return false;
  return true;
}

const keys = catalogKeys();
const missing = new Map();

for (const file of walk(ROOT)) {
  const source = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const record = (raw, node) => {
    const value = normalise(raw);
    if (!value || keys.has(value) || !looksLikeCopy(value)) return;
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart());
    if (!missing.has(value)) missing.set(value, []);
    missing.get(value).push(`${relative(ROOT, file)}:${line + 1}`);
  };
  const visit = (node) => {
    if (ts.isJsxAttribute(node) && node.initializer) {
      const name = node.name.getText();
      if (PROPS.has(name) && ts.isStringLiteral(node.initializer))
        record(node.initializer.text, node);
    }
    if (ts.isJsxText(node)) {
      const value = node.text.replace(/\s+/g, ' ').trim();
      if (value && /[A-Za-z]{2}/.test(value)) record(value, node);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

const found = [...missing.keys()].sort();
const totalSites = [...missing.values()].reduce((sum, list) => sum + list.length, 0);
const args = new Set(process.argv.slice(2));

if (args.has('--list')) {
  for (const value of found) console.log(`${missing.get(value)[0]}\t${value}`);
}

if (args.has('--update')) {
  writeFileSync(BASELINE, `${JSON.stringify(found, null, 2)}\n`);
  console.log(
    `i18n: baseline written — ${found.length} strings still English (${totalSites} sites)`,
  );
  process.exit(0);
}

const baseline = existsSync(BASELINE)
  ? new Set(JSON.parse(readFileSync(BASELINE, 'utf8')))
  : new Set();
const added = found.filter((value) => !baseline.has(value));
const fixed = [...baseline].filter((value) => !missing.has(value));

console.log(
  `i18n-coverage: ${keys.size} catalog strings, ${templateCount()} templates · ` +
    `${found.length} still English (baseline ${baseline.size}, ${totalSites} sites)`,
);

if (added.length) {
  console.error(`\n✖ ${added.length} new English string(s) with no translation:`);
  for (const value of added) console.error(`  ${missing.get(value)[0]}  ${value}`);
  console.error('\nAdd them to apps/mobile/src/i18n/phrases/ (hi, hi-Latn, mwr) and re-run.');
  process.exit(1);
}

if (fixed.length) {
  console.error(
    `\n✖ ${fixed.length} string(s) in the baseline are now translated — run ` +
      '`node scripts/check-i18n.mjs --update` so the ratchet records the gain:',
  );
  for (const value of fixed) console.error(`  ${value}`);
  process.exit(1);
}

console.log('i18n-coverage: OK — no new untranslated copy');

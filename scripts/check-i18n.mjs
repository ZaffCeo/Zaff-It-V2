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

/**
 * Template keys from `phrases/catalog.ts` (`PHRASE_TEMPLATES`), for
 * `translateTemplate`. The data lives there since the per-language split; the
 * runtime only reads generated bundles, so the templates themselves have to be
 * found in the catalogue.
 */
function templateKeys() {
  const path = join(CATALOG_DIR, 'catalog.ts');
  const sf = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
  const found = new Set();
  const visit = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      node.name.getText() === 'PHRASE_TEMPLATES' &&
      node.initializer
    ) {
      for (const prop of node.initializer.properties ?? []) {
        // Identifier keys count too: Prettier drops the quotes from `'Arriving'`
        // on save, and a template that is written one way and prettified another
        // must not read as untranslated.
        if (
          ts.isPropertyAssignment(prop) &&
          (ts.isStringLiteral(prop.name) || ts.isIdentifier(prop.name))
        )
          found.add(normalise(prop.name.text));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

/**
 * How many templates the catalogue carries.
 *
 * Read through the same AST pass as `templateKeys()` rather than by regex: the
 * earlier version sliced the source between two markers, which returned 0 the
 * moment the table moved to another file — a coverage report that is quietly
 * wrong is worse than no count.
 */
function templateCount() {
  return templateKeys().size;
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
const templates = templateKeys();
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
  /**
   * A template literal's fixed words, with each hole named:
   * `Add ${item.name} to cart` → "Add {x0} to cart".
   *
   * The named form is also the catalog key, so `translateTemplate` can answer it
   * without guessing where a value starts and stops.
   */
  const templateWords = (node) => {
    if (!ts.isTemplateExpression(node)) return null;
    const parts = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)];
    const joined = parts
      .map((part, i) => (i === 0 ? part : `{x${i - 1}}${part}`))
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
    if (!/\s/.test(joined)) return null; // ids, transforms, style keys
    return /[A-Za-z]{3,}/.test(joined) ? joined : null;
  };

  const visit = (node) => {
    if (ts.isJsxAttribute(node) && node.initializer) {
      const name = node.name.getText();
      if (PROPS.has(name) && ts.isStringLiteral(node.initializer))
        record(node.initializer.text, node);
      /*
       * Screen-reader labels are copy too: `Add ${item.name} to cart` was announced
       * in English on a Hindi screen, because a template attribute never reaches the
       * catalog. The fixed words are checked; the interpolated value is not.
       */
      if (PROPS.has(name) && ts.isJsxExpression(node.initializer) && node.initializer.expression) {
        const words = templateWords(node.initializer.expression);
        if (words) record(words, node);
      }
    }
    if (ts.isJsxText(node)) {
      const value = node.text.replace(/\s+/g, ' ').trim();
      if (value && /[A-Za-z]{2}/.test(value)) record(value, node);
    }
    // `{"...text {x0}..."}` rendered as a child (not an attribute, not an id)
    if (
      ts.isJsxExpression(node) &&
      node.expression &&
      node.parent &&
      (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))
    ) {
      const words = templateWords(node.expression);
      if (words) record(words, node);
    }
    /*
     * Native dialogs and share sheets never pass through LocalizedText, so their
     * strings stayed English through every earlier pass — and they are the copy a
     * customer is forced to read.
     */
    /*
     * A `translateTemplate` call already routes through the catalog, so its first
     * argument is checked against the template table instead of being skipped — an
     * entry that was never written would silently fall back to English.
     */
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const callee = node.expression.text;
      if ((callee === 'translateTemplate' || callee === 'translateText') && node.arguments[0]) {
        const arg = node.arguments[0];
        if (ts.isStringLiteral(arg)) {
          const value = normalise(arg.text);
          const known = callee === 'translateText' ? keys.has(value) : templates.has(value);
          if (!known && value.length > 2 && /[A-Za-z]{3,}/.test(value.replace(/\{\w+\}/g, ' '))) {
            const { line } = sf.getLineAndCharacterOfPosition(node.getStart());
            if (!missing.has(value)) missing.set(value, []);
            missing.get(value).push(`${relative(ROOT, file)}:${line + 1}`);
          }
        }
      }
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const callee = `${node.expression.expression.getText()}.${node.expression.name.getText()}`;
      if (callee === 'Alert.alert' || callee === 'Share.share') {
        for (const arg of node.arguments) {
          if (ts.isStringLiteral(arg) && arg.text.length > 2) record(arg.text, arg);
          if (ts.isObjectLiteralExpression(arg)) {
            for (const prop of arg.properties) {
              if (ts.isPropertyAssignment(prop) && ts.isStringLiteral(prop.initializer)) {
                if (prop.initializer.text.length > 2) record(prop.initializer.text, prop);
              }
            }
          }
        }
      }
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

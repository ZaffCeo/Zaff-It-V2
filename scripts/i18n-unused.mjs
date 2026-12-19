#!/usr/bin/env node
/**
 * Dictionary keys nobody reads.
 *
 * ## Why this exists
 *
 * The locale dictionary is 1662 keys × 4 languages and it is part of what a session
 * downloads. While measuring the per-language budget it turned out **203 of them (12 %)
 * are never referenced anywhere in `apps/mobile/src`** — strings left behind when the
 * screen that used them was rewritten: an onboarding tagline replaced by a hero, an OTP
 * placeholder replaced, a basket-dialog label replaced by a sheet. Each one is dead weight
 * in four files, and nothing was counting them.
 *
 * So this is a **ratchet, not a cleanup**: it does not demand the 203 disappear today, it
 * demands the number does not grow. Deleting them safely is its own change (a key can be
 * reached through `t[labelKey]` with the key held in data, which this scan can see because
 * it searches for the identifier as text everywhere — but a key composed by string
 * concatenation it cannot).
 *
 * ## How it decides
 *
 * A key counts as used if its identifier appears anywhere under `apps/mobile/src` outside
 * `i18n/locales/` and `i18n/types.ts` — as `t.someKey`, as `'someKey'` in a lookup table,
 * or in a comment. Deliberately generous: a false "used" costs nothing, a false "unused"
 * deletes copy that is on screen.
 *
 *   node scripts/i18n-unused.mjs            # report
 *   node scripts/i18n-unused.mjs --json     # machine output
 *   node scripts/i18n-unused.mjs --check    # exit 1 if the count grew past the baseline
 *   node scripts/i18n-unused.mjs --write-baseline
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const SRC = join(ROOT, 'apps', 'mobile', 'src');
const SPELLINGS = join(SRC, 'i18n', 'locales', 'en.ts');
const BASELINE = join(ROOT, 'scripts', 'i18n-unused-baseline.json');

/** `i18n/locales/**` and `i18n/types.ts` define the keys; they never use them. */
const isDefinitionFile = (file) => {
  const rel = relative(SRC, file).split(sep).join('/');
  return rel.startsWith('i18n/locales/') || rel === 'i18n/types.ts';
};

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      out.push(...(await walk(full)));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

/** Every key the dictionary declares, in declaration order. */
export async function dictionaryKeys() {
  const source = await readFile(SPELLINGS, 'utf8');
  return [...source.matchAll(/^ {2}([A-Za-z0-9_]+):/gm)].map((m) => m[1]);
}

/** The keys nothing under `src` mentions. */
export async function unusedKeys() {
  const keys = await dictionaryKeys();
  const files = (await walk(SRC)).filter((f) => !isDefinitionFile(f));
  const sources = await Promise.all(files.map((f) => readFile(f, 'utf8')));
  const blob = sources.join('\n');
  return keys.filter((key) => !new RegExp(`\\b${key}\\b`).test(blob));
}

const main = async () => {
  const argv = new Set(process.argv.slice(2));
  const unused = await unusedKeys();

  if (argv.has('--write-baseline')) {
    await writeFile(
      BASELINE,
      `${JSON.stringify({ count: unused.length, keys: unused.sort() }, null, 2)}\n`,
    );
    console.log(`i18n-unused: baseline written — ${unused.length} unused keys`);
    return 0;
  }

  if (argv.has('--json')) {
    console.log(JSON.stringify({ unused, count: unused.length }, null, 2));
    return 0;
  }

  if (!argv.has('--check')) {
    console.log(`i18n-unused: ${unused.length} dictionary keys are never referenced in src`);
    for (const key of unused.slice(0, 20)) console.log(`  • ${key}`);
    if (unused.length > 20) console.log(`  … and ${unused.length - 20} more`);
    console.log('  run with --json for the full list');
    return 0;
  }

  let baseline;
  try {
    baseline = JSON.parse(await readFile(BASELINE, 'utf8'));
  } catch {
    console.error('i18n-unused: no baseline — run `node scripts/i18n-unused.mjs --write-baseline`');
    return 1;
  }
  const allowed = new Set(baseline.keys ?? []);
  const added = unused.filter((key) => !allowed.has(key));
  if (added.length > 0) {
    console.error(
      `i18n-unused: FAIL — ${added.length} new unused key(s). Delete the string, or use it:\n` +
        added.map((k) => `  • ${k}`).join('\n'),
    );
    return 1;
  }
  const pruned = [...allowed].filter((key) => !unused.includes(key)).length;
  console.log(
    `i18n-unused: OK — ${unused.length} unused (baseline ${allowed.size})` +
      (pruned > 0
        ? ` · ${pruned} baseline key(s) are used again — good, the baseline can shrink`
        : ''),
  );
  return 0;
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = await main();
}

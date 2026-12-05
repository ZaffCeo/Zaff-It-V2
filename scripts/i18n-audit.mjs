#!/usr/bin/env node
/**
 * i18n audit — how much customer-facing copy is still hardcoded.
 *
 * ── WHY A SCRIPT AND NOT A TEST ────────────────────────────────────────────
 * The number is a ratchet, not a pass/fail: 62 files carry roughly 400 hardcoded
 * strings, and a check that fails on all of them on day one gets deleted instead of
 * fixed (the same reasoning as structure rule 10 for colours). This tool measures
 * the debt, `check-structure.mjs` enforces that it does not grow, and
 * `--json` lets CI diff it per file.
 *
 * It is deliberately heuristic: a JSX text node or attribute that starts with a
 * capital letter and contains a space, and is not already a `t.` reference. That
 * over-reports slightly (an English-only legal string shows up too), which is the
 * safe direction for a ratchet — under-reporting lets copy slip through.
 *
 * Usage:
 *   node scripts/i18n-audit.mjs            # summary + worst files
 *   node scripts/i18n-audit.mjs --json     # per-file counts, for the gate
 *   node scripts/i18n-audit.mjs --file X   # every string in one file
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = 'apps/mobile/src';
const args = process.argv.slice(2);
const asJson = args.includes('--json');
const oneFile = args.includes('--file') ? args[args.indexOf('--file') + 1] : null;

/** Files that are not customer-facing UI, or that are generated. */
const SKIP = [/\.d\.ts$/, /types\.ts$/, /i18n\//, /\.test\./, /__tests__/];

const walk = (dir, out = []) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(name) && !SKIP.some((re) => re.test(p))) out.push(p);
  }
  return out;
};

/**
 * Strings a user can read: JSX text, accessibility labels, and placeholders.
 * Already-translated values (`{t.foo}`) are expressions, not string nodes, so they
 * are naturally excluded.
 */
const harvest = (src) => {
  const found = [];
  for (const m of src.matchAll(/>\s*([A-Z][a-z][a-zA-Z0-9'’,.!?& ]{7,70}?)\s*</g)) {
    found.push(m[1].trim());
  }
  for (const m of src.matchAll(/accessibilityLabel="([A-Z][^"]{7,70})"/g)) found.push(m[1]);
  for (const m of src.matchAll(/placeholder="([A-Z][^"]{7,70})"/g)) found.push(m[1]);

  /*
   * Copy declared as an object field, not inline JSX:
   *   { title: 'Admin Control Tower', description: 'Approvals and payouts' }
   *
   * ── WHY THIS CASE EXISTS (pass 15) ──────────────────────────────────────
   * The four persona cards were four copies of markup; they became one card
   * described as data and rendered in a loop. Every string was still hardcoded,
   * but the audit's JSX-node rule could not see any of them — the file's count
   * went to *zero* while the debt had not changed. A ratchet that rewards moving
   * copy out of JSX into a table is worse than no ratchet: it teaches exactly the
   * wrong refactor. Only keys that actually carry UI copy are matched, and only
   * when the value reads like a sentence, so `key: 'repair'` stays out.
   */
  const COPY_KEYS =
    /(?:title|description|desc|label|subtitle|body|note|hint|switchLabel|cta|heading|message):\s*'([A-Z][^']{9,90})'/g;
  for (const m of src.matchAll(COPY_KEYS)) found.push(m[1]);
  // A bare capitalised sentence is not proof of UI copy; drop obvious code.
  return [...new Set(found)].filter(
    (s) => !/^(React|View|Text|Pressable|Image|Modal|ScrollView)\b/.test(s),
  );
};

const files = walk(ROOT);
const perFile = {};
let total = 0;
for (const f of files) {
  const hits = harvest(readFileSync(f, 'utf8'));
  if (hits.length) {
    const rel = relative(ROOT, f);
    perFile[rel] = hits.length;
    total += hits.length;
    if (oneFile && rel.includes(oneFile)) {
      console.log(`\n${rel} — ${hits.length} strings\n`);
      for (const s of hits) console.log('  •', s);
    }
  }
}

if (asJson) {
  console.log(JSON.stringify({ total, files: perFile }, null, 2));
} else if (!oneFile) {
  const worst = Object.entries(perFile).sort((a, b) => b[1] - a[1]);
  console.log(`i18n-audit: ${total} hardcoded customer strings in ${worst.length} files`);
  console.log('\nworst offenders:');
  for (const [f, n] of worst.slice(0, 10)) console.log(`  ${String(n).padStart(3)}  ${f}`);
  console.log('\nrun with --file <name> to list one file, --json for CI');
}

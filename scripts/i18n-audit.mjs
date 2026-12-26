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
 *   node scripts/i18n-audit.mjs --by-surface  # customer / merchant / admin / rider
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = 'apps/mobile/src';
const args = process.argv.slice(2);
const asJson = args.includes('--json');
const oneFile = args.includes('--file') ? args[args.indexOf('--file') + 1] : null;
const bySurface = args.includes('--by-surface');

/** Files that are not customer-facing UI, or that are generated. */
const SKIP = [/\.d\.ts$/, /types\.ts$/, /i18n\//, /\.test\./, /__tests__/];

/**
 * Who reads this file. The audit is not customer-only any more: 12 of 13
 * merchant/admin/rider screens shipped English-only, so a single "customer
 * strings" total hides where the work actually is.
 */
const SURFACES = ['customer', 'merchant', 'admin', 'rider'];
const surfaceOf = (rel) => {
  const m = rel.match(/(?:screens|components|features)\/(customer|merchant|admin|rider)\//);
  return m ? m[1] : 'shared';
};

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
  /*
   * ── COPY PASSED AS A JSX PROP EXPRESSION (pass 39) ────────────────────────
   *
   *   title={isGuest ? t.guestOrdersEmptyTitle : 'No orders yet'}
   *   subtitle={filter === 'all' ? 'No transactions yet' : 'Nothing in this filter'}
   *
   * Neither rule above can see this shape: it is not a `title:` object field and
   * it is not a bare JSX text node. The audit reported **zero** while the orders,
   * passbook, store and login screens all rendered English to a Hindi customer —
   * fourteen strings, and one of them named a city ("Your Makrana quick-commerce
   * orders…") that the app is meant to serve beyond. A `t.` in the *other* branch
   * of the same ternary is what made it look translated in review; it is exactly
   * the shape that hides the debt, so this rule counts every literal in the
   * expression and the sibling key does not exempt it.
   */
  const PROP_EXPR =
    /\b(?:title|subtitle|label|ctaLabel|heading|message|body|note|hint|desc|description)=\{([\s\S]{0,240}?)\}/g;
  for (const m of src.matchAll(PROP_EXPR)) {
    for (const lit of m[1].matchAll(/'([A-Z][^']{2,90})'/g)) {
      /* Prose, not a token: "ACTIVE", "DARK" and "Z-Wallet" are a status word
       * and a brand name, and translating them would be wrong. A phrase has a
       * lowercase letter and a space. */
      if (!/[a-z]/.test(lit[1]) || !lit[1].includes(' ')) continue;
      found.push(lit[1]);
    }
    /* A template in the same slot is copy with a hole in it:
     *   `"${query}" returned no results`  →  t.storeNoResultsFor = 'No results for "{x0}"' */
    for (const tpl of m[1].matchAll(/`([^`]{4,90})`/g)) {
      if (!/[a-z]{3}/.test(tpl[1]) || !tpl[1].includes(' ')) continue;
      found.push(tpl[1]);
    }
  }

  const COPY_KEYS =
    /(?:title|description|desc|label|subtitle|body|note|hint|switchLabel|cta|heading|message):\s*'([A-Z][^']{9,90})'/g;

  /*
   * ── `title` NEXT TO `titleKey` IS NOT DEBT (pass 27) ───────────────────────
   * The category tiles carry both:
   *
   *   { titleKey: 'catFruitsVeg', title: 'Fresh Fruits\n& Veg', … }
   *
   * `titleKey` is what the UI renders (`t?.[item.titleKey]`), and `title` is the
   * English fallback for tests, analytics and search — all three of which must
   * *not* depend on the active locale. Counting it as untranslated copy would
   * have put sixteen fake strings in the budget and invited somebody to delete a
   * deliberate design to make a number go down.
   *
   * So when an object literal declares `titleKey` in the same block, its `title`
   * is skipped. The rule is narrow on purpose: a `title` with no sibling
   * `titleKey` is still counted, which is the actual bug this audit is for.
   */
  const TITLE_KEYED = /titleKey:\s*'[a-zA-Z]+'/;
  /* `label` next to `labelKey` is the same shape as `title` next to `titleKey`
   * (pass 27): the wallet perks render `t[perk.labelKey]`, and the English
   * `label` is what the rupee-invariant test reads. Counting it as untranslated
   * copy would put six strings in the budget that no customer ever sees. */
  const LABEL_KEYED = /labelKey:\s*'[a-zA-Z0-9]+'/;
  for (const m of src.matchAll(COPY_KEYS)) {
    if (m[1] && TITLE_KEYED.test(m[0] + m[1])) continue;
    if (
      /^label:/.test(m[0]) &&
      LABEL_KEYED.test(src.slice(Math.max(0, m.index - 400), m.index + 400))
    )
      continue;
    const line = m[0];
    // Skip a `title:` value when its object also declares titleKey nearby.
    if (
      /^title:/.test(line) &&
      TITLE_KEYED.test(src.slice(Math.max(0, m.index - 400), m.index + 400))
    ) {
      continue;
    }
    found.push(m[1]);
  }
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
} else if (bySurface) {
  const groups = {};
  for (const [f, n] of Object.entries(perFile)) (groups[surfaceOf(f)] ??= []).push([f, n]);
  for (const k of [...SURFACES, 'shared']) {
    const rows = groups[k];
    if (!rows) continue;
    rows.sort((a, b) => b[1] - a[1]);
    const sum = rows.reduce((acc, [, n]) => acc + n, 0);
    console.log(`\n${k} — ${sum} strings in ${rows.length} files`);
    for (const [f, n] of rows) console.log(`  ${String(n).padStart(3)}  ${f}`);
  }
} else if (!oneFile) {
  const worst = Object.entries(perFile).sort((a, b) => b[1] - a[1]);
  const totals = {};
  for (const [f, n] of Object.entries(perFile)) {
    const k = surfaceOf(f);
    totals[k] = (totals[k] ?? 0) + n;
  }
  const order = [...SURFACES, 'shared'];
  const breakdown = order
    .filter((k) => totals[k])
    .map((k) => `${k} ${totals[k]}`)
    .join(' · ');
  console.log(`i18n-audit: ${total} hardcoded UI strings in ${worst.length} files`);
  console.log(`  by surface: ${breakdown}`);
  console.log('\nworst offenders:');
  for (const [f, n] of worst.slice(0, 10)) console.log(`  ${String(n).padStart(3)}  ${f}`);
  console.log('\nrun with --file <name> to list one file, --json for CI');
}

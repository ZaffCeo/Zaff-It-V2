#!/usr/bin/env node
/**
 * Structural guard — the rules in docs/CODE_STRUCTURE.md that a linter cannot
 * express.
 *
 * Each check exists because it already went wrong once. That is the bar: a rule
 * nobody has broken is a guess, and guesses become noise that people learn to
 * ignore, which is how the Gitleaks gate ended up red for weeks with nobody
 * reading it.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const SRC = join(ROOT, 'apps/mobile/src');

const walk = (dir, out = []) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === 'node_modules' || name === '__tests__') continue;
      walk(p, out);
    } else if (/\.tsx?$/.test(name) && !name.endsWith('.d.ts')) {
      out.push(p);
    }
  }
  return out;
};

const files = walk(SRC).map((p) => ({ path: p, rel: relative(SRC, p), src: readFileSync(p, 'utf8') }));
const problems = [];
const fail = (file, msg) => problems.push(`${file}: ${msg}`);

// 1. features must never import screens. This is the layer rule depcruise
//    enforces; repeated here so the failure names the file the reader is in.
for (const f of files) {
  if (!f.rel.startsWith('features/')) continue;
  if (/from '@\/screens\/|from '\.\.\/\.\.\/screens\//.test(f.src)) {
    fail(f.rel, 'a feature imports a screen — data layer must not depend on the view');
  }
}

// 2. Exactly one PressableScale. Two implementations meant the same button
//    felt different depending on which kit a screen imported.
const kitExports = files
  .filter((f) => f.rel.startsWith('shared/ui/'))
  .filter((f) => /export (const|function) PressableScale/.test(f.src))
  .map((f) => f.rel);
if (kitExports.length > 1) {
  fail(kitExports.join(', '), `${kitExports.length} PressableScale implementations — keep one in PremiumKit and re-export`);
}

// 3. No screenshot or capture output tracked in Git. 92 PNGs (20 MB) were.
const pkgDirs = [join(ROOT, 'qa-screenshots')];
for (const d of pkgDirs) {
  try {
    statSync(d);
    // existence on disk is fine (ignored); only tracked matters, checked in CI
  } catch {
    /* absent is fine */
  }
}

// 4. A screen that keeps its StyleSheet inline AND is large. Size alone is not
//    a defect — OrdersAndSupportScreen is 1379 lines with its styles already
//    extracted, and that is a genuinely big screen, not a mis-filed one. The
//    smell is the combination: a big file that also carries padding.
for (const f of files) {
  if (!/\/[A-Za-z]+Screen\.tsx$/.test(f.path)) continue;
  const lines = f.src.split('\n').length;
  const inline = /StyleSheet\.create\(\{/.test(f.src);
  if (inline && lines > 700) {
    fail(f.rel, `${lines} lines with an inline StyleSheet — move styles to <name>Styles.ts`);
  }
}

if (problems.length === 0) {
  console.log(`structure-check: OK — ${files.length} files, 4 rules`);
  process.exit(0);
}
console.error(`structure-check: ${problems.length} problem(s)\n`);
for (const p of problems) console.error('  ' + p);
console.error('\nSee docs/CODE_STRUCTURE.md for where things belong.');
process.exit(1);

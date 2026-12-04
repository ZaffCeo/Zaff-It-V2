#!/usr/bin/env node
/**
 * verify-export — prove the committed web export belongs to this source tree.
 *
 * ## Why this exists
 *
 * `apps/mobile/dist` is tracked in Git because the Cloudflare Worker serves it
 * as static assets and the Worker's dashboard build has no build command we can
 * see or trust. That trades one failure mode (a deploy with no assets, which is
 * what produced the live 500 / white screen) for another: a `dist/` that no
 * longer matches `src/`. Shipping stale assets is worse than a 500, because the
 * app loads and silently runs old code.
 *
 * This script is the guard. Two independent checks, both cheap:
 *
 *   1. **Shape.** index.html exists, has a `#root` mount point, and references
 *      bundle files that are present on disk. A half-finished export, or one
 *      whose `_expo/static` directory was lost, fails here.
 *   2. **Freshness.** The newest modification time in `src/` (plus App.tsx,
 *      app.json and the env files) must not be newer than the export's
 *      index.html. If it is, source changed after the last build and the
 *      committed assets are stale.
 *
 * Check 2 compares commit-independent timestamps, not hashes: Expo's export is
 * not reproducible byte-for-byte (content hashes vary), so a hash comparison
 * would fail every time. mtime ordering answers the question that matters —
 * "did anyone edit source after this build?" — and `npm run build` rewrites
 * index.html, so a rebuild always satisfies it.
 *
 * Exit code 1 means: run `npm run build` and commit the result.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const DIST = join(ROOT, 'apps/mobile/dist');
const problems = [];

const mtime = (p) => {
  try {
    return statSync(p).mtimeMs;
  } catch {
    return 0;
  }
};

/** Newest mtime under a directory, skipping build output and deps. */
const newestIn = (dir, skip = new Set(['dist', 'dist-mock', 'node_modules', '.expo'])) => {
  let newest = 0;
  let entries = [];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    if (skip.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) newest = Math.max(newest, newestIn(full, skip));
    else newest = Math.max(newest, mtime(full));
  }
  return newest;
};

// ── 1. Shape ────────────────────────────────────────────────────────────────
let html = '';
try {
  html = readFileSync(join(DIST, 'index.html'), 'utf8');
} catch {
  problems.push(
    'apps/mobile/dist/index.html is missing. The Worker would deploy with no assets (HTTP 500 on every request). Run `npm run build`.',
  );
}

if (html) {
  if (!/<div id="root">/.test(html)) {
    problems.push('index.html has no <div id="root"> — this is not the Expo web shell.');
  }
  // Every script/stylesheet the shell references must exist on disk, or the
  // page loads blank: the exact symptom this whole check exists to prevent.
  const referenced = [...html.matchAll(/(?:src|href)="(\/_expo\/[^"]+)"/g)].map((m) => m[1].replace(/^\//, ''));
  if (referenced.length === 0) problems.push('index.html references no /_expo/ assets.');
  for (const asset of referenced) {
    if (mtime(join(DIST, asset)) === 0) problems.push(`index.html references ${asset}, which is not in dist/.`);
  }
  console.log(`export: index.html + ${referenced.length} referenced asset(s) present`);
}

// ── 2. Freshness ────────────────────────────────────────────────────────────
const htmlTime = mtime(join(DIST, 'index.html'));
const sourceTime = Math.max(
  newestIn(join(ROOT, 'apps/mobile/src')),
  mtime(join(ROOT, 'apps/mobile/App.tsx')),
  mtime(join(ROOT, 'apps/mobile/app.json')),
  mtime(join(ROOT, 'apps/mobile/.env.production')),
  mtime(join(ROOT, 'apps/mobile/.env')),
  newestIn(join(ROOT, 'packages/shared/src')),
);

if (htmlTime > 0 && sourceTime > htmlTime) {
  const minutes = Math.round((sourceTime - htmlTime) / 60000);
  problems.push(
    `dist/ is stale: source changed ${minutes} min after the last build. Run \`npm run build\` and commit apps/mobile/dist.`,
  );
} else if (htmlTime > 0) {
  console.log('export: newer than every source file it was built from');
}

// ── Result ──────────────────────────────────────────────────────────────────
if (problems.length > 0) {
  console.error('\nverify-export: FAILED');
  for (const p of problems) console.error(`  ✗ ${p}`);
  process.exit(1);
}

console.log('verify-export: OK — dist/ is complete and current');

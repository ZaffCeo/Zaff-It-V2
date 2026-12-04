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
 *   2. **Freshness.** The bundle records a fingerprint of the inputs it was
 *      built from (`dist/.build-fingerprint`, written by `npm run build`). This
 *      check recomputes that fingerprint from the working tree and compares.
 *
 * A content hash, not modification times. The first version of this script
 * compared mtimes, passed locally, and then failed in CI with "source changed 0
 * min after the last build" — `git checkout` stamps every file at checkout time,
 * so on a fresh clone the source is always newer than a committed asset. mtimes
 * describe the checkout; the hash describes the code.
 *
 * Hashing the *export itself* would not work: Expo's output is not
 * byte-reproducible (asset/file names carry content hashes that vary between
 * runs). Hashing the *inputs* answers the question that matters — "was this
 * export produced from the current source?" — and a rebuild always satisfies it.
 *
 * Exit code 1 means: run `npm run build` and commit the result.
 */
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { computeFingerprint } from './build-fingerprint.mjs';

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
const FP_FILE = join(DIST, '.build-fingerprint');
let recorded = '';
try {
  recorded = readFileSync(FP_FILE, 'utf8').trim();
} catch {
  problems.push(
    'dist/.build-fingerprint is missing — this export was not produced by `npm run build`, so nothing proves which source it came from. Run `npm run build`.',
  );
}

if (recorded) {
  const { fingerprint, fileCount } = computeFingerprint(ROOT);
  if (recorded !== fingerprint) {
    problems.push(
      `dist/ is stale: it was built from a different source tree.\n` +
        `      committed build: ${recorded.slice(0, 16)}…\n` +
        `      current source : ${fingerprint.slice(0, 16)}…  (${fileCount} input files)\n` +
        `      Run \`npm run build\` and commit apps/mobile/dist.`,
    );
  } else {
    console.log(`export: built from the current source (${fileCount} input files, ${fingerprint.slice(0, 12)}…)`);
  }
}

// ── Result ──────────────────────────────────────────────────────────────────
if (problems.length > 0) {
  console.error('\nverify-export: FAILED');
  for (const p of problems) console.error(`  ✗ ${p}`);
  process.exit(1);
}

console.log('verify-export: OK — dist/ is complete and current');

#!/usr/bin/env node
/**
 * build-fingerprint — one hash that identifies "what the bundle was made from".
 *
 * ## Why hashing instead of timestamps
 *
 * The first version of `verify:export` compared modification times and passed
 * locally, then failed in CI with "source changed 0 min after the last build".
 * `git checkout` writes every file at checkout time, so on a fresh clone the
 * source is *always* newer than a committed asset. mtimes describe the checkout,
 * not the code — they cannot answer "is this export current?".
 *
 * A content hash can. It is checkout-order independent, survives rebasing and
 * cannot be satisfied by touching a file.
 *
 * ## What goes into it
 *
 * Exactly the inputs that change the bundle:
 *   - every file under apps/mobile/src and packages/shared/src
 *   - apps/mobile/App.tsx, app.json (manifest → index.html), package.json
 *     (dependency versions are inlined via Metro)
 *   - apps/mobile/.env.production (EXPO_PUBLIC_* values are inlined by Expo)
 *   - apps/mobile/public/** — every file, whatever its extension
 *
 * The last one was added in round 159, after `public/wasm/dotlottie-player.wasm` was
 * found to be a release behind the installed `@lottiefiles/dotlottie-web` and nothing
 * noticed: the collector only took source extensions, so a binary that the web build
 * copies verbatim into `dist/` could be stale in the committed export while
 * `verify:export` reported it current. The player fetched it, failed to instantiate,
 * and the animation silently did not exist. Public assets are build inputs like any
 * other; they are hashed like any other.
 *
 * Deliberately excluded: __tests__ (never imported by the bundle), dist itself,
 * and anything gitignored. Adding a source file changes the hash; so does
 * editing one; so does a dependency bump.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const SKIP_DIRS = new Set(['node_modules', 'dist', 'dist-mock', '__tests__', '.expo']);

function collect(dir, root, out, keepAll = false) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collect(full, root, out, keepAll);
    else if (keepAll || /\.(ts|tsx|js|jsx|json)$/.test(entry.name)) out.push(full);
  }
  return out;
}

/**
 * SHA-256 over (relative path, file bytes) for every input file, in sorted path
 * order. Sorting matters: readdir order is filesystem-dependent.
 */
export function repoRoot() {
  // Walk up until apps/mobile/src is a real directory. `npm run build` executes
  // with cwd=apps/mobile (npm workspace scripts), while verify:export runs from
  // the repo root, and a hard-coded '../..' breaks one of the two.
  let dir = process.cwd();
  for (let i = 0; i < 6; i += 1) {
    try {
      if (statSync(join(dir, 'apps/mobile/src')).isDirectory()) return dir;
    } catch {
      // keep walking
    }
    dir = join(dir, '..');
  }
  return process.cwd();
}

export function computeFingerprint(root = repoRoot()) {
  const repoRoot = root;
  const files = [];
  collect(join(repoRoot, 'apps/mobile/src'), repoRoot, files);
  collect(join(repoRoot, 'packages/shared/src'), repoRoot, files);
  /* Verbatim build inputs: copied into dist/ as-is, so any byte of them changes the
   * export even though none of them is source. */
  collect(join(repoRoot, 'apps/mobile/public'), repoRoot, files, true);
  for (const extra of [
    'apps/mobile/App.tsx',
    'apps/mobile/app.json',
    'apps/mobile/package.json',
    'apps/mobile/.env.production',
  ]) {
    try {
      if (statSync(join(repoRoot, extra)).isFile()) files.push(join(repoRoot, extra));
    } catch {
      // Optional input (e.g. .env.production missing in a dev clone): absent is
      // a different build input from present, and the hash reflects that because
      // the path is simply not in the list.
    }
  }

  const hash = createHash('sha256');
  const paths = files.map((f) => relative(repoRoot, f).split(sep).join('/')).sort();
  for (const rel of paths) {
    hash.update(rel);
    hash.update('\0');
    hash.update(readFileSync(join(repoRoot, rel)));
    hash.update('\0');
  }
  return { fingerprint: hash.digest('hex'), fileCount: paths.length };
}

/**
 * CLI: `node scripts/build-fingerprint.mjs` prints the hash;
 * `--write` stamps it into the export as `dist/.build-fingerprint`, which is
 * what `npm run build` does as its last step and what `verify:export` compares.
 */
if (process.argv[1] && process.argv[1].endsWith('build-fingerprint.mjs')) {
  const { fingerprint, fileCount } = computeFingerprint();
  if (process.argv.includes('--write')) {
    const dist = join(repoRoot(), 'apps/mobile/dist');
    writeFileSync(join(dist, '.build-fingerprint'), `${fingerprint}\n`);
    console.log(
      `build-fingerprint: ${fingerprint.slice(0, 12)}… (${fileCount} input files) written to dist/.build-fingerprint`,
    );
  } else {
    console.log(`${fingerprint}  (${fileCount} input files)`);
  }
}

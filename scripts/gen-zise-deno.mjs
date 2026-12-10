#!/usr/bin/env node
/**
 * Generate the Deno-side copy of the ZISE contract from the single source.
 *
 * ── WHY A GENERATOR AND NOT A COPY ─────────────────────────────────────────
 * Supabase deploys a function directory (plus `_shared/`), so a function cannot
 * import `packages/shared/src/zise.ts` — it is not in the uploaded bundle. The
 * repo already has one sanctioned duplicate (`_shared/money.ts`, held in place
 * by a parity test that runs the same inputs through both).
 *
 * For a rules table that is meant to mirror CHECK constraints, a hand copy is
 * the wrong shape of duplicate: it does not need a parity test, it needs to not
 * exist. So the Deno file is generated from the shared module by this script,
 * and `packages/shared/__tests__/zise-deno-sync.test.ts` regenerates it in
 * memory and fails the build if the checked-in copy differs by a byte. Editing
 * the generated file is a lint-level mistake caught in CI, not a silent drift.
 *
 *   node scripts/gen-zise-deno.mjs          # write
 *   node scripts/gen-zise-deno.mjs --check  # exit 1 if stale (what CI uses)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(ROOT, 'packages/shared/src/zise.ts');
const TARGET = join(ROOT, 'supabase/functions/_shared/zise.ts');

const BANNER = `/**
 * ⚠ GENERATED FILE — DO NOT EDIT.
 *
 * Source of truth: \`packages/shared/src/zise.ts\`.
 * Regenerate with: \`node scripts/gen-zise-deno.mjs\`
 *
 * Why a generated copy exists at all: Supabase deploys one function directory
 * plus \`_shared/\`, so an edge function cannot import from the monorepo. The
 * copy is byte-identical to the source below this banner, and
 * \`zise-deno-sync.test.ts\` fails the build the moment it is not — so the
 * vocabulary in SQL, in the app and in the gateway cannot drift apart, which is
 * the exact failure the v1.1 archive shipped with.
 */

`;

export function renderDenoZise() {
  const source = readFileSync(SOURCE, 'utf8');
  // A stray `Deno.`/`node:` import here would deploy to a runtime that cannot run
  // it, and the failure would surface as a broken upload for a merchant.
  if (/\bDeno\.|\bfrom ['"]node:/.test(source)) {
    throw new Error(
      'packages/shared/src/zise.ts must stay runtime-agnostic: no Deno.* and no node: imports',
    );
  }
  return BANNER + source;
}

// Everything below runs only when invoked directly. The sync test imports
// `renderDenoZise` to compare against the checked-in file, and a module that
// rewrites its target as a side effect of being imported cannot be used to test
// whether that target is stale.
const INVOKED_DIRECTLY = process.argv[1] === fileURLToPath(import.meta.url);

if (!INVOKED_DIRECTLY) {
  // imported by a test — export only
} else if (process.argv.includes('--check')) {
  let current = '';
  try {
    current = readFileSync(TARGET, 'utf8');
  } catch {
    console.error('gen-zise-deno: missing generated file — run node scripts/gen-zise-deno.mjs');
    process.exit(1);
  }
  if (current !== renderDenoZise()) {
    console.error(
      'gen-zise-deno: supabase/functions/_shared/zise.ts is stale.\n' +
        'Run `node scripts/gen-zise-deno.mjs` and commit the result.',
    );
    process.exit(1);
  }
  console.log('gen-zise-deno: up to date');
  process.exit(0);
} else {
  writeFileSync(TARGET, renderDenoZise());
  console.log(`gen-zise-deno: wrote ${TARGET.replace(`${ROOT}/`, '')}`);
}

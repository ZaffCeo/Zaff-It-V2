#!/usr/bin/env node
/**
 * Builds the `catalog-lookup` edge function into one file.
 *
 * The Supabase dashboard/API deploy path takes a *single* body string; it does not
 * resolve `../_shared/*.ts`. So the repo keeps the readable source (function + shared
 * mapper + its tests) and this script produces the artifact that is actually uploaded:
 *
 *   node scripts/deploy-catalog-lookup.mjs          # prints the body to stdout
 *   node scripts/deploy-catalog-lookup.mjs --out f  # writes it to file f
 *
 * Deploying is deliberately manual: it is the one step in this feature that reaches
 * the internet with our identity, and it should be a decision, not a side effect of
 * a push. After uploading, run the smoke test printed at the end of the file.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const ENTRY = 'supabase/functions/catalog-lookup/index.ts';
const HEADER =
  '// GENERATED — esbuild bundle of ' +
  `${ENTRY} (+ _shared/externalCatalogue.ts).\n` +
  '// Source of truth is the repo; re-bundle with `node scripts/deploy-catalog-lookup.mjs` ' +
  'before any manual deploy.\n';

const body = execFileSync(
  'npx',
  [
    '--no-install',
    'esbuild',
    ENTRY,
    '--bundle',
    '--format=esm',
    '--platform=neutral',
    '--external:npm:*',
    '--target=esnext',
    '--minify',
    '--log-level=error',
  ],
  { encoding: 'utf8' },
);

const out = HEADER + body;
const at = process.argv.indexOf('--out');
if (at > -1 && process.argv[at + 1]) {
  writeFileSync(process.argv[at + 1], out);
  console.error(`wrote ${process.argv[at + 1]} (${out.length} bytes)`);
} else {
  process.stdout.write(out);
}

console.error(`
Smoke test after upload (needs the project's public anon key, which ships in the app):

  curl -s -X POST "$SUPABASE_URL/functions/v1/catalog-lookup" \\
    -H "Authorization: Bearer $ANON_KEY" -H 'Content-Type: application/json' \\
    -d '{"query":"maggi noodles"}' | head -c 400

Expect {"ok":true,"items":[{"name":"...","imageUrl":"https://images.openfoodfacts.org/..."}]}.
`);

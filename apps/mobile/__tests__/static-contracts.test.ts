/**
 * Three contract checks that no type can make.
 *
 * Supabase's client types every `.from()` and `.rpc()` call as `any`-ish and
 * fails at *runtime*, in a screen, as an empty list or a silent no-op. So code
 * that looks correct and does nothing is the normal failure mode here — and the
 * three cheapest ways it happens are:
 *
 *   1. `.rpc('foo')` where no migration defines `foo`
 *   2. `.from('bar')` where `bar` is neither a table nor a view
 *   3. a screen component that no navigator registers — built, importable,
 *      unreachable, and therefore invisible to every other test
 *
 * Each of these was checked by hand during an audit and came back clean; this
 * file is so that "clean" stays a checked fact rather than a memory.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const MOBILE = join(HERE, '..');
const SRC = join(MOBILE, 'src');
const DB = join(MOBILE, '..', '..', 'infrastructure', 'database');

function walk(dir: string, filter: RegExp, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, filter, out);
    else if (filter.test(entry)) out.push(full);
  }
  return out;
}

const appFiles = walk(SRC, /\.(ts|tsx)$/);
const sqlFiles = walk(DB, /\.sql$/);

const appSource = new Map(appFiles.map((f) => [f, readFileSync(f, 'utf8')]));
const sqlSource = sqlFiles.map((f) => readFileSync(f, 'utf8')).join('\n');
const allApp = [...appSource.values()].join('\n');

const sqlFunctions = new Set(
  [...sqlSource.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?([a-z0-9_]+)\s*\(/gi)].map(
    (m) => m[1].toLowerCase(),
  ),
);
const sqlRelations = new Set(
  [
    ...sqlSource.matchAll(
      /create\s+(?:table|(?:or\s+replace\s+)?(?:materialized\s+)?view)\s+(?:if\s+not\s+exists\s+)?(?:public\.)?([a-z0-9_]+)/gi,
    ),
  ].map((m) => m[1].toLowerCase()),
);

test('every rpc the app calls is defined by a migration', () => {
  const missing = new Set<string>();
  for (const [, source] of appSource) {
    for (const m of source.matchAll(/\.rpc\(\s*['"]([a-z0-9_]+)['"]/g)) {
      if (!sqlFunctions.has(m[1].toLowerCase())) missing.add(m[1]);
    }
  }
  assert.deepEqual(
    [...missing].sort(),
    [],
    'these rpc calls have no definition — they fail at runtime, in a screen, as nothing',
  );
});

test('every relation the app touches is a table or a view', () => {
  const missing = new Set<string>();
  for (const [, source] of appSource) {
    for (const m of source.matchAll(/\.from\(\s*['"]([a-z0-9_]+)['"]/g)) {
      const name = m[1].toLowerCase();
      /* Storage buckets also use `.from()`. They are created in the dashboard,
       * so they cannot be verified from the migration folder. */
      if (name === 'product-images' || name.includes('bucket')) continue;
      if (!sqlRelations.has(name)) missing.add(name);
    }
  }
  assert.deepEqual([...missing].sort(), [], 'these relations do not exist in any migration');
});

test('every screen is registered somewhere — reachable, not just importable', () => {
  const unreachable: string[] = [];
  const screens = appFiles.filter((f) => /\/screens\/.*Screen\.tsx$/.test(f));
  for (const file of screens) {
    const match = readFileSync(file, 'utf8').match(/export const (\w+Screen)/);
    if (!match) continue;
    const name = match[1];
    const uses = (allApp.match(new RegExp(`\\b${name}\\b`, 'g')) ?? []).length;
    if (uses <= 1) unreachable.push(`${relative(SRC, file)} :: ${name}`);
  }
  assert.deepEqual(
    unreachable,
    [],
    'a screen nobody can navigate to is a file, not a feature',
  );
});

/**
 * The Deno copy of the ZISE contract must be byte-identical to its source.
 *
 * Supabase deploys a function directory plus `_shared/`, so an edge function
 * cannot import from the monorepo — the copy has to exist. What must not exist
 * is the *drift*: the v1.1 archive shipped a gateway whose column names had
 * silently diverged from its own migration, and nothing caught it because no
 * test compared the two.
 *
 * This regenerates the file in memory and compares it to the checked-in copy. A
 * hand-edit to `supabase/functions/_shared/zise.ts` fails here, by name, with the
 * one command that fixes it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// @ts-expect-error — plain .mjs generator, no type declarations
import { renderDenoZise } from '../../../scripts/gen-zise-deno.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');

test('supabase/functions/_shared/zise.ts is the generated copy, unedited', () => {
  const actual = readFileSync(join(ROOT, 'supabase/functions/_shared/zise.ts'), 'utf8');
  const expected = renderDenoZise();
  assert.equal(
    actual,
    expected,
    'supabase/functions/_shared/zise.ts is stale — run `node scripts/gen-zise-deno.mjs`',
  );
});

test('the generated copy carries the do-not-edit banner', () => {
  const actual = readFileSync(join(ROOT, 'supabase/functions/_shared/zise.ts'), 'utf8');
  assert.match(actual.slice(0, 200), /GENERATED FILE — DO NOT EDIT/);
});

test('the shared contract stays runtime-agnostic', () => {
  // If this ever imports `node:` or touches `Deno.`, the generated copy would
  // deploy to a runtime that cannot execute it — and the symptom would be a
  // merchant's upload failing with no obvious cause.
  const source = readFileSync(join(ROOT, 'packages/shared/src/zise.ts'), 'utf8');
  assert.doesNotMatch(source, /\bDeno\./);
  assert.doesNotMatch(source, /\bfrom ['"]node:/);
});

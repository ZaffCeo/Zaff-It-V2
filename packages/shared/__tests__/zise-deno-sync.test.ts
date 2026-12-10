/**
 * The Deno copy of the ZISE contract must be byte-identical to the source.
 *
 * `supabase/functions/_shared/zise.ts` is generated (`scripts/gen-zise-deno.mjs`)
 * because a deployed edge function cannot import from the monorepo. This test is
 * what makes "generated" mean something: edit the generated file by hand, or
 * change the source without regenerating, and the build fails here instead of a
 * merchant's upload failing in production because the gateway believes a MIME
 * type the database rejects.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');

test('the generated Deno contract matches its source', async () => {
  const { renderDenoZise } = await import('../../../scripts/gen-zise-deno.mjs');
  const expected = renderDenoZise();
  const actual = readFileSync(join(ROOT, 'supabase/functions/_shared/zise.ts'), 'utf8');

  assert.equal(
    actual,
    expected,
    'supabase/functions/_shared/zise.ts is stale — run `node scripts/gen-zise-deno.mjs`',
  );
});

test('the shared contract stays runtime-agnostic so it can be generated for Deno', () => {
  const source = readFileSync(join(ROOT, 'packages/shared/src/zise.ts'), 'utf8');
  assert.ok(!/\bDeno\./.test(source), 'zise.ts must not use Deno.* APIs');
  assert.ok(!/from ['"]node:/.test(source), 'zise.ts must not import node: builtins');
  assert.ok(!/^import /m.test(source), 'zise.ts must stay dependency-free');
});

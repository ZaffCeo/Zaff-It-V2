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
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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

test('import and --check leave a stale copy untouched; explicit generation repairs it', async (t) => {
  const fixture = mkdtempSync(join(tmpdir(), 'zise-generator-'));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));

  const script = 'scripts/gen-zise-deno.mjs';
  const source = 'packages/shared/src/zise.ts';
  const target = 'supabase/functions/_shared/zise.ts';
  for (const file of [script, source, target]) {
    mkdirSync(dirname(join(fixture, file)), { recursive: true });
    copyFileSync(join(ROOT, file), join(fixture, file));
  }

  const generated = readFileSync(join(fixture, target), 'utf8');
  const stale = generated + '// stale\n';
  writeFileSync(join(fixture, target), stale);

  const { renderDenoZise } = await import(pathToFileURL(join(fixture, script)).href);
  assert.equal(renderDenoZise(), generated);
  assert.equal(readFileSync(join(fixture, target), 'utf8'), stale);

  // Run from outside the fixture root so path resolution cannot depend on cwd.
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [join(fixture, script), ...args], {
      cwd: dirname(fixture),
      encoding: 'utf8',
      timeout: 5000,
    });
  const check = run('--check');
  assert.ifError(check.error);
  assert.equal(check.status, 1);
  assert.match(check.stderr, /is stale/);
  assert.equal(readFileSync(join(fixture, target), 'utf8'), stale);

  const write = run();
  assert.ifError(write.error);
  assert.equal(write.status, 0, write.stderr);
  assert.equal(readFileSync(join(fixture, target), 'utf8'), generated);

  const clean = run('--check');
  assert.ifError(clean.error);
  assert.equal(clean.status, 0, clean.stderr);
});

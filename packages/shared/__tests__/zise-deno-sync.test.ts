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

test('generator check rejects missing or stale output without writing it', (t) => {
  // Keep writes away from the tracked gateway file.
  const root = mkdtempSync(join(tmpdir(), 'zise-generator-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const scriptPath = 'scripts/gen-zise-deno.mjs';
  const sourcePath = 'packages/shared/src/zise.ts';
  const target = join(root, 'supabase/functions/_shared/zise.ts');
  for (const relativePath of [scriptPath, sourcePath]) {
    const dest = join(root, relativePath);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(join(ROOT, relativePath), dest);
  }
  mkdirSync(dirname(target), { recursive: true });

  const run = (...args: string[]) =>
    spawnSync(process.execPath, [join(root, scriptPath), ...args], {
      cwd: root,
      encoding: 'utf8',
      timeout: 5000,
    });

  const missing = run('--check');
  assert.equal(missing.status, 1, missing.stderr);
  assert.match(missing.stderr, /missing generated file/);
  assert.throws(() => readFileSync(target), { code: 'ENOENT' });

  const staleText = '// stale output\n';
  writeFileSync(target, staleText);
  const stale = run('--check');
  assert.equal(stale.status, 1, stale.stderr);
  assert.match(stale.stderr, /is stale/);
  assert.equal(readFileSync(target, 'utf8'), staleText);

  const regenerated = run();
  assert.equal(regenerated.status, 0, regenerated.stderr);
  assert.equal(
    readFileSync(target, 'utf8'),
    readFileSync(join(ROOT, 'supabase/functions/_shared/zise.ts'), 'utf8'),
  );
  const checked = run('--check');
  assert.equal(checked.status, 0, checked.stderr);
});

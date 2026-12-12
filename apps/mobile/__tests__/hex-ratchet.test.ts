/**
 * The ratchet has to bite, or it is decoration.
 *
 * This plants a colour literal in a file that is not a theme, runs the real script
 * against the real tree, and expects it to fail — then removes the file so the next
 * test sees a clean checkout.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = new URL('../../../', import.meta.url).pathname;

function run(): { code: number; output: string } {
  try {
    const output = execFileSync('node', [join(REPO, 'scripts/check-hex-literals.mjs')], {
      cwd: REPO,
      encoding: 'utf8',
      stdio: 'pipe',
    });
    return { code: 0, output };
  } catch (error) {
    const failure = error as { status?: number; stderr?: string; stdout?: string };
    return { code: failure.status ?? 1, output: `${failure.stdout ?? ''}${failure.stderr ?? ''}` };
  }
}

test('a colour literal in a non-theme file fails the ratchet', () => {
  const probe = 'apps/mobile/src/__hex-ratchet-probe.ts';
  writeFileSync(join(REPO, probe), "export const probe = '#FF0000';\n");
  try {
    const result = run();
    assert.equal(result.code, 1, 'the ratchet let a new literal through');
    assert.match(result.output, /__hex-ratchet-probe/);
  } finally {
    rmSync(join(REPO, probe), { force: true });
  }
});

test('the committed tree passes', () => {
  const result = run();
  assert.equal(result.code, 0, result.output);
});

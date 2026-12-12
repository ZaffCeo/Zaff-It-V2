/**
 * The ratchet has to bite, or it is decoration.
 *
 * The probe lives in a throwaway tree, not in `apps/mobile/src`: node --test runs files
 * in parallel, and a file appearing inside the real source tree mid-run can change a
 * count that another test is asserting on. (CI found that the first time.) The script
 * reads `HEX_ROOT` / `HEX_BASELINE` for exactly this.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const REPO = new URL('../../../', import.meta.url).pathname;
const SCRIPT = join(REPO, 'scripts/check-hex-literals.mjs');

function run(env: Record<string, string> = {}): { code: number; output: string } {
  try {
    const output = execFileSync('node', [SCRIPT], {
      cwd: REPO,
      encoding: 'utf8',
      stdio: 'pipe',
      env: { ...process.env, ...env },
    });
    return { code: 0, output };
  } catch (error) {
    const failure = error as { status?: number; stderr?: string; stdout?: string };
    return { code: failure.status ?? 1, output: `${failure.stdout ?? ''}${failure.stderr ?? ''}` };
  }
}

test('a new colour literal outside a theme file fails, and the baseline file may still hold them', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hex-ratchet-'));
  const src = join(dir, 'src');
  mkdirSync(join(src, 'features'), { recursive: true });
  writeFileSync(join(src, 'features/known.ts'), "export const a = '#111111';\n");
  writeFileSync(join(src, 'features/pillTheme.ts'), "export const b = '#222222';\n");
  writeFileSync(join(dir, 'baseline.json'), JSON.stringify({ perFile: {} }));
  try {
    // A theme file's literal is exempt even with an empty baseline.
    const exempt = run({ HEX_ROOT: src, HEX_BASELINE: join(dir, 'baseline.json') });
    assert.equal(exempt.code, 1, 'the documented colour leaked into the count');
    assert.match(exempt.output, /known\.ts/);
    assert.doesNotMatch(exempt.output, /pillTheme/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the committed tree passes its own baseline', () => {
  const result = run();
  assert.equal(result.code, 0, result.output);
});

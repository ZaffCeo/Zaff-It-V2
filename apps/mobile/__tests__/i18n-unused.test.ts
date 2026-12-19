/**
 * The unused-key ratchet.
 *
 * The dictionary is 1662 keys × 4 languages and part of what a session downloads; 203 of
 * them are read by nothing. This test does not demand the cleanup — it refuses to let the
 * number grow while the cleanup waits, which is what happens to a "we'll prune later" note
 * in a file nobody opens.
 *
 * It also proves the gate can fail: a checker that cannot report a violation is a comment.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const ROOT = new URL('../../..', import.meta.url).pathname;

const run = () =>
  spawnSync('node', ['scripts/i18n-unused.mjs', '--check'], { cwd: ROOT, encoding: 'utf8' });

test('the dictionary does not grow new unused keys', () => {
  const res = run();
  assert.equal(res.status, 0, `${res.stdout}\n${res.stderr}`);
  assert.match(res.stdout, /i18n-unused: OK/);
});

test('a key nobody reads is reported, with the key named', async () => {
  /*
   * Plant one dead string inside a throwaway copy of the tree: the checker reads the
   * spellings file and the sources, so copying `apps/mobile/src` and the baseline is all
   * it needs. A gate that cannot fire on a planted violation is a comment.
   */
  const dir = mkdtempSync(join(tmpdir(), 'unused-'));
  try {
    mkdirSync(join(dir, 'apps', 'mobile'), { recursive: true });
    mkdirSync(join(dir, 'scripts'), { recursive: true });
    cpSync(join(ROOT, 'apps', 'mobile', 'src'), join(dir, 'apps', 'mobile', 'src'), {
      recursive: true,
    });
    cpSync(join(ROOT, 'scripts', 'i18n-unused.mjs'), join(dir, 'scripts', 'i18n-unused.mjs'));
    cpSync(
      join(ROOT, 'scripts', 'i18n-unused-baseline.json'),
      join(dir, 'scripts', 'i18n-unused-baseline.json'),
    );

    const spelled = join(dir, 'apps', 'mobile', 'src', 'i18n', 'locales', 'en.ts');
    writeFileSync(
      spelled,
      readFileSync(spelled, 'utf8').replace(
        /^ {2}closeLabel:/m,
        "  plantedZaffDeadKey: 'dead',\n  closeLabel:",
      ),
    );

    const res = spawnSync('node', ['scripts/i18n-unused.mjs', '--check'], {
      cwd: dir,
      encoding: 'utf8',
    });
    assert.equal(res.status, 1, 'the checker did not fail on a new unused key');
    assert.match(res.stderr, /plantedZaffDeadKey/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

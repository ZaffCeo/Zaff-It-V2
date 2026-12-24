/**
 * Pills use the token, not a number.
 *
 * `RADII.full` is 9999 — large enough that any height rounds to a capsule. 86
 * style objects wrote `borderRadius: 999` by hand instead, which renders
 * identically and therefore never looked wrong, but it meant the app had two
 * spellings of one intention and no way to find them: a change to pill geometry
 * would have missed every literal.
 *
 * This is the smallest ratchet in the repository and it is worth having: the rule
 * is one line, a reviewer cannot miss it, and the failure message says what to
 * type instead.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import test from 'node:test';

const ROOT = resolve(import.meta.dirname, '../../..');
const SRC = join(ROOT, 'apps/mobile/src');

const files = (dir: string): string[] => {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...files(path));
    else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) out.push(path);
  }
  return out;
};

test('no style writes a capsule radius as a literal', () => {
  const offenders: string[] = [];
  for (const file of files(SRC)) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/borderRadius:\s*(9999?)\b/g)) {
      const line = text.slice(0, match.index).split('\n').length;
      offenders.push(`${relative(ROOT, file)}:${line} uses ${match[1]}`);
    }
  }
  assert.deepEqual(
    offenders,
    [],
    'use `borderRadius: RADII.full` — the token is 9999 and every capsule in the app must be the same number',
  );
});

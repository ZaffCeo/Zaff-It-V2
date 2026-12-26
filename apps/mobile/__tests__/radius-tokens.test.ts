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

/**
 * The second way a radius escapes the scale: arithmetic on the token.
 *
 * `RADII.md + 4` reads like a token and is not one — it is 16, which is
 * `RADII.lg`, invented at four call sites (the ReUse deal strip twice, its text
 * input at `md + 6`, and the handover strip that copied the first one). The
 * literal scan above cannot see it because the number is composed at runtime, and
 * `borderRadius: 13` was the same failure in a different spelling.
 *
 * Zero today. A new sum has to argue with this line, and the argument is
 * "use the token" — every value the sums produced already had one.
 */
test('no style composes a radius by adding to a token', () => {
  const offenders: string[] = [];
  for (const file of files(SRC)) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/borderRadius:\s*RADII\.\w+\s*[+-]\s*\d+/g)) {
      const line = text.slice(0, match.index).split('\n').length;
      offenders.push(`${relative(ROOT, file)}:${line} uses ${match[0]}`);
    }
  }
  assert.deepEqual(
    offenders,
    [],
    'use the token that already equals the sum (`RADII.lg` is `RADII.md + 4`) — an invented radius is how the scale stops being a scale',
  );
});

/**
 * No emoji in code.
 *
 * Founder rule, 2026-11-26: emoji do not belong in source. They render
 * differently on every device, they are invisible in a diff, they break the
 * Hindi/Hinglish tone rules, and a "temporary" one in a log line always survives.
 *
 * ## The one deliberate exception
 *
 * `catalogueArt` falls back to an emoji when a product has neither a seller
 * photograph nor bundled art — a tile that renders *something* beats a grey box.
 * That is product behaviour with a stated reason, not decoration, so those files
 * are exempt and named here rather than pattern-matched.
 *
 * `ReuseGlyphTile.tsx` is the second: a ReUse listing cannot carry a photograph
 * yet (the sell flow has no picker), so its tile draws a category glyph — a sofa,
 * a phone, a cycle — instead of a grey box. Same rule, same reason: it says what
 * the thing is, and it is the only thing on that card that can.
 *
 * ## What counts
 *
 * `\p{Extended_Pictographic}` — the Unicode property for pictographs, which
 * covers the emoji blocks plus the older dingbats that often get pasted in by
 * accident.
 */

import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '../../..');

/**
 * The rule is new; the code is not. 38 files still carry 96 emoji, so a hard
 * ban today would be a red sheet nobody could read, and deleting them blind would
 * change screens nobody has looked at yet.
 *
 * A ratchet instead: `emoji-baseline.json` records today's count per file. Adding
 * an emoji fails, and raising a number is a deliberate edit to a file that says
 * why. Cleaning one up lowers the number; the entry disappears at zero.
 */

const EMOJI = /\p{Extended_Pictographic}/u;

function sourceFiles(): string[] {
  const out = execSync(
    `cd "${REPO}" && git ls-files 'apps/mobile/src/**/*.ts' 'apps/mobile/src/**/*.tsx' 'packages/shared/src/**/*.ts'`,
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
  return (
    out
      .split('\n')
      .filter((line) => line.trim().length > 0)
      /*
       * Generated phrase bundles are machine copies of the translator-facing
       * catalogue (`scripts/gen-phrase-bundles.mjs`). Every emoji in them is an
       * emoji this same rule already counts where a human typed it, in
       * `phrases/*.ts` — counting the copies would double-count, and every
       * regeneration would move the numbers.
       */
      .filter((file) => !file.includes('i18n/phrases/generated/'))
  );
}

const baseline: Record<string, number> = JSON.parse(
  readFileSync(join(HERE, 'emoji-baseline.json'), 'utf8'),
) as Record<string, number>;

test('no new emoji enters the source', () => {
  const regressions: string[] = [];
  const seen = new Set<string>();

  for (const file of sourceFiles()) {
    const relativePath = relative(REPO, join(REPO, file)).split('\\').join('/');
    const lines = readFileSync(join(REPO, file), 'utf8')
      .split('\n')
      .filter((line) => EMOJI.test(line)).length;
    const allowed = baseline[relativePath] ?? 0;
    if (lines > allowed) {
      regressions.push(`${relativePath}: ${lines} (baseline ${allowed})`);
    }
    if (lines > 0) seen.add(relativePath);
  }

  assert.deepEqual(
    regressions,
    [],
    `emoji in code — describe the thing instead: ${regressions.join(', ')}`,
  );
});

test('the baseline only shrinks', () => {
  for (const [file, count] of Object.entries(baseline)) {
    const lines = readFileSync(join(REPO, file), 'utf8')
      .split('\n')
      .filter((line) => EMOJI.test(line)).length;
    assert.ok(
      lines <= count,
      `${file} has ${lines} emoji, baseline says ${count} — lower the number`,
    );
    if (lines === 0) {
      assert.fail(`${file} is clean now — delete its baseline entry`);
    }
  }
});

/**
 * 263 hardcoded customer/admin strings is a report. This makes it a ceiling.
 *
 * `scripts/i18n-audit.mjs` has always printed the number and exited 0, so nothing
 * ever stopped the count from growing — it grew to 263 across 59 files, 178 of them
 * on customer surfaces, while `AGENTS.md` said every new UI string needs all four
 * locales (`en`, `hi`, `hi-Latn`, `mwr`). A rule nobody enforces is a wish.
 *
 * The baseline is committed next to this file, exactly like
 * `design-scale-baseline.json`: the number may fall, never rise. When you translate
 * a file, re-run
 *
 *     node scripts/i18n-audit.mjs --json > apps/mobile/__tests__/i18n-baseline.json
 *
 * and commit the smaller number with the change that earned it.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');

type Audit = { total: number; files: Record<string, number> };

const baseline: Audit = JSON.parse(readFileSync(join(HERE, 'i18n-baseline.json'), 'utf8'));
const current: Audit = JSON.parse(
  execFileSync('node', ['scripts/i18n-audit.mjs', '--json'], { cwd: REPO, encoding: 'utf8' }),
);

test('hardcoded UI strings only go down', () => {
  assert.ok(
    current.total <= baseline.total,
    `i18n debt grew: ${baseline.total} -> ${current.total}. Route the new copy through the catalog.`,
  );
});

test('no single file regresses', () => {
  const regressions: string[] = [];
  for (const [file, count] of Object.entries(current.files)) {
    const allowed = baseline.files[file] ?? 0;
    if (count > allowed) regressions.push(`${file}: ${allowed} -> ${count}`);
  }
  assert.deepEqual(regressions, [], 'these files added hardcoded strings');
});

test('a translated file must drop its baseline entry too', () => {
  /* Otherwise the ceiling stays generous and someone re-adds English later. */
  const stale = Object.entries(baseline.files)
    .filter(([file, count]) => count > 0 && (current.files[file] ?? 0) === 0)
    .map(([file, count]) => `${file} (was ${count})`);
  assert.deepEqual(
    stale,
    [],
    'these files are fully translated now — regenerate i18n-baseline.json to lock the gain in',
  );
});

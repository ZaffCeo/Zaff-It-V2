/**
 * Pins one class of silent style bug: a design token written as a *string*.
 *
 *     color: 'BRAND_COLORS.goldMid'      // wrong — an opaque string
 *     color: BRAND_COLORS.goldenYellow   // right
 *
 * React Native accepts any string where a colour is expected, so this does not
 * throw. It sends an unparseable value to the style engine and the property is
 * dropped — the label renders in its inherited colour and nobody notices until
 * someone looks at a screenshot next to the design.
 *
 * Two of these were live in the wallet screen: `'BRAND_COLORS.goldMid'` (a token
 * that does not exist) and `'SURFACE_CREAM.borderStrong'`. Both had been there
 * long enough that the hero card's label and subtitle simply had no colour.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const SRC = join(import.meta.dirname, '..', 'src');

const TOKEN_ROOTS = [
  'BRAND_COLORS',
  'STATUS_COLORS',
  'SURFACE_CREAM',
  'SURFACE_DARK',
  'SPACING',
  'RADII',
  'TYPOGRAPHY',
  'MOTION',
  'TOUCH_TARGETS',
  'Z_INDEX',
];

/** Every .ts/.tsx file under src, skipped: node_modules, dist. */
function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry.startsWith('.')) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

test('no design token is referenced as a quoted string', () => {
  // 'BRAND_COLORS.goldenYellow'  or  "SPACING.md" — both are strings, not tokens.
  const pattern = new RegExp(`['"](${TOKEN_ROOTS.join('|')})\\.[A-Za-z_$][\\w$]*['"]`, 'g');
  const offenders: string[] = [];

  // Drops line and block comments, preserving line numbers.
  const stripComments = (src: string) =>
    src
      .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
      .replace(/(^|[^:])\/\/[^\n]*/g, (m, p1: string) => p1 + ' '.repeat(m.length - p1.length));

  for (const file of walk(SRC)) {
    const src = stripComments(readFileSync(file, 'utf8'));
    for (const match of src.matchAll(pattern)) {
      const line = src.slice(0, match.index).split('\n').length;
      offenders.push(`${relative(SRC, file)}:${line}  ${match[0]}`);
    }
  }

  assert.deepEqual(
    offenders,
    [],
    `Design tokens written as strings render nothing. Drop the quotes:\n  ${offenders.join('\n  ')}`,
  );
});

test('the brand tokens the app relies on are defined', () => {
  /*
   * The bug class this guards: a quoted token string is not interpolated, so it
   * is never type-checked. `goldInkDeep` looked like a ghost token for exactly
   * that reason - it IS defined (theme.ts), but the quoted copy of it was not.
   *
   * Aliases are built in `packages/shared/src/theme.ts`; `tokens.ts` only
   * spreads them, which is why looking there first found nothing.
   */
  const theme = readFileSync(
    join(SRC, '..', '..', '..', 'packages', 'shared', 'src', 'theme.ts'),
    'utf8',
  );

  const required = [
    'goldenYellow',
    'goldInkDeep',
    'goldSoft',
    'charcoalBlack',
    'selectText',
    'cream',
  ];
  const missing = required.filter((name) => !new RegExp(`\\b${name}\\s*:`).test(theme));
  assert.deepEqual(missing, [], `theme.ts is missing: ${missing.join(', ')}`);
});

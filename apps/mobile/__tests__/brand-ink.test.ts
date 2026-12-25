/**
 * Charcoal is not ink for a brand fill.
 *
 * Measured on the current brand (`#4C7F27`): charcoalBlack is 3.84:1 and `onBrand`
 * is 4.80:1. WCAG AA for body text is 4.5:1, so every "dark text on the green pill"
 * in the app was a failing pair — and because charcoal on green *looks* fine at a
 * glance, seventeen of them had accumulated across buttons, chips and badges before
 * the 2026-12 audit screenshotted one and read it as "the label is muddy".
 *
 * So the rule is a test, not a note: a style object that fills with the brand may
 * not ink with charcoal, and its `…Text` sibling may not either. The failure names
 * the file and the style key, which is the whole fix.
 *
 * Scope: `StyleSheet.create` entries indented two spaces, which is every style in
 * `apps/mobile/src`. Inline `style={{}}` objects are not parsed — there are none
 * with a brand fill and a text colour in the same object today, and a reviewer can
 * see one on screen where they cannot see seventeen.
 */
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { BRAND_COLORS, BRAND_FAMILY } from '../../../packages/shared/src/tokens.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '../../..');

const BRAND_FILL = /backgroundColor:\s*(BRAND_COLORS\.goldenYellow|BRAND_FAMILY\.brand)\b/;
const WHITE_INK = /color:\s*BRAND_COLORS\.pureWhite\b/;
const CHARCOAL_INK = /color:\s*BRAND_COLORS\.charcoalBlack\b/;
const INK_SUFFIXES = ['Text', 'Txt', 'Label', 'Title', 'Ink', 'TextStyle'];

function relativeLuminance(hex: string): number {
  const channels = [0, 2, 4].map((i) => parseInt(hex.replace('#', '').slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** `name: {` … `  },` blocks at StyleSheet indentation, keyed by name. */
function styleBlocks(src: string): Map<string, string> {
  const blocks = new Map<string, string>();
  const lines = src.split('\n');
  let current: string | null = null;
  let buffer: string[] = [];
  for (const line of lines) {
    const open = /^ {2}([A-Za-z0-9_]+): \{$/.exec(line);
    if (open) {
      current = open[1];
      buffer = [];
      continue;
    }
    if (current && (/^ {2}\},?$/.test(line) || /^\};?$/.test(line))) {
      blocks.set(current, buffer.join('\n'));
      current = null;
      continue;
    }
    if (current) buffer.push(line);
  }
  return blocks;
}

function sourceFiles(): string[] {
  const out = execSync(
    `cd "${REPO}" && git ls-files 'apps/mobile/src/**/*.ts' 'apps/mobile/src/**/*.tsx'`,
    {
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    },
  );
  return out
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .concat(
      execSync(
        `cd "${REPO}" && git ls-files --others --exclude-standard 'apps/mobile/src/**/*.ts' 'apps/mobile/src/**/*.tsx'`,
        { encoding: 'utf8' },
      )
        .split('\n')
        .filter((line) => line.trim().length > 0),
    );
}

test('onBrand clears AA on the active brand while the opposite pole fails', () => {
  const wrongInk =
    BRAND_FAMILY.onBrand === BRAND_COLORS.pureWhite
      ? BRAND_COLORS.charcoalBlack
      : BRAND_COLORS.pureWhite;
  assert.ok(
    contrast(BRAND_FAMILY.onBrand, BRAND_FAMILY.brand) >= 4.5,
    'onBrand must clear AA on the brand fill',
  );
  assert.ok(
    contrast(wrongInk, BRAND_FAMILY.brand) < 4.5,
    'opposite polarity ink must fail AA on the active brand fill',
  );
});

test('no style fills with the brand and inks with the failing pole', () => {
  const expectWhite = BRAND_FAMILY.onBrand === BRAND_COLORS.pureWhite;
  const badInkRe = expectWhite ? CHARCOAL_INK : WHITE_INK;
  const offenders: string[] = [];
  for (const file of sourceFiles()) {
    const blocks = styleBlocks(readFileSync(join(REPO, file), 'utf8'));
    for (const [key, body] of blocks) {
      if (!BRAND_FILL.test(body)) continue;
      if (badInkRe.test(body)) offenders.push(`${file}: ${key} (same object)`);
      for (const suffix of INK_SUFFIXES) {
        const sibling = blocks.get(key + suffix);
        if (sibling && badInkRe.test(sibling))
          offenders.push(`${file}: ${key + suffix} (ink for ${key})`);
      }
    }
  }
  assert.deepEqual(
    offenders,
    [],
    `failing ink on a brand fill — use BRAND_FAMILY.onBrand instead:\n${offenders.join('\n')}`,
  );
});

test('the scan can see a violation it is given', () => {
  const expectWhite = BRAND_FAMILY.onBrand === BRAND_COLORS.pureWhite;
  const sampleInk = expectWhite ? 'charcoalBlack' : 'pureWhite';
  const badInkRe = expectWhite ? CHARCOAL_INK : WHITE_INK;
  const sample = `export const styles = StyleSheet.create({
  pill: {
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  pillText: {
    color: BRAND_COLORS.${sampleInk},
  },
});`;
  const blocks = styleBlocks(sample);
  assert.ok(BRAND_FILL.test(blocks.get('pill') ?? ''));
  assert.ok(badInkRe.test(blocks.get('pillText') ?? ''));
});

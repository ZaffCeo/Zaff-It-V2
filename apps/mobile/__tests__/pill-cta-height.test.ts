/**
 * The Basket button can never be taller than the band the notch leaves it.
 *
 * It used to be a flat 40dp inside a band of `PILL_HEIGHT - dip`, which is 28dp on a
 * 385dp phone — 12dp of button overflowed into the crescent. Arithmetic, not taste:
 * these tests pin the clamp so the numbers cannot drift back.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  PILL_CTA_CEILING,
  SADDLE_HEIGHT,
  pillCtaHeight,
  saddleGeometry,
} from '../src/core/navigation/docks/saddleGeometry.ts';
import { notchGeometry } from '../src/core/navigation/notchGeometry.ts';

const discRise = notchGeometry(1, 0).discRise;

test('a short band shrinks the button instead of letting it overflow', () => {
  const geo = saddleGeometry(361, SADDLE_HEIGHT, discRise);
  const band = SADDLE_HEIGHT - geo.dip;
  const height = pillCtaHeight(band);
  assert.ok(height < band, `button ${height} must fit inside band ${band}`);
  assert.ok(height > 0);
});

test('a roomy band keeps the shipped 40dp, it does not grow', () => {
  assert.equal(pillCtaHeight(200), PILL_CTA_CEILING);
});

test('the ceiling here matches the shipped button height in pillTheme', async () => {
  const theme = await import('node:fs').then((fs) =>
    fs.readFileSync(new URL('../src/core/cart/pill/pillTheme.ts', import.meta.url), 'utf8'),
  );
  assert.match(theme, new RegExp(`export const PILL_CTA_HEIGHT = ${PILL_CTA_CEILING};`));
});

test('the button never shrinks below a 26dp thumb target', () => {
  assert.equal(pillCtaHeight(10), 26);
  assert.equal(pillCtaHeight(0), PILL_CTA_CEILING, 'unknown geometry must not guess small');
  assert.equal(pillCtaHeight(Number.NaN), PILL_CTA_CEILING);
});

test('every shipped phone width produces a fitting button', () => {
  for (const width of [320, 360, 385, 414, 480]) {
    const geo = saddleGeometry(width, SADDLE_HEIGHT, discRise);
    const band = SADDLE_HEIGHT - geo.dip;
    assert.ok(pillCtaHeight(band) <= band - 4, `width ${width}: band ${band}`);
  }
});

/**
 * Guards the UI separation and glassmorphism upgrades so product cards never silently revert to
 * borderless, shadowless rectangles blending into the `#FDFBF7` canvas and frosted tokens stay
 * translucent with crisp warm stone perimeters.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import {
  CARD_EDGE_TOKENS,
  CARD_ELEVATION_STRONG,
  CARD_SHADOW,
  GLASS_SURFACE,
  PILL_SHADOW,
} from '../../../packages/shared/src/warm.ts';

const SRC = join(import.meta.dirname, '..', 'src');
const read = (rel: string) => readFileSync(join(SRC, rel), 'utf8');

test('shared warm elevation and glassmorphism tokens define clear separation from cream canvas', () => {
  assert.ok(CARD_SHADOW.shadowOpacity >= 0.08, 'CARD_SHADOW needs >= 0.08 opacity to stand off cream');
  assert.ok(CARD_SHADOW.elevation >= 3, 'CARD_SHADOW needs >= 3 Android elevation');
  assert.ok(
    CARD_ELEVATION_STRONG.shadowOpacity > CARD_SHADOW.shadowOpacity,
    'strong elevation lifts above standard card shadow',
  );
  assert.ok(PILL_SHADOW.elevation >= 4);
  assert.match(CARD_EDGE_TOKENS.webShadow, /inset 0 1px 0/);
  assert.match(CARD_EDGE_TOKENS.webShadowStrong, /inset 0 1px 0/);
  assert.match(GLASS_SURFACE.light.blur, /blur\(/);
  assert.match(GLASS_SURFACE.light.fill, /^rgba\(/);
  assert.match(GLASS_SURFACE.dark.fill, /^rgba\(/);
});

test('compact home row cards retain explicit 1px border and raised depth shadow', () => {
  const homeStyles = read('features/home/homeStyles.ts');
  const rowCardStart = homeStyles.indexOf('  rowCard: {');
  const rowCardEnd = homeStyles.indexOf('  rowCardVisual:', rowCardStart);
  const rowCardBlock = homeStyles.slice(rowCardStart, rowCardEnd);

  assert.match(rowCardBlock, /borderWidth:\s*1/, 'rowCard must always draw a 1px perimeter border');
  assert.match(
    rowCardBlock,
    /CARD\.raised/,
    'rowCard must use raised depth instead of flat 0-elevation layer',
  );

  const compactCard = read('features/home/components/CompactProductCard.tsx');
  assert.match(compactCard, /borderStrong/, 'CompactProductCard perimeter uses borderStrong');
  assert.match(compactCard, /usePressSpring/, 'CompactProductCard applies tactile press spring');
  assert.match(compactCard, /<PopInView/, 'CompactProductCard morphs Add/Stepper with PopInView');
});

test('2-column ProductCard and category tiles carry elevated contrast and press feedback', () => {
  const productCard = read('features/home/components/ProductCard.tsx');
  assert.match(productCard, /borderColor:\s*surface\.borderStrong/);
  assert.match(productCard, /shadowOpacity:\s*0\.09/);
  assert.match(productCard, /elevation:\s*4/);
  assert.match(productCard, /scale:\s*0\.97/);

  const categoryStyles = read('features/catalogue/components/categoryGridStyles.ts');
  const cardStart = categoryStyles.indexOf('  card: {');
  const cardEnd = categoryStyles.indexOf('  cardImageWrap:', cardStart);
  const cardBlock = categoryStyles.slice(cardStart, cardEnd);
  assert.match(cardBlock, /borderWidth:\s*1/);
  assert.match(cardBlock, /CARD_SHADOW/);
  assert.match(cardBlock, /webShadow/);
});

test('header and search chrome use frosted translucent glass tokens', () => {
  const headerTheme = read('features/home/components/header/headerTheme.ts');
  assert.match(headerTheme, /glass:\s*'rgba\(/);
  assert.match(headerTheme, /hairline:\s*'rgba\(/);

  const searchTheme = read('features/search/searchTheme.ts');
  assert.match(searchTheme, /GLASS_FILL\s*=\s*'rgba\(/);
  assert.match(searchTheme, /PILL_FILL\s*=\s*'rgba\(/);

  const checkoutFooter = read('screens/customer/cart/CheckoutFooter.tsx');
  assert.match(checkoutFooter, /GLASS_SURFACE\.light\.fillStrong/);
  assert.match(checkoutFooter, /GLASS_SURFACE\.light\.blur/);
});

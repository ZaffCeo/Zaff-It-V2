/**
 * Who is allowed to ignore the phone's text-size setting, and why.
 *
 * ── WHERE THIS CAME FROM ────────────────────────────────────────────────────
 * `allowFontScaling={false}` appeared 32 times, in 16 files, with a written
 * reason in exactly one of them (`PillTotals`). Nobody could say whether a given
 * opt-out was a deliberate fixed-size affordance — the "+" inside a 28dp pill
 * cannot grow without clipping — or the price on a product card, which is the
 * number the whole screen exists to show. A low-vision user who set 150% text
 * found the shelf furniture grown and the price unchanged.
 *
 * ── THE SPLIT THAT CAME OUT OF READING ALL 32 ───────────────────────────────
 * Legitimate: a glyph or a label inside a container with a fixed height, where
 * growth can only clip. `ProductCard`'s ADD label, the stepper's quantity, the
 * discount chip, the tab-bar caption, the badge count, the PIN.
 * Not legitimate: money. The two numbers on `ProductCard` now scale to 1.25×
 * (`maxFontSizeMultiplier`, with `numberOfLines={1}` so a long price ellipsises
 * instead of pushing the ADD pill off the card). 1.25 is the cap that keeps the
 * 2-column grid intact; 2× on a 17pt price wraps a four-digit rupee amount.
 *
 * The table is the ratchet: a new `allowFontScaling={false}` fails until it is
 * named here with its reason, and a file that drops one fails until its number
 * comes down too — the reason must not outlive the code it explains.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');

/** Every opt-out, with the thing that would clip if it grew. */
const FIXED_SIZE: Record<string, { count: number; why: string }> = {
  'features/home/components/ProductCard.tsx': {
    count: 4,
    why: 'discount chip, OUT OF STOCK tag, stepper quantity and the ADD label — all inside pills with a fixed height',
  },
  'screens/customer/reuse/ReuseHandoverStrip.tsx': {
    count: 3,
    why: 'the handover strip is a fixed-height summary; the PIN must not reflow into two lines',
  },
  'core/navigation/docks/StaffDock.tsx': {
    count: 3,
    why: 'dock badge counts and captions sized against a fixed dock height',
  },
  'screens/customer/reuse/ReuseChatThreadScreen.tsx': {
    count: 2,
    why: 'the deal amount and its caption sit in a fixed-height deal strip',
  },
  'features/home/components/banner/PeekingBannerCarousel.tsx': {
    count: 2,
    why: 'banner title and subtitle are composited over fixed artwork',
  },
  'features/home/components/FeedStyleSlots.tsx': {
    count: 2,
    why: 'style slots are fixed-height by design — they are the rhythm of the feed',
  },
  'core/navigation/components/TabBarItem.tsx': {
    count: 2,
    why: 'tab caption and its badge inside the fixed tab bar',
  },
  'core/cart/pill/PillThumbnails.tsx': {
    count: 2,
    why: 'thumbnails overlapped inside the 56dp pill',
  },
  'core/cart/pill/PillSummary.tsx': { count: 2, why: 'summary columns share the pill height' },
  'core/cart/pill/PillCta.tsx': {
    count: 2,
    why: 'CTA label and its arrow, inside a fixed-height pill',
  },
  'features/home/components/CompactProductCard.tsx': {
    count: 1,
    why: 'the ADD label in the compact row',
  },
  'features/catalog/pdp/PdpStickyBar.tsx': { count: 1, why: 'stepper quantity in the sticky bar' },
  'core/navigation/components/ZaffDisc.tsx': { count: 1, why: 'initials centred in a fixed disc' },
  'core/cart/pill/PillTotals.tsx': {
    count: 1,
    why: 'total inside the pill; the screen reader reads it as the summary',
  },
  'core/cart/components/ThumbnailPuff.tsx': {
    count: 1,
    why: 'decorative puff sized to the thumbnail',
  },
  'core/cart/components/CartFlightLayer.tsx': {
    count: 1,
    why: 'the flight animation draws at a fixed size',
  },
};

const sourceFiles = (): string[] =>
  execFileSync('git', ['ls-files', 'apps/mobile/src'], { cwd: root, encoding: 'utf8' })
    .trim()
    .split('\n')
    .filter((f) => f.endsWith('.tsx'));

test('every file that ignores the text-size setting says what would clip', () => {
  const found = new Map<string, number>();
  for (const rel of sourceFiles()) {
    const n =
      readFileSync(join(root, rel), 'utf8').match(/allowFontScaling=\{false\}/g)?.length ?? 0;
    if (n > 0) found.set(rel.replace('apps/mobile/src/', ''), n);
  }

  const drift: string[] = [];
  for (const [file, n] of found) {
    const declared = FIXED_SIZE[file];
    if (!declared)
      drift.push(`${file}: ${n} new opt-out(s), not in the table — say what would clip`);
    else if (declared.count !== n)
      drift.push(`${file}: ${n}, table says ${declared.count} — update the number and its reason`);
  }
  for (const [file, { count }] of Object.entries(FIXED_SIZE)) {
    if (!found.has(file)) drift.push(`${file}: no opt-outs left — delete its entry (was ${count})`);
  }

  assert.deepEqual(
    drift,
    [],
    `text-scaling opt-outs moved (a11y-text-scaling.test.ts):\n  ${drift.join('\n  ')}`,
  );
});

test('the price on a product card scales, capped so the grid survives', () => {
  const src = readFileSync(
    join(root, 'apps/mobile/src/features/home/components/ProductCard.tsx'),
    'utf8',
  );
  const priceBlock = src.slice(src.indexOf('styles.price, { color: surface.textPrimary }'));
  const tag = priceBlock.slice(0, priceBlock.indexOf('>') + 1);
  assert.match(
    tag,
    /maxFontSizeMultiplier=\{1\.25\}/,
    'the selling price must follow the phone text size, up to 1.25×',
  );
  assert.match(
    tag,
    /numberOfLines=\{1\}/,
    'capped growth still needs one line, or the ADD pill is pushed off the card',
  );
  assert.doesNotMatch(
    tag,
    /allowFontScaling=\{false\}/,
    'a price that ignores the text-size setting is the bug this test exists for',
  );
});

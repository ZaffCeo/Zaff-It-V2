/**
 * Five palettes, and none of them may be a lie.
 *
 * Every claim written in `palette.ts` as prose ("white on brand 5.02:1", "ΔE
 * 11.1 from the nearest competitor") is measured here. A brand value changed
 * without re-measuring fails this test with the real number in the message —
 * which is the only reason to trust a comment that quotes a ratio.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AA_TEXT, deltaEOk, contrast } from '../../../packages/shared/src/color.ts';
import {
  ACTIVE_PALETTE_ID,
  PALETTE,
  PALETTES,
  type PaletteEntry,
} from '../../../packages/shared/src/palette.ts';
import { deriveBrand, deriveCreamSurfaces } from '../../../packages/shared/src/theme.ts';
import { GOLD_3D, INK_ON_GOLD, TAB_DOT } from '../src/core/navigation/docks/dockTheme.ts';

/**
 * The marks a customer sees beside ours on the same phone, as published hexes.
 *
 * The *colours* are the finding; the names are not this repo's to repeat. Each
 * entry is keyed by the hue it is (`rivalGold`, `rivalMagenta`, …) so the measured
 * numbers below stay checkable without naming another company anywhere in the
 * source tree.
 */
const RIVALS: Record<string, string> = {
  rivalGold: '#F8CB46',
  rivalMagenta: '#FF2D55',
  rivalPurple: '#950EDB',
  rivalOrange: '#FC8019',
  rivalLime: '#A5CD39',
  rivalRed: '#E23744',
};

const entries = Object.entries(PALETTES) as [string, PaletteEntry][];

const nearestRival = (brand: string): { name: string; distance: number } => {
  const sorted = Object.entries(RIVALS)
    .map(([name, hex]) => ({ name, distance: deltaEOk(brand, hex) }))
    .sort((a, b) => a.distance - b.distance);
  return sorted[0];
};

test('the active palette exists and is the one being derived', () => {
  assert.ok(ACTIVE_PALETTE_ID in PALETTES, `"${ACTIVE_PALETTE_ID}" is not in PALETTES`);
  assert.equal(PALETTE.brand, PALETTES[ACTIVE_PALETTE_ID].spec.brand);
  assert.equal(PALETTE.canvas, PALETTES[ACTIVE_PALETTE_ID].spec.canvas);
});

test('every palette documents itself', () => {
  assert.ok(entries.length >= 4, 'a palette registry with fewer than four options is not a choice');
  for (const [id, entry] of entries) {
    assert.equal(entry.id, id, `${id} has a mismatched id`);
    assert.ok(entry.name.length > 2, `${id} has no name`);
    assert.ok(entry.character.length > 10, `${id} does not describe its character`);
    assert.ok(entry.why.length > 40, `${id} has no measured rationale`);
    assert.match(entry.spec.brand, /^#[0-9A-F]{6}$/i, `${id} brand is not a hex`);
  }
});

test('every palette is readable without hand-picked ink', () => {
  for (const [id, entry] of entries) {
    const brand = deriveBrand(entry.spec);
    const cream = deriveCreamSurfaces(entry.spec);

    const onBrand = contrast(brand.onBrand, entry.spec.brand);
    assert.ok(
      onBrand >= AA_TEXT,
      `${id}: ink on brand is ${onBrand.toFixed(2)}:1, needs ${AA_TEXT} (engine picked ${brand.onBrand})`,
    );

    const inkOnCanvas = contrast(cream.textPrimary, cream.background);
    assert.ok(inkOnCanvas >= 7, `${id}: body ink on the page is only ${inkOnCanvas.toFixed(2)}:1`);

    const mutedOnCanvas = contrast(cream.textMuted, cream.background);
    assert.ok(
      mutedOnCanvas >= AA_TEXT,
      `${id}: muted ink on the page is ${mutedOnCanvas.toFixed(2)}:1, needs ${AA_TEXT}`,
    );

    const brandTextOnCanvas = contrast(brand.brandText, cream.background);
    assert.ok(
      brandTextOnCanvas >= AA_TEXT,
      `${id}: brand used as text is ${brandTextOnCanvas.toFixed(2)}:1 on its own page`,
    );
  }
});

test('a pinned canvas is actually the page', () => {
  for (const [id, entry] of entries) {
    if (entry.spec.canvas === undefined) continue;
    const cream = deriveCreamSurfaces(entry.spec);
    assert.equal(
      cream.background,
      entry.spec.canvas,
      `${id} pins canvas ${entry.spec.canvas} but the page renders ${cream.background}`,
    );
  }
});

test('the palette we left is measurably the rival gold, and the one we chose is not', () => {
  const old = nearestRival(PALETTES.makrana.spec.brand);
  assert.equal(old.name, 'rivalGold', `the old gold's nearest rival is now ${old.name}`);
  assert.ok(
    old.distance < 6,
    `#FFC703 is ${old.distance.toFixed(1)} from the rival gold — the finding this registry exists to record`,
  );

  for (const [id, entry] of entries) {
    if (id === 'makrana') continue;
    const near = nearestRival(entry.spec.brand);
    assert.ok(
      near.distance >= 8,
      `${id} is only ΔE ${near.distance.toFixed(1)} from ${near.name} — too close to a neighbour`,
    );
  }
});

test('the chrome metal follows the brand, and its ink is readable', () => {
  // The dock's gold is the same material as the brand, not a leftover hex:
  // when the palette moved to saffron, a literal gold dock read as a second app.
  const middle = deltaEOk(GOLD_3D[1], PALETTE.brand);
  assert.ok(middle < 2, `dock gold is ΔE ${middle.toFixed(1)} from the brand`);

  const spread = deltaEOk(GOLD_3D[0], GOLD_3D[2]);
  assert.ok(spread > 10, `the metal spans only ΔE ${spread.toFixed(1)} — that is a flat fill`);

  // The add pill and the stepper digits sit on this material.
  const inkOnGold = contrast(INK_ON_GOLD, GOLD_3D[1]);
  assert.ok(
    inkOnGold >= AA_TEXT,
    `ink on the brand is ${inkOnGold.toFixed(2)}:1 — the stepper digits sit on it`,
  );

  assert.equal(TAB_DOT, GOLD_3D[2]);
});

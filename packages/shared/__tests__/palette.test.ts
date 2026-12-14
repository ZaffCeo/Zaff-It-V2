/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  PALETTE ENGINE TESTS
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The contract that makes "one hex re-themes the app" safe to promise:
 *
 *  1. The engine is deterministic — same input, same output, every build.
 *  2. Every state of every brand colour is readable (AA), on light and dark.
 *  3. Semantic colours NEVER move with the brand.
 *  4. The old token names still resolve to the new derived values.
 *  5. Perceptual operations behave like perception (lighten lightens, etc.).
 *
 * Run: node --test packages/shared/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { DARK_BASE, PALETTE, PALETTES, PALETTE_PRESETS, SEMANTIC } from '../src/palette.ts';

/**
 * A palette that is deliberately as unlike the active brand as one of ours gets.
 * The tests below are proving *brand-independence*; naming a fixed hue here
 * ("indigo") made them break the day the active palette changed, which is the
 * opposite of what they are for.
 */
const COUNTER_BRAND = PALETTES.teal.spec;
import {
  AA_LARGE,
  AA_TEXT,
  contrast,
  deriveBrand,
  deriveCreamSurfaces,
  deriveDarkSurfaces,
  deriveGradients,
  deriveLegacyAliases,
  deriveLightSurfaces,
  deriveSemantics,
  deriveTheme,
  hexToOklch,
  isHex,
  shade,
  tint,
} from '../src/theme.ts';
import {
  blend,
  composite,
  ensureContrast,
  hexToOklch as coreHexToOklch,
  oklchToHex,
  parseHex,
  toHex,
} from '../src/color.ts';

const PRESETS = Object.entries(PALETTE_PRESETS);
const HEX = /^#[0-9A-F]{6}$/;

// ── 1. determinism ─────────────────────────────────────────────────────────

test('derivation is deterministic across repeated calls', () => {
  for (const [name, spec] of PRESETS) {
    assert.deepEqual(
      deriveTheme(spec),
      deriveTheme(spec),
      `${name} is not deterministic`,
    );
  }
});

test('a one-value spec is enough to build a complete theme', () => {
  for (const [name, spec] of PRESETS) {
    const t = deriveTheme(spec);
    const flat = [
      t.brand.brand,
      t.brand.brandHover,
      t.brand.brandPressed,
      t.brand.brandLight,
      t.brand.brandDark,
      t.brand.onBrand,
      t.brand.brandInk,
      t.light.canvas,
      t.light.textPrimary,
      t.light.textMuted,
      t.dark.background,
      t.dark.textPrimary,
      t.cream.background,
    ];
    for (const value of flat) {
      assert.match(String(value), HEX, `${name}: "${value}" is not a hex colour`);
    }
  }
});

test('every preset ships only a brand hex — no hand-picked ink', () => {
  for (const [name, spec] of PRESETS) {
    assert.ok(isHex(spec.brand), `${name} brand is not a hex: ${spec.brand}`);
    assert.equal(
      spec.onBrand,
      undefined,
      `${name} hand-picks onBrand — the engine must measure it`,
    );
  }
});

// ── 2. readability is enforced, not hoped ──────────────────────────────────

test('ink on the brand fill clears AA for every preset and every state', () => {
  for (const [name, spec] of PRESETS) {
    const b = deriveBrand(spec);
    for (const [state, fill] of [
      ['rest', b.brand],
      ['hover', b.brandHover],
      ['pressed', b.brandPressed],
      ['light', b.brandLight],
    ] as const) {
      const ratio = contrast(b.onBrand, fill);
      assert.ok(
        ratio >= AA_TEXT,
        `${name} ${state}: ${b.onBrand} on ${fill} = ${ratio.toFixed(2)}:1 < 4.5`,
      );
    }
  }
});

test('body and caption text clear AA on every light surface', () => {
  for (const [name, spec] of PRESETS) {
    const light = deriveLightSurfaces(spec);
    const cream = deriveCreamSurfaces(spec);
    for (const bg of [light.canvas, cream.background, light.surface1]) {
      for (const fg of [light.textPrimary, light.textSecondary, light.textMuted]) {
        const ratio = contrast(fg, bg);
        assert.ok(
          ratio >= AA_TEXT,
          `${name}: ${fg} on ${bg} = ${ratio.toFixed(2)}:1 < 4.5`,
        );
      }
    }
  }
});

test('muted captions stay readable on the darkest light fill (surface3)', () => {
  // The regression the checker caught: a caption that passes on cream can fail
  // on a pressed chip. textMuted is therefore enforced against surface3.
  for (const [name, spec] of PRESETS) {
    const light = deriveLightSurfaces(spec);
    const ratio = contrast(light.textMuted, light.surface3);
    assert.ok(
      ratio >= AA_TEXT,
      `${name}: muted on surface3 = ${ratio.toFixed(2)}:1 < 4.5`,
    );
  }
});

test('dark chrome text clears AA on every dark surface', () => {
  for (const [name, spec] of PRESETS) {
    const dark = deriveDarkSurfaces(spec);
    for (const bg of [dark.background, dark.surface1, dark.surface2, dark.surface3]) {
      for (const fg of [dark.textPrimary, dark.textSecondary, dark.textMuted]) {
        const ratio = contrast(fg, bg);
        assert.ok(
          ratio >= AA_TEXT,
          `${name}: ${fg} on ${bg} = ${ratio.toFixed(2)}:1 < 4.5`,
        );
      }
    }
  }
});

test('brand stays visible as an accent on charcoal', () => {
  for (const [name, spec] of PRESETS) {
    const b = deriveBrand(spec);
    const ratio = contrast(b.brandOnDark, DARK_BASE);
    assert.ok(
      ratio >= AA_LARGE,
      `${name}: brandOnDark ${b.brandOnDark} on ${DARK_BASE} = ${ratio.toFixed(2)}:1 < 3`,
    );
  }
});

// ── 3. semantics never follow the brand ────────────────────────────────────

test('semantic colours are identical in every theme', () => {
  const reference = deriveSemantics();
  for (const [name, spec] of PRESETS) {
    const t = deriveTheme(spec);
    for (const key of ['success', 'warning', 'danger', 'info', 'premium'] as const) {
      assert.equal(
        t.semantics[key].base,
        reference[key].base,
        `${name}: semantic "${key}" moved with the brand`,
      );
      assert.equal(t.semantics[key].surface, reference[key].surface);
    }
  }
});

test('semantic text is readable on white, on its tint, and on charcoal', () => {
  const s = deriveSemantics();
  for (const key of ['success', 'warning', 'danger', 'info'] as const) {
    const ramp = s[key];
    for (const [label, fg, bg] of [
      ['on white', ramp.textOnLight, '#FFFFFF'],
      ['on tint', ramp.textOnSurface, ramp.surface],
      ['on dark', ramp.textOnDark, DARK_BASE],
    ] as const) {
      const ratio = contrast(fg, bg);
      assert.ok(
        ratio >= AA_TEXT,
        `${key} ${label}: ${fg} on ${bg} = ${ratio.toFixed(2)}:1 < 4.5`,
      );
    }
  }
});

test('success is green in every theme, danger is red in every theme', () => {
  for (const [name, spec] of PRESETS) {
    const t = deriveTheme(spec);
    const success = hexToOklch(t.semantics.success.base);
    const danger = hexToOklch(t.semantics.danger.base);
    // Green sits around 140–160° in OKLCH, red near 20–30°.
    assert.ok(
      success.h > 120 && success.h < 170,
      `${name}: success hue ${success.h.toFixed(0)}° is not green`,
    );
    assert.ok(
      danger.h < 40 || danger.h > 350,
      `${name}: danger hue ${danger.h.toFixed(0)}° is not red`,
    );
  }
});

test('the brand is never accidentally used as a success state', () => {
  // A brand that IS the success colour would make "Delivered" look like
  // marketing. The presets must not collide by hue.
  for (const [name, spec] of PRESETS) {
    const brand = hexToOklch(spec.brand);
    const success = hexToOklch(SEMANTIC.success);
    const hueGap = Math.min(
      Math.abs(brand.h - success.h),
      360 - Math.abs(brand.h - success.h),
    );
    assert.ok(hueGap > 12 || brand.c < 0.02, `${name}: brand hue too close to success`);
  }
});

// ── 4. legacy compatibility ────────────────────────────────────────────────

test('legacy names resolve to the derived values, not stale gold', () => {
  const aliases = deriveLegacyAliases(PALETTE);
  const t = deriveTheme(PALETTE);

  assert.equal(aliases.goldenYellow, t.brand.brand);
  assert.equal(aliases.goldenYellowPressed, t.brand.brandPressed);
  assert.equal(aliases.goldSoft, t.brand.brandSoft);
  assert.equal(aliases.charcoalBlack, DARK_BASE);
  assert.equal(aliases.pureWhite, '#FFFFFF');
  // Semantic aliases point at states, never at the brand.
  assert.equal(aliases.electricGreen, t.semantics.success.base);
  assert.equal(aliases.coralRed, t.semantics.danger.base);
});

test('legacy aliases follow a re-brand (a counter-brand is not the active brand)', () => {
  const indigo = deriveLegacyAliases(COUNTER_BRAND);
  const gold = deriveLegacyAliases(PALETTE);
  assert.notEqual(
    indigo.goldenYellow,
    gold.goldenYellow,
    'goldenYellow did not follow the brand',
  );
  // …but success did not move.
  assert.equal(indigo.electricGreen, gold.electricGreen);
});

// ── 5. perceptual operations ───────────────────────────────────────────────

test('tint lightens and shade darkens in perceptual lightness', () => {
  for (const [name, spec] of PRESETS) {
    const base = hexToOklch(spec.brand).l;
    assert.ok(hexToOklch(tint(spec.brand, 0.2)).l > base, `${name}: tint did not lighten`);
    assert.ok(hexToOklch(shade(spec.brand, 0.2)).l < base, `${name}: shade did not darken`);
  }
});

test('tint and shade preserve hue — no drifting toward cream or periwinkle', () => {
  for (const [name, spec] of PRESETS) {
    const { h } = hexToOklch(spec.brand);
    const lighter = hexToOklch(tint(spec.brand, 0.35));
    let gap = Math.abs(lighter.h - h);
    if (gap > 180) gap = 360 - gap;
    // Gamut mapping may nudge hue slightly; it must not change the colour.
    assert.ok(gap < 12, `${name}: hue drifted ${gap.toFixed(1)}° on tint`);
  }
});

test('sRGB ↔ OKLCH round-trips within one channel step', () => {
  const samples = ['#FFC703', '#4F46E5', '#0D9488', '#000000', '#FFFFFF', '#FF6A00'];
  for (const hex of samples) {
    const back = oklchToHex(coreHexToOklch(hex));
    const a = parseHex(hex);
    const b = parseHex(back);
    for (let i = 0; i < 3; i += 1) {
      assert.ok(
        Math.abs(a[i] - b[i]) <= 2,
        `${hex} → ${back} drifted at channel ${i}`,
      );
    }
  }
});

test('out-of-gamut colours map by reducing chroma, never clipping hue', () => {
  // Impossibly saturated cyan at high lightness: must come back pale cyan.
  const extreme = oklchToHex({ l: 0.85, c: 0.4, h: 195 });
  assert.match(extreme, HEX);
  const back = hexToOklch(extreme);
  assert.ok(Math.abs(back.h - 195) < 20, `hue changed to ${back.h.toFixed(0)}°`);
  assert.ok(back.l > 0.8, `lightness changed to ${back.l.toFixed(2)}`);
});

test('blending happens in linear light, not sRGB', () => {
  // Linear-light mid-grey is much brighter than the sRGB midpoint; if this ever
  // reverts to naive sRGB averaging the value snaps to #808080.
  const mid = blend('#000000', '#FFFFFF', 0.5);
  assert.notEqual(mid, '#808080');
  assert.ok(parseHex(mid)[0] > 120, `linear midpoint ${mid} looks like sRGB averaging`);
});

test('translucent colours are composited before contrast is measured', () => {
  const translucent = 'rgba(0, 0, 0, 0.5)';
  // Half-black over white is mid-grey: ~4:1 is plausible, 21:1 is not.
  const ratio = contrast(translucent, '#FFFFFF');
  assert.ok(ratio > 3 && ratio < 8, `composited ratio ${ratio.toFixed(2)} is implausible`);
  assert.match(composite(translucent, '#FFFFFF'), HEX);
});

test('ensureContrast moves a colour until it clears the target', () => {
  const faint = tint(SEMANTIC.success, 0.9);
  assert.ok(contrast(faint, '#FFFFFF') < AA_TEXT, 'fixture is already readable');
  const fixed = ensureContrast(faint, '#FFFFFF', AA_TEXT);
  assert.ok(
    contrast(fixed, '#FFFFFF') >= AA_TEXT,
    `ensureContrast returned ${fixed} at ${contrast(fixed, '#FFFFFF').toFixed(2)}:1`,
  );
});

test('hex parsing rejects non-colours and accepts short form', () => {
  assert.deepEqual(parseHex('#fff'), [255, 255, 255]);
  assert.deepEqual(parseHex('0f0'), [0, 255, 0]);
  assert.equal(toHex([1, 2, 3]), '#010203');
  assert.throws(() => parseHex('rebeccapurple'), /not a hex/i);
  assert.throws(() => parseHex('#GGGGGG'), /not a hex/i);
});

// ── 6. gradients & glow follow the brand ───────────────────────────────────

test('brand gradients are built from the brand, not from the active hue', () => {
  const gold = deriveGradients(PALETTE);
  const indigo = deriveGradients(COUNTER_BRAND);
  assert.notDeepEqual(gold.brand, indigo.brand);
  // Charcoal is chrome and must not move.
  assert.deepEqual(gold.charcoal, indigo.charcoal);
  // Success gradient is fixed.
  assert.deepEqual(gold.green, indigo.green);
});

test('gradient stops are all valid colours', () => {
  for (const [name, spec] of PRESETS) {
    const g = deriveGradients(spec);
    for (const stop of [...g.brand, ...g.brandWarm, ...g.brandHalo]) {
      assert.match(String(stop), HEX, `${name}: bad gradient stop ${stop}`);
    }
  }
});

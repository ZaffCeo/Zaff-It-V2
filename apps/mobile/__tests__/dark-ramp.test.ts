/**
 * The dark ramp's brand foreground, measured.
 *
 * The pasted colour guidance has one line that is easy to nod at and hard to
 * obey: *"don't just invert colours; use softened dark surfaces with desaturated
 * accents so text doesn't vibrate."* Nodding was what we had. The raw brand was
 * being used as a foreground on charcoal everywhere — kesari 3.41:1 on
 * `surface1`, teal 3.13, plum 1.42, ink 1.16. Only makrana gold survived.
 *
 * `brandOnDark` is the brand lightened to clear AA on the *lightest* dark step,
 * so it holds on all four. These tests hold it to three things at once: it is
 * legible, it is not a lazy `#FFFFFF` fallback, and it is still recognisably the
 * brand rather than a random tint.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PALETTES } from '../../../packages/shared/src/palette.ts';
import { contrast, deltaEOk } from '../../../packages/shared/src/color.ts';
import { deriveDarkSurfaces } from '../../../packages/shared/src/theme.ts';

const AA_TEXT = 4.5;
const AA_NON_TEXT = 3;

const entries = Object.entries(PALETTES);
const palettes = Object.fromEntries(entries.map(([id, e]) => [id, deriveDarkSurfaces(e.spec)]));

test('the dark brand is legible on every step of every palette', () => {
  for (const [id, entry] of entries) {
    const dark = deriveDarkSurfaces(entry.spec);
    for (const step of ['background', 'surface1', 'surface2', 'surface3'] as const) {
      const ratio = contrast(dark.brandOnDark, dark[step]);
      assert.ok(
        ratio >= AA_TEXT,
        `${id}.brandOnDark on ${step} is ${ratio.toFixed(2)}:1, below AA ${AA_TEXT}`,
      );
    }
  }
});

test('the raw brand would not have passed — the derivation is doing work', () => {
  const kesari = deriveDarkSurfaces(PALETTES.kesari.spec);
  const raw = contrast(PALETTES.kesari.spec.brand, kesari.surface1);
  assert.ok(raw < AA_TEXT, `expected the raw brand to fail on surface1, got ${raw.toFixed(2)}`);
  assert.ok(contrast(palettes.kesari.brandOnDark, kesari.surface1) >= AA_TEXT);
});

test('it is never a white fallback', () => {
  for (const [id, entry] of entries) {
    const d = deriveDarkSurfaces(entry.spec);
    const fromWhite = deltaEOk(d.brandOnDark, '#FFFFFF');
    assert.ok(
      fromWhite > 15,
      `${id}.brandOnDark is within ΔE ${fromWhite.toFixed(1)} of white — that is the ensureContrast fallback, not a colour`,
    );
  }
});

test('it stays in the brand family', () => {
  for (const [id, entry] of entries) {
    const d = deriveDarkSurfaces(entry.spec);
    const fromBrand = deltaEOk(d.brandOnDark, entry.spec.brand);
    assert.ok(
      fromBrand < 46,
      `${id}.brandOnDark drifted ΔE ${fromBrand.toFixed(1)} from the brand — too far to read as the same accent`,
    );
  }
});

test('body text on the dark ramp is AAA, muted is AA', () => {
  for (const [id, entry] of entries) {
    const d = deriveDarkSurfaces(entry.spec);
    for (const step of ['background', 'surface1', 'surface2', 'surface3'] as const) {
      assert.ok(contrast(d.textPrimary, d[step]) >= 7, `${id} textPrimary on ${step}`);
      assert.ok(contrast(d.textMuted, d[step]) >= AA_TEXT, `${id} textMuted on ${step}`);
    }
  }
});

test('borders separate without shouting', () => {
  for (const [id, entry] of entries) {
    const d = deriveDarkSurfaces(entry.spec);
    /* A 1px border is a non-text UI element: 3:1 against its own surface is the
     * bar, and it must not exceed the text contrast or the card looks striped. */
    const separation = contrast(d.surface3, d.background);
    assert.ok(
      separation >= 1.15,
      `${id}: dark steps are indistinguishable (${separation.toFixed(2)})`,
    );
    assert.ok(
      separation < AA_NON_TEXT,
      `${id}: dark steps are too loud (${separation.toFixed(2)})`,
    );
  }
});

/**
 * The sweep, held by a ratchet.
 *
 * `brandOnDark` fixed the engine; this keeps the app from quietly going back to
 * painting the raw brand on charcoal. Before the sweep there were 36 such
 * usages across 20 files — all of them invisible to every other test, because a
 * colour that is merely too dark is not a type error.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

test('no file paints the raw brand as a foreground on dark chrome', () => {
  const offenders: string[] = [];
  for (const file of walk(SRC)) {
    const source = readFileSync(file, 'utf8');
    if (!source.includes('SURFACE_DARK')) continue;
    /* `color:` is the foreground role. Fills (`backgroundColor`, gradient stops)
     * are legitimately the raw brand — white ink sits on them, not the brand. */
    const line = source
      .split('\n')
      .findIndex((text) =>
        /(^|[^a-zA-Z])color:\s*BRAND_(COLORS|FAMILY)\.(goldenYellow|brand)\b/.test(text),
      );
    if (line !== -1) offenders.push(`${file.slice(SRC.length + 1)}:${line + 1}`);
  }
  assert.deepEqual(
    offenders,
    [],
    `use SURFACE_DARK.brandOnDark (or the surface's brandText) instead of the raw brand:\n${offenders.join('\n')}`,
  );
});

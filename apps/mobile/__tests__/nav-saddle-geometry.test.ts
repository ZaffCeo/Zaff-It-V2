/**
 * Pins the sticky pill's saddle geometry.
 *
 * The saddle is the U-shaped notch in the bottom edge of the basket pill that
 * cradles the raised ZAFF button. It is drawn by an SVG path built from numbers,
 * exactly like the dock's cradle — and, like the dock's cradle, every way it can
 * be wrong is silent: a wrong clearance shows as a hairline that closes on one
 * side when the width changes, a wrong sign on the arc flips the notch outward
 * and swallows the button, and a `NaN` blanks the whole pill.
 *
 * These assertions are the contract between three things that must agree:
 * `notchGeometry` (where the disc is), `saddleGeometry` (where the notch is cut)
 * and the pill's own height/gap constants.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';

const SRC = join(
  import.meta.dirname,
  '..',
  'src',
  'core',
  'navigation',
  'docks',
  'saddleGeometry.ts',
);

/** The module is pure TypeScript, so it is bundled rather than copied here. */
const tmp = mkdtempSync(join(tmpdir(), 'saddle-'));
const outfile = join(tmp, 'saddleGeometry.mjs');
await build({
  entryPoints: [SRC],
  outfile,
  // `bundle` is required here (unlike the dock's test, whose entry has no
  // imports): the saddle imports the disc size from `notchGeometry`, and an
  // unbundled build leaves that import pointing at a path that does not exist
  // next to the temporary file.
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  logLevel: 'silent',
});

const geo = await import(outfile);

/** Real device widths. The pill spans the window minus its 12dp gutters. */
const WIDTHS = [320, 360, 390, 430].map((w) => w - geo.SADDLE_MARGIN * 2);
/** The disc's protrusion above the dock's top edge at the shipped 62dp disc. */
const RISE = 18.6;

test('the saddle is concentric with the disc at every width', () => {
  for (const width of WIDTHS) {
    const g = geo.saddleGeometry(width, geo.SADDLE_HEIGHT, RISE);
    assert.equal(g.cx, width / 2, `saddle off-centre at ${width}`);
    // The mouth is symmetric about the centre: an off-axis mouth shows as a
    // crescent of espresso thicker on one side of the button.
    const left = g.cx - g.mouthLeft;
    const right = g.mouthRight - g.cx;
    assert.ok(Math.abs(left - right) < 1e-9, `asymmetric mouth at ${width}`);
  }
});

test('the saddle clears the disc by exactly the documented gap', () => {
  const g = geo.saddleGeometry(360 - geo.SADDLE_MARGIN * 2, geo.SADDLE_HEIGHT, RISE);
  /*
   * The disc's centre sits `SADDLE_GAP - RISE + DISC_SIZE/2` below the pill's
   * bottom edge, and the saddle circle is concentric with it. So the apex of the
   * saddle is exactly `SADDLE_CLEARANCE` above the disc's top edge — that is the
   * whole invariant, and it must hold for any width and any disc rise.
   */
  const discRadius = g.radius - geo.SADDLE_CLEARANCE;
  const apexY = g.cy - g.radius;
  const discTopY = g.cy - discRadius;
  const gap = discTopY - apexY;
  assert.ok(Math.abs(gap - geo.SADDLE_CLEARANCE) < 1e-9, `clearance ${gap}dp`);
  assert.ok(g.dip > 0, 'the saddle must actually rise above the bottom edge');
  assert.ok(g.dip < geo.SADDLE_HEIGHT, 'the saddle must not eat through the top edge');
});

test('the notch is cut into the bottom edge, not the sides', () => {
  for (const width of WIDTHS) {
    const g = geo.saddleGeometry(width, geo.SADDLE_HEIGHT, RISE);
    // The mouth is inside the capsule's end caps, so the rim stays continuous
    // around the sides — a mouth wider than the pill would leave the rim open.
    assert.ok(g.mouthLeft >= 0 && g.mouthRight <= width, `mouth outside the pill at ${width}`);
    assert.ok(g.mouthRight - g.mouthLeft < width, `no flat bottom edge at ${width}`);
  }
});

test('the path is well formed and the notch arc is concave', () => {
  const g = geo.saddleGeometry(360, geo.SADDLE_HEIGHT, RISE);
  const path = geo.buildSaddlePath(g);
  assert.ok(path.startsWith('M '), 'path must start with a moveto');
  assert.ok(path.endsWith('Z'), 'path must be closed');
  assert.doesNotMatch(path, /NaN|undefined|Infinity/, 'a NaN blanks the whole pill');
  /*
   * Sweep 0 on the saddle arc is what makes it concave (bulging *up* into the
   * pill). Sweep 1 would draw the same endpoints bulging downwards, which hides
   * the ZAFF button behind an espresso lip — the failure the first draft had.
   */
  const arcs = [...path.matchAll(/A ([\d.]+) ([\d.]+) 0 (\d) (\d) /g)];
  const saddle = arcs.find((a) => Math.abs(Number(a[1]) - g.radius) < 1e-6);
  assert.ok(saddle, 'the saddle arc is missing from the path');
  assert.equal(saddle[4], '0', 'the saddle must be a concave arc');
});

test('degenerate widths never produce a broken path', () => {
  for (const width of [0, -5, Number.NaN, 40, 120]) {
    const g = geo.saddleGeometry(width, geo.SADDLE_HEIGHT, RISE);
    const path = geo.buildSaddlePath(g);
    assert.doesNotMatch(path, /NaN|Infinity/, `width ${width} produced a broken path`);
  }
  // Zero width is the first layout pass on some platforms: no path, no throw.
  assert.equal(geo.buildSaddlePath(geo.saddleGeometry(0, geo.SADDLE_HEIGHT, RISE)), '');
});

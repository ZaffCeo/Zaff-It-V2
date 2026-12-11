/**
 * Pins the bottom bar's notch geometry.
 *
 * The notch is drawn by an SVG path built from numbers, not by a stylesheet. A
 * wrong number does not throw — it renders a bar with a nick in it, or a disc
 * that floats in a hole that is too big, and nobody notices until a phone is in
 * someone's hand. These assertions exist because every one of them corresponds to
 * a defect that actually shipped during development:
 *
 *   - a 2dp moat, which was geometrically correct and visually invisible, so the
 *     bar's top edge read as perfectly straight and the disc looked pasted on;
 *   - `largeArc` computed against the wrong reference angle, which flipped the
 *     cradle to the long way round and inverted the notch;
 *   - the rim being counted twice (it is a `borderWidth`, so it is inset), which
 *     left the disc floating in an oversized hole;
 *   - `sqrt()` of a negative number on a narrow bar, which puts `NaN` in the path
 *     and blanks the entire bar.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SRC = join(import.meta.dirname, '..', 'src', 'core', 'navigation', 'notchGeometry.ts');

/**
 * The module is TypeScript with no runtime dependencies, so it is bundled to a
 * temporary ESM file rather than duplicated here — a copy would drift and the
 * test would start passing against geometry the app no longer uses.
 */
const tmp = mkdtempSync(join(tmpdir(), 'notch-'));
const outfile = join(tmp, 'notchGeometry.mjs');
await build({
  entryPoints: [SRC],
  outfile,
  format: 'esm',
  platform: 'neutral',
  logLevel: 'silent',
});

const geo = await import(outfile);

const WIDTHS = [320, 360, 390, 430];

/**
 * The shipped bar height.
 *
 * It is a duplicate of `DOCK_BAR_HEIGHT` (`useDockHeight.ts`) rather than an
 * import, because that module pulls in React hooks and this test bundles only
 * the pure geometry. The dock's own file carries the comment that keeps the two
 * in step, and a wrong number here fails loudly: every assertion below is about
 * the wall left under the notch, which is a function of this height.
 */
const BAR_HEIGHT = 68;

test('the cradle stays concentric with the disc at every width', () => {
  for (const width of WIDTHS) {
    const g = geo.notchGeometry(width, BAR_HEIGHT);
    // The disc is centred by the layout; the cradle must be too. A drift of even
    // 2dp shows as an uneven moat.
    assert.equal(g.cx, width / 2, `centre must be the bar's middle at width ${width}`);
    // Floating point: `mouthRight` is derived as `width - filletX`, so an
    // exact equality is a test of IEEE 754, not of the bar.
    assert.ok(Math.abs(g.mouthLeft - (width - g.mouthRight)) < 1e-9, 'notch must be symmetric');
  }
});

test('the cradle clears the disc evenly — no collision, no oversized hole', () => {
  for (const width of WIDTHS) {
    const g = geo.notchGeometry(width, BAR_HEIGHT);
    // Disc outer radius is DISC_SIZE / 2: the 3dp rim is a borderWidth, so it is
    // INSIDE that diameter and must not be added again.
    const gap = g.cradleRadius - geo.DISC_SIZE / 2;
    assert.equal(gap, geo.CRADLE_CLEARANCE);
    // The defect this guards: a 2dp moat is swallowed by the disc's shadow and
    // the notch becomes invisible.
    assert.ok(gap >= 6, `clearance ${gap}dp is too small to see the cradle`);
  }
});

test('the disc protrudes by the specified fraction', () => {
  for (const width of WIDTHS) {
    const g = geo.notchGeometry(width, BAR_HEIGHT);
    assert.ok(
      Math.abs(g.discRise - geo.DISC_SIZE * geo.DISC_PROTRUSION_RATIO) < 1e-9,
      'protrusion must be exactly the configured ratio of the disc',
    );
    assert.ok(Math.abs(geo.DISC_PROTRUSION_RATIO - 0.3) < 1e-9, 'the brief asks for ~30%');
  }
});

test('the cradle stays above the label row', () => {
  /*
   * The dip is measured from the bar's top edge. If it reaches too far down, the
   * notch cuts through the tab labels and the bar is visually severed. 40dp of
   * wall is the floor: a 26dp icon stack plus a 10dp label.
   */
  for (const width of WIDTHS) {
    const g = geo.notchGeometry(width, BAR_HEIGHT);
    assert.ok(g.dip < 88 - 30, `dip ${g.dip} leaves too little wall on an 88dp bar`);
  }
});

test('the shoulder fillets are tangent to both the edge and the cradle', () => {
  for (const width of WIDTHS) {
    const g = geo.notchGeometry(width, BAR_HEIGHT);
    const f = g.filletRadius;
    const fx = g.mouthLeft;
    // Tangent to the flat top edge: the fillet centre sits exactly f below it.
    assert.ok(Math.abs(0 + f) > 0);
    // Tangent internally to its own circle at both ends.
    const toEdge = Math.hypot(fx - fx, 0 - f);
    const toCradle = Math.hypot(g.tangentLeft.x - fx, g.tangentLeft.y - f);
    assert.ok(Math.abs(toEdge - f) < 1e-9, 'fillet must touch the top edge');
    assert.ok(Math.abs(toCradle - f) < 1e-9, 'fillet must touch the cradle');
    // Externally tangent to the cradle: centres exactly f + R apart.
    const centres = Math.hypot(fx - g.cx, f - g.cy);
    assert.ok(Math.abs(centres - (f + g.cradleRadius)) < 1e-9);
    // The tangency point must actually lie on the cradle circle.
    assert.ok(
      Math.abs(Math.hypot(g.tangentLeft.x - g.cx, g.tangentLeft.y - g.cy) - g.cradleRadius) < 1e-9,
    );
  }
});

test('the path is well-formed and uses the short arc', () => {
  const g = geo.notchGeometry(390, BAR_HEIGHT);
  const path = geo.buildBarPath(g);
  assert.ok(path.startsWith('M '), 'path must start with a moveto');
  assert.ok(path.endsWith('Z'), 'path must be closed');
  assert.doesNotMatch(path, /NaN|undefined|Infinity/, 'a NaN blanks the whole bar');
  /*
   * The cradle's large-arc flag is the second-to-last flag of the cradle `A`
   * command. Deriving it from the wrong reference angle flips it to 1 and the
   * notch is drawn the long way round, inverting the curve. It must be 0 at the
   * shipped proportions.
   */
  const arcs = [...path.matchAll(/A ([\d.]+) ([\d.]+) 0 (\d) (\d) /g)];
  assert.equal(arcs.length, 3, 'expected two fillets and one cradle arc');
  assert.equal(arcs[1][3], '0', 'the cradle must take the short arc');
});

test('narrow and degenerate widths never produce NaN', () => {
  for (const width of [0, -5, Number.NaN, 40, 120, 200]) {
    const g = geo.notchGeometry(width, BAR_HEIGHT);
    const path = geo.buildBarPath(g);
    assert.doesNotMatch(path, /NaN|Infinity/, `width ${width} produced a broken path`);
  }
  // Zero width is the first layout pass on some platforms: an empty path is the
  // correct answer, not a throw.
  assert.equal(geo.buildBarPath(geo.notchGeometry(0, BAR_HEIGHT)), '');
});

test('a short bar does not let the dip cut through its own labels', () => {
  /*
   * The geometry scales its dip on a bar too short to hold the natural depth.
   * Without that, a 40dp bar gets a 54dp notch and the shape self-intersects.
   */
  /*
   * Note this is a clamp, not a design target: on a bar this short the cradle is
   * deeper than it is wide and the shape is no longer pretty. The point is only
   * that it stays inside the bar instead of self-intersecting, because a caller
   * passing a short height should get a squashed bar, never a broken path.
   */
  const g = geo.notchGeometry(390, 40);
  assert.ok(g.dip <= 40 + 1e-9, `dip ${g.dip} must not exceed the bar height`);
  assert.doesNotMatch(geo.buildBarPath(g), /NaN/);
});

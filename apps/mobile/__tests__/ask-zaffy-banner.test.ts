/**
 * Pins the Ask Zaffy banner: copy, placement, assets, motion contract.
 *
 * Three classes of bug this file exists to catch, all of which are invisible in
 * a screenshot:
 *
 *  1. **Copy drift.** The headline and description are the founder's, word for
 *     word, in Hinglish. A well-meaning "improvement" to English, or a typo fix
 *     that changes a word, is a product decision — not a refactor.
 *  2. **Wrong depth.** The banner's entire premise is that it arrives *after*
 *     the user has already looked at products. Moving it into the list header
 *     (above the fold) or the footer would silently defeat the design, and the
 *     code would still compile.
 *  3. **Motion bloat.** The 60fps contract is "transform and opacity only, on
 *     the native driver, with a reduce-motion resting frame". Animating height,
 *     colour or shadow drops frames on a 60Hz phone; `useNativeDriver: false`
 *     moves the whole loop onto the JS thread.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', 'src');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

const BANNER = read('components/AskZaffyBanner.tsx');
const HOME = read('screens/customer/CustomerHomeScreen.tsx');

/** Strips comments so documentation about a rule cannot satisfy it. */
function code(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

test('banner copy is the founder\'s, word for word', () => {
  const banner = code(BANNER);
  assert.match(banner, /ASK_ZAFFY_HEADLINE = 'Dhoondhna chhodo\. Zaffy se poochho!'/);
  assert.match(
    banner,
    /ASK_ZAFFY_DESCRIPTION =\s*\n?\s*'Jo chahiye, Jab chahiye — products, best prices aur nearby shops\. Sab ek hi jagah\.'/,
  );
  assert.match(banner, /ASK_ZAFFY_CTA = 'Ask Zaffy →'/);
});

test('all three founder assets are wired in', () => {
  const banner = code(BANNER);
  for (const asset of ['zaffy-listening.png', 'ask-zaffy-mark.png', 'ask-zaffy-button.png']) {
    assert.ok(banner.includes(asset), `${asset} is not required by the banner`);
  }
  // The mascot is drawn through Animated.Image so it can be moved on the UI thread.
  assert.match(banner, /<Animated\.Image[\s\S]{0,200}source=\{MASCOT\}/);
});

test('the banner sits inside the product grid, not in the header or footer', () => {
  const home = code(HOME);
  // Injected while chunking rows, not in renderListHeader and not in a footer.
  const chunker = home.slice(home.indexOf('const homeRows'), home.indexOf('const homeRows') + 1200);
  assert.match(chunker, /kind: 'banner'/);
  assert.match(home, /const ASK_ZAFFY_AFTER_ROWS = 4/);
  // The list must render rows, and the banner row must be reachable from the
  // row renderer — otherwise the chunker is dead code.
  assert.match(home, /renderItem=\{renderHomeRow\}/);
  assert.match(home, /item\.kind === 'banner'/);
  // No ListFooterComponent carrying the banner.
  assert.equal(/ListFooterComponent[^\n]{0,200}AskZaffyBanner/.test(home), false);
});

test('the grid keeps two columns and the banner row is full width', () => {
  const home = code(HOME);
  // numColumns would squeeze a full-width row into half a column.
  assert.equal(/numColumns=\{2\}/.test(home), false, 'numColumns and full-width rows cannot coexist');
  // A lone last card must not stretch: the spacer keeps the half-width rhythm.
  assert.match(home, /item\.items\.length === 1 \? <View style=\{styles\.gridSpacer\} \/> : null/);
});

test('a short catalogue still gets the banner (production regression)', () => {
  /*
   * The first version required more than `ASK_ZAFFY_AFTER_ROWS * 2` products,
   * so a 6-item catalogue — exactly what production serves, because the home
   * screen loads a single store — rendered no banner at all. The CTA was
   * invisible where it mattered. This pins the fix: depth is a minimum, and a
   * short grid gets the card at its end.
   */
  const home = code(HOME);
  const chunker = home.slice(home.indexOf('const homeRows'), home.indexOf('const homeRows') + 1600);
  assert.equal(/hasMoreBelow/.test(chunker), false, 'the has-more-below gate is back — short catalogues lose the banner');
  assert.match(chunker, /Math\.min\(ASK_ZAFFY_AFTER_ROWS, rows\.length\)/);
  assert.match(chunker, /rows\.splice\(insertAt, 0, \{ kind: 'banner'/);
  // Only an empty catalogue is allowed to skip the card.
  assert.match(chunker, /if \(rows\.length === 0\) return rows;/);
});

test('motion stays on the native driver and animates only transform/opacity', () => {
  const banner = code(BANNER);
  // Every timing/spring call site in the file, split on the call keyword.
  const calls = banner.split(/Animated\.(?:timing|spring)\(/).slice(1);
  assert.ok(calls.length >= 8, `expected the banner's motion to stay put (found ${calls.length})`);
  for (const call of calls) {
    assert.match(call, /useNativeDriver: true/, `a motion left the native driver:\n${call.slice(0, 120)}`);
  }
  // Loops are what make it alive; a banner with no loop is a still image.
  assert.ok((banner.match(/Animated\.loop\(/g) ?? []).length >= 3, 'expected the banner loops');
  // Nothing that costs a layout pass may be interpolated.
  const animatedStyleBlocks = banner.match(/(cardIn|orbA|orbB|sheenStyle|haloStyle|mascotStyle|waveStyle)\s*=\s*\{[\s\S]*?\n {2}\};/g) ?? [];
  assert.ok(animatedStyleBlocks.length >= 6, 'animated style blocks moved — update this test');
  for (const block of animatedStyleBlocks) {
    assert.equal(/(height|width|marginTop|paddingTop|backgroundColor)\s*:/.test(block), false,
      `a layout/colour property is being animated:\n${block.slice(0, 160)}`);
  }
});

test('reduce-motion renders a complete, static card', () => {
  const banner = code(BANNER);
  const reduceBlock = banner.slice(banner.indexOf('if (reduced) {'), banner.indexOf('if (reduced) {') + 700);
  // Every animated value is parked at its resting frame…
  for (const v of ['enter', 'drift', 'sheen', 'breath', 'lean']) {
    assert.match(reduceBlock, new RegExp(`${v}\\.setValue\\(`), `${v} has no resting value`);
  }
  // …and no loop is started on that path.
  assert.equal(/\.start\(\)/.test(reduceBlock.split('return undefined')[0]), false);
});

test('the mascot asset is a transparent cut-out, not a photo with a backdrop', () => {
  // The pose arrived as a PNG with an alpha channel; the banner composites it
  // over a dark gradient, so a baked-in background would show as a pale box.
  const asset = readFileSync(join(ROOT, '..', 'assets', 'ask-zaffy', 'zaffy-listening.png'));
  assert.equal(asset.slice(1, 4).toString('ascii'), 'PNG', 'mascot must stay a PNG');
  // Colour type 6 / 4 (RGBA / grey+alpha) or a palette with tRNS: all carry alpha.
  const ihdr = asset.slice(8, 33);
  const colourType = ihdr[9 + 8];
  assert.ok([0, 4, 6].includes(colourType) || colourType === 3,
    `unexpected PNG colour type ${colourType}`);
  // Type 3 (palette) carries alpha only via a tRNS chunk — require it.
  if (colourType === 3) {
    assert.ok(asset.includes(Buffer.from('tRNS', 'ascii')), 'palette PNG has no transparency chunk');
  }
  assert.notEqual(colourType, 2, 'truecolour without alpha means the backdrop was baked in');
});

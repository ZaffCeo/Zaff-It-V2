/**
 * Home, unboxed: the three corrections the founder sent with a screenshot.
 *
 *  1. **The green promise strip is gone.** "100% Original · 25–30 Min Drop · Mandi
 *     Pricing · COD" sat in a gold panel between the shelves and ReUse, and it was the
 *     loudest rectangle on a page of food. Every one of those four claims is made where
 *     it is checked (the header ETA, the struck MRP, the checkout's COD), so the panel
 *     was 56 dp of repetition.
 *  2. **Nothing on the home path is boxed so tightly that it shrinks.** The ReUse frame
 *     was the worst case — a 16 dp gutter, a 1 dp border and 10 dp of padding taken off a
 *     marketplace that needs width — and it is gone.
 *  3. **The products are the size the big apps sell at.** Two-up tiles at ~160 dp, a
 *     13.5 dp name, a 17 dp price, a 104 dp rail photograph.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(import.meta.dirname, '..', 'src');
const read = (p: string) => readFileSync(join(SRC, p), 'utf8');

const HEADER = read('features/home/components/HomeHeader.tsx');
const STYLES = read('features/home/homeStyles.ts');
const CARD = read('features/home/components/ProductCard.tsx');
const PLAN = read('features/home/feedPlan.ts');

test('the green promise strip is gone from the home screen', () => {
  assert.ok(!/<AssuranceStrip/.test(HEADER), 'the strip is not mounted');
  assert.ok(!/\bhomeAssureOriginal\b/.test(HEADER), 'nor its first chip');
  assert.ok(!/\bhomeAssureMandi\b/.test(HEADER), 'nor "Mandi Pricing"');
  /* The gold panel that held it is gone too — a wrapper with no children is a gap. */
  assert.ok(!/styles\.promoBanner/.test(HEADER), 'the gold panel is removed');
  assert.ok(!/^\s*promoBanner:/m.test(STYLES), 'and its style is deleted, not orphaned');
});

test('the grid is two-up, and the tile is sized like a shop, not a thumbnail', () => {
  assert.match(PLAN, /export const GRID_COLUMNS = 2;/);
  assert.match(PLAN, /export const DEALS_SIZE = 2;/, 'a deals block is still exactly one row');

  const name = CARD.slice(CARD.indexOf('  name: {'), CARD.indexOf('  priceRow: {'));
  assert.match(name, /fontSize: 13\.5/, 'the name is readable at arm’s length');
  assert.match(name, /lineHeight: 19/);

  const price = CARD.slice(CARD.indexOf('  price: {'), CARD.indexOf('  mrp: {'));
  assert.match(price, /fontSize: 17/, 'the price is the card’s second-loudest thing');
  assert.match(price, /fontWeight: '800'/);

  assert.match(CARD, /inset=\{10\}/, 'the pack shot gets breathing space inside its stage');
});

test('the rails grew with the grid', () => {
  assert.match(STYLES, /export const RAIL_CARD_W = 152;/);
  assert.match(STYLES, /rowCardVisual: \{\s*height: 104,/, 'a 104 dp photograph');
  assert.match(STYLES, /rowCardPrice: \{ fontSize: 17/, 'and the same price hierarchy');
});

test('no container frame wraps the ReUse block', () => {
  const ENTRY = read('features/home/components/ReuseEntry.tsx');
  assert.ok(!/styles\.frame/.test(ENTRY), 'the block is a sequence, not a box');
  assert.ok(!/borderColor: WARM\.sandBorder/.test(ENTRY), 'and draws no frame of its own');
});

test('the mid-feed category strip is a row of circles, not a row of boxes', () => {
  const slots = read('features/home/components/FeedSlots.tsx');
  const chip = slots.slice(slots.indexOf('  catChip: {'), slots.indexOf('  catChipEmoji:'));
  assert.match(chip, /width: 84/, 'a shortcut is as wide as its label');
  assert.ok(!/borderWidth/.test(chip), 'the frame was the biggest thing in the tile');
  assert.match(chip, /borderRadius: RADII\.full/, 'on-scale radius, not a literal');

  const circle = slots.slice(slots.indexOf('  catChipIcon: {'), slots.indexOf('  catChipEmoji:'));
  assert.match(circle, /width: 56/, 'a 56 dp disc of artwork');
  assert.match(slots, /<Ionicons name=\{c\.icon\} size=\{24\}/, 'and an icon that fills it');
});

test('a deal is the same card as everything else, two to a row', () => {
  /*
   * This used to assert a bespoke 48% tile with a fluid thumb. That tile was the
   * second card grammar on the screen: no heart, no stepper, a gold chip where the
   * grid had green, and a caption stack that made the offers read as a widget inside
   * the feed. The deals row now renders `ProductCard` — so the assertion is about
   * delegation, not about a size that would drift back into a copy.
   */
  const block = read('features/home/components/FeedStyleSlots.tsx');
  const deals = block.slice(block.indexOf('export const DealsBlock'), block.indexOf('Style 2'));

  assert.match(deals, /<ProductCard/, 'the deals row renders the shared card');
  assert.match(deals, /chunk\(items, DEALS_SIZE\)/, 'rows come from the plan, not a literal');
  const dealsSize = Number(/export const DEALS_SIZE = (\d+)/.exec(PLAN)?.[1]);
  const columns = Number(/export const GRID_COLUMNS = (\d+)/.exec(PLAN)?.[1]);
  assert.equal(dealsSize, columns, 'a deals row is one row of the product grid');
  assert.match(deals, /isWishlisted=/, 'and the heart works here too');
  assert.match(deals, /cartFlight=\{cartFlight\}/, 'with the same add animation');

  assert.ok(!/dealTile:/.test(block), 'no second tile style');
  assert.ok(!/dealBadge:/.test(block), 'no second discount chip');
  assert.ok(!/thumbFluid/.test(block), 'the fluid thumb existed only for that tile');
});

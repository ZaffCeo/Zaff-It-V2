/**
 * The thumbnail fallback chain, pinned.
 *
 * `SearchResultCard` shipped `source={{ uri: '🥛' }}` — an emoji where a URL
 * belongs — so every photo-less search result was an empty grey square. The rule
 * is now: a real URL is a photo, bundled art comes next, an emoji is last and is
 * rendered as text. These tests run in plain Node against the pure decision.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { isGlyphNotUrl, thumbPlan } from '../src/features/catalogue/thumbPlan.ts';

const art = (name: string) => (name.toLowerCase().includes('milk') ? 'MILK_PACK' : null);

test('a real URL always wins', () => {
  const plan = thumbPlan('Amul Taaza Toned Milk', 'https://cdn.example/x.jpg', art);
  assert.deepEqual(plan, { kind: 'photo', uri: 'https://cdn.example/x.jpg' });
});

test('bundled art is used when there is no photo', () => {
  const plan = thumbPlan('Amul Taaza Toned Milk', null, art);
  assert.deepEqual(plan, { kind: 'art', asset: 'MILK_PACK' });
});

test('an emoji in the url field is never treated as a URL', () => {
  assert.equal(isGlyphNotUrl('🥛'), true);
  assert.equal(isGlyphNotUrl('https://cdn.example/x.jpg'), false);
  const plan = thumbPlan('Amul Taaza Toned Milk', '🥛', art);
  assert.equal(plan.kind, 'art');
  assert.deepEqual(plan, { kind: 'art', asset: 'MILK_PACK' });
});

test('with no photo and no art the glyph still renders', () => {
  const plan = thumbPlan('Robusta Banana', undefined, art);
  assert.equal(plan.kind, 'glyph');
  if (plan.kind === 'glyph') assert.ok(plan.glyph.length > 0);
});

test('an empty or blank url is not a photo', () => {
  assert.equal(thumbPlan('Banana', '   ', art).kind, 'glyph');
  assert.equal(thumbPlan('Banana', '', art).kind, 'glyph');
});

/**
 * The photo gate decides, before a byte leaves the phone, whether a picture is
 * worth uploading. These tests pin the three numbers that matter and the one
 * behaviour that is easy to get wrong: never upscale.
 *
 * If they drift, the failure is not a crash — it is a merchant's pack shot
 * arriving at the CDN as a 12 MP file nobody wants to pay to serve, or a blurry
 * square on the customer's card that we published anyway.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MAX_LONG_EDGE,
  MIN_LONG_EDGE,
  UPLOAD_QUALITY,
  isAcceptedSourceMime,
  merchantMessageFor,
  planPhoto,
  purposeLimitBytes,
  targetWidthFor,
} from '../src/features/zise/uploadPlan.ts';
import { PURPOSE_RULES } from '../../../packages/shared/src/zise.ts';

const asset = (width: number, height: number, byteSize?: number) => ({
  uri: 'file:///tmp/p.jpg',
  width,
  height,
  byteSize: byteSize ?? null,
  mimeType: 'image/jpeg',
});

test('planPhoto resizes the long edge to the cap and keeps the aspect ratio', () => {
  const result = planPhoto(asset(4032, 3024));
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.plan.longEdgeAfter, MAX_LONG_EDGE);
  // 4:3 kept — 1600 × 1200.
  assert.equal(Math.round((result.plan.targetWidth * 3024) / 4032), 1200);
});

test('planPhoto never upscales a photo that is already small', () => {
  const result = planPhoto(asset(900, 900));
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.plan.noResize, true);
  assert.equal(result.plan.targetWidth, 900);
});

test('planPhoto uses the longest edge for portrait photos', () => {
  assert.equal(targetWidthFor(1200, 2400), 800);
});

test('planPhoto refuses a photo too small to look right on a card', () => {
  const result = planPhoto(asset(320, MIN_LONG_EDGE - 1));
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.code, 'TOO_SMALL');
  // The sentence is a catalogue key, so it must read the same for every merchant
  // and carry no interpolated number that the translation could not place.
  assert.match(result.message, /too small/i);
  assert.ok(MIN_LONG_EDGE > 0);
});

test('planPhoto refuses an unreadable dimension instead of guessing', () => {
  const result = planPhoto(asset(0, 0));
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.code, 'UNREADABLE');
});

test('planPhoto always produces JPEG regardless of what the picker reported', () => {
  const result = planPhoto({ ...asset(2000, 2000), mimeType: 'image/heic' });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.plan.mimeType, 'image/jpeg');
  assert.equal(result.plan.ext, 'jpg');
  assert.equal(result.plan.quality, UPLOAD_QUALITY);
});

test('planPhoto rejects a file that is already absurdly large before hashing it', () => {
  const result = planPhoto(asset(4000, 3000, 41 * 1024 * 1024));
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.code, 'TOO_LARGE');
});

test('purpose limits come from the contract table, not a local copy', () => {
  assert.equal(purposeLimitBytes('product_image'), PURPOSE_RULES.product_image.maxBytes);
  assert.equal(purposeLimitBytes('shop_logo'), PURPOSE_RULES.shop_logo.maxBytes);
  assert.equal(purposeLimitBytes('shop_banner'), PURPOSE_RULES.shop_banner.maxBytes);
});

test('a resized product photo fits the purpose ceiling with room to spare', () => {
  // A 1600 px square at 0.82 JPEG is roughly 250 KB for a pack shot. If this
  // ever fails, MAX_LONG_EDGE and UPLOAD_QUALITY no longer agree with the gate.
  assert.ok(MAX_LONG_EDGE * MAX_LONG_EDGE < purposeLimitBytes('product_image') * 8);
});

test('isAcceptedSourceMime accepts jpeg and png, and defers when the type is unknown', () => {
  assert.equal(isAcceptedSourceMime('image/jpeg'), true);
  assert.equal(isAcceptedSourceMime('image/png'), true);
  assert.equal(isAcceptedSourceMime(undefined), true);
});

test('isAcceptedSourceMime knows HEIC is not an accepted upload type', () => {
  assert.equal(isAcceptedSourceMime('image/heic'), false);
});

test('merchantMessageFor turns every contract failure into something a shopkeeper can act on', () => {
  const codes = [
    'TOO_LARGE',
    'MIME_NOT_ALLOWED',
    'QUOTA_EXCEEDED',
    'PURPOSE_NOT_ALLOWED',
    'UPLOAD_MISMATCH',
    'UPLOAD_MISSING',
    'EXPIRED',
  ] as const;
  for (const code of codes) {
    const message = merchantMessageFor({ ok: false, code, message: 'raw' });
    assert.ok(message.length > 10, `${code} has no useful message`);
    assert.notEqual(message, 'raw');
    assert.doesNotMatch(message, /_/, `${code} leaked SCREAMING_CASE to a user`);
  }
});

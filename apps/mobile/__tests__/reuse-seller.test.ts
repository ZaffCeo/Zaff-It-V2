/**
 * ReUse seller loop: listing photos, and the seller's own-listings actions.
 *
 * Pins three things that are easy to lose in a refactor and invisible in a screenshot:
 *
 *   1. a listing carries at most three photos, unique, stored as relative paths;
 *   2. the upload asks the presigner for `reuse_photo` and declares the exact byte size
 *      the presigned URL signs;
 *   3. "Still available" restarts the 48-hour clock and "Mark as sold" closes the row —
 *      the two verbs the 48-hour pause rule (179/208) assumed a seller had.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  REUSE_PHOTO_MAX,
  addReusePhoto,
  canAddReusePhoto,
  isOpenListing,
  markSoldPatch,
  removeReusePhoto,
  sortMyListings,
  stillAvailablePatch,
} from '../src/core/reuse/reuseModel.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

test('a listing takes at most three unique photos, and can drop one', () => {
  assert.equal(REUSE_PHOTO_MAX, 3);
  let paths: string[] = [];
  assert.equal(canAddReusePhoto(paths), true);

  paths = addReusePhoto(paths, 'reuse/u/1.jpg');
  paths = addReusePhoto(paths, 'reuse/u/2.jpg');
  paths = addReusePhoto(paths, 'reuse/u/2.jpg'); // duplicate eats no slot
  paths = addReusePhoto(paths, 'reuse/u/3.jpg');
  assert.deepEqual(paths, ['reuse/u/1.jpg', 'reuse/u/2.jpg', 'reuse/u/3.jpg']);
  assert.equal(canAddReusePhoto(paths), false);

  // A fourth photo is refused here, before the bucket gets an orphan object.
  paths = addReusePhoto(paths, 'reuse/u/4.jpg');
  assert.equal(paths.length, 3);
  assert.equal(paths.includes('reuse/u/4.jpg'), false);

  assert.deepEqual(removeReusePhoto(paths, 'reuse/u/2.jpg'), ['reuse/u/1.jpg', 'reuse/u/3.jpg']);
  assert.equal(canAddReusePhoto(removeReusePhoto(paths, 'reuse/u/2.jpg')), true);
});

test('a stored path becomes a URL through the one CDN helper', () => {
  const photos = read('apps/mobile/src/core/reuse/listingPhotos.ts');
  assert.match(photos, /reusePhotoUrl\(path[\s\S]*?return assetUrl\(path\)/);
  assert.match(photos, /from '@zaff-it\/shared\/media'/);
});

test('the upload asks for reuse_photo and declares the exact byte size', () => {
  const client = read('apps/mobile/src/core/reuse/listingPhotos.ts');
  assert.match(client, /purpose:\s*'reuse_photo'/);
  assert.match(client, /size_bytes:\s*bytes\.byteLength/);
  assert.match(client, /object_key/);

  const fn = read('supabase/functions/r2-presign-upload/index.ts');
  const enumBlock = /purpose: z\.enum\(\[([\s\S]*?)\]\)/.exec(fn);
  assert.ok(enumBlock, 'purpose enum not found');
  assert.match(enumBlock[1], /'reuse_photo'/);
  assert.match(fn, /reuse_photo:\s*\['customer', 'user', 'admin'\]/);
  assert.match(fn, /'reuse_photo'\s*\n?\s*\?\s*'reuse'/);
  assert.match(fn, /purpose === 'reuse_photo'\)/);
});

test('the post sheet attaches photos and the screen owns no second modal', () => {
  const composer = read('apps/mobile/src/screens/customer/reuse/ReuseComposer.tsx');
  assert.match(composer, /pickReusePhoto/);
  assert.match(composer, /addReusePhoto/);
  assert.match(composer, /removeReusePhoto/);
  assert.match(composer, /canAddReusePhoto/);
  assert.match(composer, /image_paths:\s*photos/);

  const screen = read('apps/mobile/src/screens/customer/reuse/ReUseScreen.tsx');
  assert.match(screen, /<ReuseComposer/);
  assert.match(screen, /<ReuseMyListingsSheet/);
  assert.equal(/<Modal\b/.test(screen), false, 'the composer modal moved to its own file');
  assert.match(screen, /countMyLiveListings/);
});

test('still available restarts the 48-hour clock; mark as sold closes the listing', () => {
  const now = '2026-12-25T10:00:00.000Z';
  assert.deepEqual(stillAvailablePatch(now), {
    status: 'active',
    confirmed_at: now,
    updated_at: now,
  });
  assert.deepEqual(markSoldPatch(now), { status: 'closed', updated_at: now });

  assert.equal(isOpenListing('active'), true);
  assert.equal(isOpenListing('paused'), true);
  assert.equal(isOpenListing('closed'), false);
});

test('own listings sort live first, then paused, then sold, newest first inside a group', () => {
  const rows = [
    { id: 'sold-old', status: 'closed', created_at: '2026-12-01T00:00:00Z' },
    { id: 'live-old', status: 'active', created_at: '2026-12-10T00:00:00Z' },
    { id: 'paused', status: 'paused', created_at: '2026-12-20T00:00:00Z' },
    { id: 'live-new', status: 'active', created_at: '2026-12-24T00:00:00Z' },
  ];
  assert.deepEqual(
    sortMyListings(rows).map((r) => r.id),
    ['live-new', 'live-old', 'paused', 'sold-old'],
  );
});

test('the seller sheet only offers actions on open listings, scoped to the owner', () => {
  const sheet = read('apps/mobile/src/screens/customer/reuse/ReuseMyListingsSheet.tsx');
  assert.match(sheet, /isOpenListing\(row\.status\)/);
  assert.match(sheet, /stillAvailablePatch/);
  assert.match(sheet, /markSoldPatch/);
  const model = read('apps/mobile/src/core/reuse/myListings.ts');
  assert.match(model, /\.eq\('seller_id', userId\)/);
});

test('all four locales carry the new seller strings', async () => {
  const keys = [
    'reusePhotosLabel',
    'reusePhotoAdd',
    'reusePhotoRemove',
    'reusePhotoUploading',
    'reusePhotoFailed',
    'reuseMyListings',
    'reuseMyListingsN',
    'reuseMyListingsEmpty',
    'reuseMyListingsLoadFailed',
    'reuseStillAvailable',
    'reuseMarkSold',
    'reuseStatusLive',
    'reuseStatusPaused',
    'reuseStatusSold',
    'reuseStillAvailableOk',
    'reuseMarkSoldOk',
    'reuseMyListingFailed',
  ];
  const mods = await Promise.all([
    import('../src/i18n/locales/en.ts'),
    import('../src/i18n/locales/hi.ts'),
    import('../src/i18n/locales/hi-Latn.ts'),
    import('../src/i18n/locales/mwr.ts'),
  ]);
  const dicts = [mods[0].en, mods[1].hi, mods[2].hiLatn, mods[3].mwr];
  for (const dict of dicts) {
    for (const key of keys) {
      assert.ok(
        typeof dict[key] === 'string' && dict[key].trim().length > 0,
        `missing ${key} in a locale`,
      );
    }
  }
});

/**
 * The Worker's cache policy — the difference between a returning customer
 * waiting on 40 revalidation round trips and waiting on none.
 *
 * Static assets are content-addressed: Metro writes `index.<hash>.js` and Expo's
 * asset copier writes `banner-festival.<hash>.webp`. Both are immutable by
 * construction, so any policy that leaves them revalidating is throwing away the
 * only cache win that costs nothing. This test pins the shapes, because the two
 * filename conventions differ by one character (`.` vs `-`) and matching only one
 * of them silently half-fixes the problem.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { cacheControlFor } from '../../../worker/index.ts';

const IMMUTABLE = 'public, max-age=31536000, immutable';

test('Metro entry and route chunks are immutable', () => {
  assert.equal(
    cacheControlFor('/_expo/static/js/web/index-491a59f52be0f825856015bd82705ccb.js'),
    IMMUTABLE,
  );
  assert.equal(
    cacheControlFor('/_expo/static/js/web/BusinessTabs-0123456789abcdef0123456789abcdef.js'),
    IMMUTABLE,
  );
});

test('Expo-hashed assets are immutable whatever their extension', () => {
  // The real names from the export: hash joined with a dot, not a dash.
  assert.equal(
    cacheControlFor('/assets/assets/banner-festival.b2dd9bd687018cea4e57ce386317e798.webp'),
    IMMUTABLE,
  );
  assert.equal(
    cacheControlFor('/assets/assets/Ionicons.b4eb097d35f44ed943676fd56f6bdc51.ttf'),
    IMMUTABLE,
  );
});

test('unhashed but stable files get a day, not a year', () => {
  // These keep their names, so a year would mean a purge every time art changes.
  for (const path of [
    '/fonts/noto-sans-devanagari-wght.woff2',
    '/icon-512.png',
    '/icon-192.png',
    '/apple-touch-icon.png',
    '/manifest.webmanifest',
  ]) {
    assert.equal(cacheControlFor(path), 'public, max-age=86400', path);
  }
});

test('anything unrecognised is left to the assets binding', () => {
  assert.equal(cacheControlFor('/'), null);
  assert.equal(cacheControlFor('/CustomerTabs/HomeTab'), null);
  assert.equal(cacheControlFor('/some-future-file.json'), null);
});

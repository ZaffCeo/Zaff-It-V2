/**
 * The loose photographs resolve *through the bundle*, not just on disk.
 *
 * `loose-art.test.ts` (node) proves the seed names a file, the file exists, and
 * the matcher picks the right key. It cannot prove the thing the app actually
 * does — `require('../../../assets/loose/….webp')` — because a `.webp` is a Metro
 * transform and there is no such module under plain Node.
 *
 * So this is the last link: mount nothing, but ask `catalogueArtFor` for every
 * one of the 37 names the seed inserts. If a path in `looseArt.ts` were wrong,
 * pointed at a renamed file, or the table had a typo in its key, this fails here
 * instead of putting a blank tile in front of a customer.
 *
 * It also pins the order of the chain, which is the part that can regress
 * silently: a branded SKU that names a loose ingredient must keep its own pack
 * shot (`India Gate Basmati Rozana` is basmati rice, and the loose basmati photo
 * is a different product), and a produce row must keep its produce plate.
 */
import { readFileSync } from 'node:fs';

import { catalogueArtFor } from '@/features/catalogue/catalogueArt';
import { looseMatch } from '@/features/catalogue/looseArtIndex';

const sql = readFileSync('../../infrastructure/database/100_loose_pantry_intake.sql', 'utf8');
const names = [
  ...new Set(
    sql
      .split('\n')
      .filter((line) => line.trim().startsWith('(') && line.includes("'ZAF-LSE-"))
      .map((line) => [...line.matchAll(/'([^']*)'/g)].map((m) => m[1])[3]),
  ),
];

it('reads the 37 seeded names', () => {
  expect(names).toHaveLength(37);
});

it('resolves every seeded loose SKU to a bundled photograph', () => {
  for (const name of names) {
    expect(catalogueArtFor(name)).toBeTruthy();
  }
  // One picture per SKU is asserted in `loose-art.test.ts` (37 keys → 37 files).
  // It cannot be asserted here: jest-expo maps every image `require` to one stub,
  // so all 37 look identical to this runner by design.
});

it('keeps the pack shot ahead of the loose photo for a branded SKU', () => {
  // India Gate's name contains "basmati"; the loose table must not claim it.
  expect(looseMatch('India Gate Basmati Rice Rozana')).toBeNull();
  expect(catalogueArtFor('India Gate Basmati Rice Rozana')).toBeTruthy();
});

it('keeps the produce plate for a produce row', () => {
  expect(looseMatch('Zaff Fresh Coriander (Dhaniya)')).toBeNull();
  expect(catalogueArtFor('Zaff Fresh Coriander (Dhaniya)')).toBeTruthy();
});

it('still answers null for a row no table knows, so the emoji renders', () => {
  expect(catalogueArtFor('Dishwash Bar 300g')).toBeNull();
});

/**
 * The loose catalogue, pinned to the photographs and to the seed.
 *
 * ## What can silently break here
 *
 * Three things, and none of them throws at runtime:
 *
 *   1. **A seeded row with no picture.** Migration 100 inserts 102 pack rows from
 *      the founder's catalogue; `looseArtIndex` matches names by phrase. If a name
 *      is spelled differently in the two places, the row falls back to an emoji
 *      and looks like a gap in the art, not like a typo.
 *   2. **A key with no file.** `looseArtFor` returns `null` for a missing table
 *      entry rather than throwing, so a renamed `.webp` turns a photo into a
 *      blank tile in production and passes every other gate.
 *   3. **A photograph on the wrong product.** "Zaff Fresh Coriander (Dhaniya)" is
 *      a bunch of leaves; "Fresh Coriander & Mint (Hara Dhaniya + Pudina)" is the
 *      loose combo pouch. Matching on `dhaniya` alone would hand one the other's
 *      picture, and a bowl of besan would land on a packet of boondi.
 *
 * So this test reads the **SQL that ships**, not a copy of its data: the seed and
 * the matcher cannot drift apart without this failing. `require` of a `.webp` is
 * a Metro transform and does not exist under plain Node, so the asset half is
 * checked by reading `looseArt.ts`'s table and looking for the files on disk —
 * which is exactly the property the bundle needs.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

const { looseMatch, LOOSE_ART_KEYS } = await import('../src/features/catalogue/looseArtIndex.ts');

const SQL = readFileSync('infrastructure/database/100_loose_pantry_intake.sql', 'utf8');
const ART = readFileSync('apps/mobile/src/features/catalogue/looseArt.ts', 'utf8');
const ASSET_DIR = 'apps/mobile/assets/cutouts/loose';

interface SeedRow {
  name: string;
  slug: string;
  unit: string;
  store: string;
  image: string;
}

/** The seed's own rows, parsed out of the SQL that ships. */
const rows: SeedRow[] = SQL.split('\n')
  .map((line) => line.trim())
  .filter((line) => line.startsWith('(') && line.includes("'ZAF-LSE-"))
  .map((line) => {
    // (seq, 'uuid', 'sku', 'slug', 'name', 'category', 'unit', 'hi', 'desc', 'store', 'image', price, qty)
    const fields = [...line.matchAll(/'([^']*)'/g)].map((m) => m[1]);
    const [, , slug, name, , unit, , , store, image] = fields;
    return { slug, name, unit, store, image };
  });

const names = [...new Set(rows.map((r) => r.name))];
const assetFiles = readdirSync(ASSET_DIR)
  .filter((f) => f.endsWith('.webp'))
  .map((f) => f.replace(/\.webp$/, ''));

test('the seed is the catalogue it claims to be: 37 SKUs, 102 pack rows', () => {
  assert.equal(names.length, 37, 'distinct product names in the seed');
  assert.equal(rows.length, 102, 'pack rows in the seed');
  // Every pack size is its own product row, so no two slugs collide.
  assert.equal(new Set(rows.map((r) => r.slug)).size, 102);
});

test('every seeded loose SKU resolves to its own photograph', () => {
  const keys = new Set<string>();
  for (const name of names) {
    const match = looseMatch(name);
    assert.ok(match, `seeded name "${name}" has no loose photograph`);
    keys.add(match.labelKey);
  }
  // 37 names → 37 different pictures. A duplicate key means two SKUs share one
  // photo, which is the same defect as a missing one seen from the other side.
  assert.equal(keys.size, 37, 'each seeded SKU needs its own picture, not a borrowed one');
});

test('the seed names the bundled file, and that file is on disk', () => {
  for (const row of rows) {
    assert.ok(
      assetFiles.includes(row.image),
      `seed references assets/cutouts/loose/${row.image}.webp, which is not bundled`,
    );
    assert.ok(existsSync(`${ASSET_DIR}/${row.image}.webp`), `missing file for ${row.image}`);
  }
});

test('looseArt.ts has exactly one require per bundled photograph', () => {
  const required = [
    ...ART.matchAll(/require\('\.\.\/\.\.\/\.\.\/assets\/cutouts\/loose\/([^']+)\.webp'\)/g),
  ].map((m) => m[1]);
  assert.equal(required.length, 37, 'requires in the table');
  assert.equal(new Set(required).size, 37, 'a duplicated require would hide a missing SKU');
  // Both directions: no file without a require (dead weight in the bundle), no
  // require without a file (a `null` at runtime).
  assert.deepEqual([...required].sort(), [...assetFiles].sort());
});

test('every matcher key has a file behind it', () => {
  assert.equal(LOOSE_ART_KEYS.length, 37);
  for (const key of LOOSE_ART_KEYS) {
    assert.ok(ART.includes(`${key}: require(`), `${key} has no require entry`);
  }
});

test('the produce shelf keeps its own plates — loose rules are phrases, not words', () => {
  // These are real rows from migrations 018/099. A bare `dhaniya`, `chilli`,
  // `adrak` or `guar phali` key would steal every one of them.
  for (const produce of [
    'Zaff Fresh Coriander (Dhaniya)',
    'Zaff Fresh Green Chilli (Hari Mirch)',
    'Zaff Fresh Ginger (Adrak)',
    'Zaff Fresh Garlic (Lehsun)',
    'Zaff Fresh Guar Phali (Cluster Beans)',
    'Zaff Fresh Fenugreek (Methi)',
    'Zaff Fresh Tomato (Tamatar)',
  ]) {
    assert.equal(looseMatch(produce), null, `${produce} must keep its produce plate`);
  }
});

test('a branded SKU never borrows a loose photo', () => {
  // India Gate's name contains `basmati`; it has its own pack shot and must keep it.
  assert.equal(looseMatch('India Gate Basmati Rice Rozana'), null);
  assert.equal(looseMatch('Aashirvaad Shudh Chakki Atta'), null);
  assert.equal(looseMatch('Tata Salt Vacuum Evaporated'), null);
});

test('a shelf twin is not an ingredient', () => {
  assert.equal(looseMatch('Kali Mirch Powder 100g'), null, 'a masala is not the whole spice');
  assert.equal(looseMatch('Paneer Tikka Masala'), null, 'a masala is not fresh paneer');
  assert.equal(looseMatch('Sabudana Khichdi Ready Mix'), null, 'a ready mix is not pearls');
  assert.equal(looseMatch('Ghee Rice Instant Mix'), null);
});

test('the two dal splits do not collapse into one picture', () => {
  assert.equal(looseMatch('Moong Dal Dhuli (Split Yellow Moong)')?.labelKey, 'looseMoongDhuli');
  assert.equal(looseMatch('Moong Dal Chilka (Split Green Moong)')?.labelKey, 'looseMoongChilka');
});

test('a boondi pouch containing besan is boondi', () => {
  // The name literally says "Crisp Besan Raita Boondi (Loose)".
  assert.equal(looseMatch('Crisp Besan Raita Boondi (Loose)')?.labelKey, 'looseBoondi');
  assert.equal(looseMatch('Pure Chana Besan (Gram Flour)')?.labelKey, 'looseBesan');
});

test('matching is loose about case and spacing, because sellers type both', () => {
  const canonical = looseMatch('Thick Poha (Flattened Rice)')?.labelKey;
  assert.equal(canonical, 'loosePoha');
  for (const spelling of ['thick poha', 'Poha', '  POHA  ', 'Thick  Poha']) {
    assert.equal(looseMatch(spelling)?.labelKey, canonical, `"${spelling}" should hit poha`);
  }
});

test('an empty or unknown name is a null, never a guess', () => {
  assert.equal(looseMatch(''), null);
  assert.equal(looseMatch('   '), null);
  assert.equal(looseMatch('Dishwash Bar 300g'), null);
});

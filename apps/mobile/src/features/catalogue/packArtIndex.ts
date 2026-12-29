/**
 * Which branded SKUs have a bundled pack photograph — the pure half.
 *
 * This file holds only the word table and the matcher: no `require`, no React
 * Native import, nothing that needs a Metro transform. That is deliberate and it
 * mirrors `freshArtIndex.ts`, because the `node:test` suite imports this file
 * directly to pin the matching rules. The `require` table lives next door in
 * `packArt.ts`, which only the app imports.
 *
 * ## Why a bundled table at all
 *
 * `image_url` is the honest source and it stays first in the fallback chain —
 * but in this catalogue it is null on most rows (11 of 16 when this was added),
 * and a card with no picture shows an emoji. For a kirana SKU the pack *is* the
 * product: the customer recognises the Tata Salt bag before they read the words,
 * and a 🧂 glyph is not that.
 *
 * ## Scope, stated plainly
 *
 * This is a hand-checked table for a 16-row pilot. Each picture was opened and
 * confirmed against the SKU, and the files are bundled — never hot-linked, since
 * a retailer CDN URL rots within months and would blink on every row recycle.
 * It does not scale past a few dozen brands and is not meant to: once
 * `image_url` is populated for the long tail, entries can be deleted one at a
 * time and `ProductCard.tsx`'s chain keeps working untouched.
 */

export interface PackMatch {
  /** Identity of the pack, used to look up the bundled file. */
  labelKey: string;
}

interface PackEntry extends PackMatch {
  /** Phrases that identify the brand/product line. Any one hit is a match. */
  words: readonly string[];
}

const PACKS: readonly PackEntry[] = [
  { labelKey: 'packTataSalt', words: ['tata salt', 'tata namak'] },
  { labelKey: 'packIndiaGateRozana', words: ['india gate', 'basmati rozana'] },
  {
    labelKey: 'packFortuneSunlite',
    words: ['fortune sunlite', 'sunlite sunflower', 'fortune sunflower'],
  },
  { labelKey: 'packSurfExcel', words: ['surf excel'] },

  // Round 54: the six SKUs the name search could not resolve to a licensed
  // photograph, each confirmed against the pack by eye. Phrases stay as narrow as
  // the pack: `maggi 8 pack` must not steal the 70 g pouch, which has its own
  // (verified) product photo.
  { labelKey: 'packAmulGold', words: ['amul gold'] },
  { labelKey: 'packToorDal', words: ['sampann toor', 'tata toor'] },
  { labelKey: 'packMaggi8', words: ['noodles 8 pack', 'maggi 8 pack', 'maggi 8-pack'] },
  { labelKey: 'packColgate', words: ['colgate'] },
  { labelKey: 'packHarpic', words: ['harpic'] },
  { labelKey: 'packLays', words: ['lays', "lay's"] },
  { labelKey: 'packMadhurSugar', words: ['madhur'] },

  // Drinks, round 55. Cans are listed before bottles and both carry their size in
  // the phrase, because `pepsi` alone would match the 750 ml bottle and the 330 ml
  // can and the first entry would win for both.
  { labelKey: 'packCokeCan', words: ['coca-cola can', 'coke can'] },
  { labelKey: 'packPepsiCan', words: ['pepsi can'] },
  { labelKey: 'packSpriteCan', words: ['sprite can'] },
  { labelKey: 'packRedBull', words: ['red bull'] },
  { labelKey: 'packSting', words: ['sting energy', 'sting 250'] },
  { labelKey: 'packCoke750', words: ['coca-cola 750', 'coke 750'] },
  { labelKey: 'packPepsi750', words: ['pepsi 750'] },
  { labelKey: 'packThumsUp', words: ['thums up'] },
  { labelKey: 'packSprite750', words: ['sprite 750'] },
  { labelKey: 'packFanta', words: ['fanta'] },
  { labelKey: 'packMaaza', words: ['maaza'] },
  { labelKey: 'packRealJuice', words: ['real mixed fruit', 'real juice'] },
  { labelKey: 'packTropicana', words: ['tropicana'] },
  { labelKey: 'packBisleri', words: ['bisleri'] },
  { labelKey: 'packKinley', words: ['kinley'] },
  {
    labelKey: 'packFreshAtta',
    words: ['fresh chakki atta', 'chakki fresh atta', 'whole wheat atta'],
  },
  { labelKey: 'packFreshMilk', words: ['fresh toned milk', 'full cream milk', 'fresh milk'] },

  // Round 59: the ten rows that had no picture at all (255 left them blank).
  // Each is own unbranded art now, so the phrases stay narrow: `dettol` alone
  // would also claim the Dettol handwash, and the 4-pack soap must be listed
  // before the single bar or the single entry would take it.
  { labelKey: 'packDettolSoap', words: ['dettol original soap'] },
  { labelKey: 'packMakranaBread', words: ['makrana bakery'] },
  { labelKey: 'packReshaSaunf', words: ['mouth freshener'] },
  { labelKey: 'packReshaBurqa', words: ['embroidered burqa'] },
  { labelKey: 'packReshaAbaya', words: ['emerald abaya'] },
  { labelKey: 'packReshaNaqab', words: ['silk naqab'] },
  { labelKey: 'packReshaEthnic', words: ['festive ethnic suit'] },
  { labelKey: 'packReshaNoor', words: ['daily radiance', 'noor cream', 'resha noor'] },
  {
    labelKey: 'packReshaSoap4Pack',
    words: ['rice water & sandal (4 pack)', 'soap 4 pack', 'soap 4-pack'],
  },
  { labelKey: 'packReshaSoapSingle', words: ['rice water & sandal', 'handmade soap'] },
];

/**
 * The pack a product name refers to, or `null`.
 *
 * Matched on the *phrase* rather than on tokens: `tata` and `salt` separately
 * appear in half the catalogue ("Tata Tea", "Generic Salt"), while `tata salt`
 * is unambiguous. Case and extra whitespace are collapsed first, because sellers
 * type both.
 */
export function packMatch(name: string): PackMatch | null {
  const normalised = name.toLowerCase().replace(/\s+/g, ' ').trim();
  if (normalised.length === 0) return null;

  for (const entry of PACKS) {
    if (entry.words.some((word) => normalised.includes(word))) {
      return { labelKey: entry.labelKey };
    }
  }
  return null;
}

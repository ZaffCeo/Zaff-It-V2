/**
 * Zaff Fresh artwork: the bundled photographs, keyed by item.
 *
 * ## What this file is (and is not)
 *
 * The *matching rule* — which product name deserves which photo — lives in
 * `freshArtIndex.ts`, because it is pure logic and can be tested under
 * `node --test`. This file is only the table that connects a matched label to an
 * actual bundled image: `require()` of a local asset, which nothing but Metro can
 * resolve, and which is the reason the split exists.
 *
 * ## Where the pictures come from
 *
 * The founder's own catalogue shots: Google Drive → **Fruits & Vegetable
 * Catlog**, thirteen product photographs. They arrived as 51.6 MB of PNG; these
 * are 512×512 WebP q86, 259 KB total. That ratio is the entire reason they are
 * bundled rather than fetched: a first rail that opens on thirteen grey boxes is
 * a worse first impression than one that opens on thirteen mangoes, and 259 KB
 * is smaller than a single screen's JavaScript.
 *
 * ## Authority order
 *
 * `CatalogueProduct.image_url` (the seller's own upload) always wins. This table
 * is the fallback for the godown's own catalogue, where the photograph should not
 * depend on a network round trip. After this, the emoji from `pickProductArt`.
 *
 * ## Adding a product
 *
 * Add the file to `assets/fresh/`, add a `require` line to `SOURCES` below, and
 * add the word list to `freshArtIndex.ts`. Both halves are needed: a word with no
 * source matches and then shows nothing, and a source with no word is dead weight
 * in the bundle.
 */
import type { ImageSourcePropType } from 'react-native';
import { freshMatch, type FreshMatch } from './freshArtIndex';

/**
 * What `require('...webp')` actually returns: a numeric asset id.
 *
 * Narrower than `ImageSourcePropType` on purpose. expo-image's `source` prop
 * takes a non-readonly `ImageSource`, while RN's prop type includes a readonly
 * array that expo-image rejects — and every entry here comes from `require`, so
 * the Metro-produced type is both honest and the one that type-checks.
 */
export type FreshImageSource = Extract<ImageSourcePropType, number>;

/** `labelKey` → the bundled photograph. */
const SOURCES: Record<string, FreshImageSource> = {
  freshMango: require('../../../assets/fresh/aam-mango.webp'),
  freshBanana: require('../../../assets/fresh/kela-banana.webp'),
  freshApple: require('../../../assets/fresh/seb-apple.webp'),
  freshPomegranate: require('../../../assets/fresh/anar-pomegranate.webp'),
  freshOrange: require('../../../assets/fresh/santra-orange.webp'),
  freshGrapes: require('../../../assets/fresh/angoor-grapes.webp'),
  freshPapaya: require('../../../assets/fresh/papita-papaya.webp'),
  freshGuava: require('../../../assets/fresh/amrood-guava.webp'),
  freshPineapple: require('../../../assets/fresh/ananas-pineapple.webp'),
  freshTomato: require('../../../assets/fresh/tamatar-tomato.webp'),
  freshOnion: require('../../../assets/fresh/pyaz-onion.webp'),
  freshPotato: require('../../../assets/fresh/aalu-potato.webp'),
  freshCauliflower: require('../../../assets/fresh/gobhi-cauliflower.webp'),
  freshWatermelon: require('../../../assets/fresh/watermelon-tarbooz.webp'),
  /*
   * 099's vegetable shelf. These twenty are generated studio plates, not founder
   * photographs — loose produce has no brand to get right, so a clean top-lit
   * cutout is honest in a way a fake packaged box never is.
   *
   * The last nine 099 lines (sangri, kachri, guar phali, chikoo, sitaphal,
   * nashpati, amla, nariyal, mosambi) still have **no** entry here: `freshArtFor`
   * returns null for a vocabulary label with no source and the card keeps its
   * produce emoji, which is a real fallback rather than a blank tile. They are
   * listed in the vocabulary already, so the day their plates land nothing else
   * has to change.
   */
  freshCabbage: require('../../../assets/fresh/pattagobhi-cabbage.webp'),
  freshOkra: require('../../../assets/fresh/bhindi-okra.webp'),
  freshBrinjal: require('../../../assets/fresh/baingan-brinjal.webp'),
  freshBottleGourd: require('../../../assets/fresh/lauki-bottlegourd.webp'),
  freshBitterGourd: require('../../../assets/fresh/karela-bittergourd.webp'),
  freshGreenChilli: require('../../../assets/fresh/mirch-greenchilli.webp'),
  freshCapsicum: require('../../../assets/fresh/shimla-mirch-capsicum.webp'),
  freshCarrot: require('../../../assets/fresh/gajar-carrot.webp'),
  freshRadish: require('../../../assets/fresh/mooli-radish.webp'),
  freshCucumber: require('../../../assets/fresh/kheera-cucumber.webp'),
  freshPumpkin: require('../../../assets/fresh/kaddu-pumpkin.webp'),
  freshGreenPeas: require('../../../assets/fresh/matar-greenpeas.webp'),
  freshTaro: require('../../../assets/fresh/arbi-taro.webp'),
  freshBeetroot: require('../../../assets/fresh/chukandar-beetroot.webp'),
  freshSweetPotato: require('../../../assets/fresh/shakarkandi-sweetpotato.webp'),
  freshSpinach: require('../../../assets/fresh/palak-spinach.webp'),
  freshCoriander: require('../../../assets/fresh/dhaniya-coriander.webp'),
  freshFenugreek: require('../../../assets/fresh/methi-fenugreek.webp'),
  freshGinger: require('../../../assets/fresh/adrak-ginger.webp'),
  freshGarlic: require('../../../assets/fresh/lehsun-garlic.webp'),
};

/** The item a name refers to, plus its photo — `null` when there is no honest one. */
export function freshArtFor(name: string): (FreshMatch & { source: FreshImageSource }) | null {
  const match = freshMatch(name);
  if (!match) return null;
  const source = SOURCES[match.labelKey];
  /*
   * A vocabulary entry with no bundled file is a mistake in this table, not a
   * runtime condition to paper over: matching it and then rendering nothing
   * would be a blank card. Returning null keeps the emoji fallback, which still
   * looks like a product.
   */
  if (!source) return null;
  return { ...match, source };
}

/** The photo alone, for the common case. */
export function freshImageFor(name: string): FreshImageSource | null {
  return freshArtFor(name)?.source ?? null;
}

/**
 * The bundled pack photographs, keyed by `packArtIndex.ts`'s `labelKey`.
 *
 * Split from the matcher so the `node:test` suite can pin the matching rules
 * without a Metro transform — `require` of a `.webp` does not exist under plain
 * Node. Same arrangement as `freshArtIndex.ts` / `freshArt.ts`.
 */
import type { ImageSourcePropType } from 'react-native';
import { packMatch } from './packArtIndex';

/** The Metro module id a `require` yields for a bundled asset. */
export type PackImageSource = Extract<ImageSourcePropType, number>;

const SOURCES: Record<string, PackImageSource> = {
  packTataSalt: require('../../../assets/fresh/tata-salt-1kg.webp'),
  packIndiaGateRozana: require('../../../assets/fresh/india-gate-rozana-1kg.webp'),
  packFortuneSunlite: require('../../../assets/fresh/fortune-sunlite-1l.webp'),
  packSurfExcel: require('../../../assets/fresh/surf-excel-easy-1kg.webp'),
  packAmulGold: require('../../../assets/catalogue/amul-gold.webp'),
  packToorDal: require('../../../assets/catalogue/toor-dal.webp'),
  packMaggi8: require('../../../assets/catalogue/maggi-8-pack.webp'),
  packColgate: require('../../../assets/catalogue/colgate-strong-teeth.webp'),
  packHarpic: require('../../../assets/catalogue/harpic-power-plus.webp'),
  packLays: require('../../../assets/catalogue/lays-classic-salted.webp'),
  packMadhurSugar: require('../../../assets/catalogue/madhur-sugar-5kg.webp'),

  packCokeCan: require('../../../assets/catalogue-drinks/coke-can-330ml.webp'),
  packPepsiCan: require('../../../assets/catalogue-drinks/pepsi-can-330ml.webp'),
  packSpriteCan: require('../../../assets/catalogue-drinks/sprite-can-330ml.webp'),
  packRedBull: require('../../../assets/catalogue-drinks/redbull-can-250ml.webp'),
  packSting: require('../../../assets/catalogue-drinks/sting-250ml.webp'),
  packCoke750: require('../../../assets/catalogue-drinks/coca-cola-750ml.webp'),
  packPepsi750: require('../../../assets/catalogue-drinks/pepsi-750ml.webp'),
  packThumsUp: require('../../../assets/catalogue-drinks/thums-up-750ml.webp'),
  packSprite750: require('../../../assets/catalogue-drinks/sprite-750ml.webp'),
  packFanta: require('../../../assets/catalogue-drinks/fanta-750ml.webp'),
  packMaaza: require('../../../assets/catalogue-drinks/maaza-600ml.webp'),
  packRealJuice: require('../../../assets/catalogue-drinks/real-juice-1l.webp'),
  packTropicana: require('../../../assets/catalogue-drinks/tropicana-oj-1l.webp'),
  packBisleri: require('../../../assets/catalogue-drinks/bisleri-1l.webp'),
  packKinley: require('../../../assets/catalogue-drinks/kinley-1l.webp'),
  packFreshAtta: require('../../../assets/catalogue/fresh-atta-pouch.webp'),
  packFreshMilk: require('../../../assets/catalogue/fresh-milk-bottle.webp'),

  packDettolSoap: require('../../../assets/catalogue/dettol-original-soap-125g.webp'),
  packMakranaBread: require('../../../assets/catalogue/makrana-bakery-milk-bread-400g.webp'),
  packReshaSaunf: require('../../../assets/catalogue/resha-saunf-pack.webp'),
  packReshaBurqa: require('../../../assets/catalogue/resha-black-embroidered-burqa.webp'),
  packReshaAbaya: require('../../../assets/catalogue/resha-emerald-abaya.webp'),
  packReshaNaqab: require('../../../assets/catalogue/resha-silk-naqab.webp'),
  packReshaEthnic: require('../../../assets/catalogue/resha-festive-ethnic-suit.webp'),
  packReshaNoor: require('../../../assets/catalogue/resha-noor-cream-30g.webp'),
  packReshaSoapSingle: require('../../../assets/catalogue/resha-handmade-soap-single.webp'),
  packReshaSoap4Pack: require('../../../assets/catalogue/resha-handmade-soap-4-pack.webp'),
};

/** The bundled pack shot for a product name, or `null` when there is none. */
export function packArtFor(name: string): PackImageSource | null {
  const match = packMatch(name);
  if (!match) return null;
  return SOURCES[match.labelKey] ?? null;
}

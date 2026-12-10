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
};

/** The bundled pack shot for a product name, or `null` when there is none. */
export function packArtFor(name: string): PackImageSource | null {
  const match = packMatch(name);
  if (!match) return null;
  return SOURCES[match.labelKey] ?? null;
}

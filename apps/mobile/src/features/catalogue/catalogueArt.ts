/**
 * One picture for a product, from the catalogue's own bundled art.
 *
 * The card has four possible sources and they are consulted in this order
 * (see `ProductCard.tsx`): the seller's `image_url`, then this, then an emoji.
 * This module is step two, and it is one function rather than three calls glued
 * together at five different call sites:
 *
 *   - a branded pack shot wins for a branded SKU — the customer recognises the
 *     Tata Salt bag before they read the words;
 *   - then the loose photograph, if the item is one of the 37 loose SKUs the
 *     founder shot for the kirana (poha, besan, jeera, makhana, sendha namak …);
 *   - then the produce plate, if the item is a whole fruit or veg;
 *   - otherwise `null`, and the caller falls back to the emoji.
 *
 * Keeping it in one place means a rail card and a grid card cannot disagree
 * about what an item looks like, which they did briefly while this was being
 * built (both called `freshImageFor` and neither knew about packs).
 *
 * Order matters in one direction only: a branded SKU that happens to name a
 * loose ingredient (`India Gate Basmati Rozana`) must keep its own pack shot, so
 * packs are consulted before the loose table. The loose table is in turn
 * deliberately written in phrases (`dhaniya + pudina`, not `dhaniya`) so it
 * cannot steal a row from the produce shelf.
 */
import type { ImageSourcePropType } from 'react-native';
import { looseArtFor } from './looseArt';
import { packArtFor } from './packArt';
import { freshImageFor } from '@/features/fresh/freshArt';

export type CatalogueArtSource = Extract<ImageSourcePropType, number>;

/**
 * The bundled picture for a product name, or `null` when there is none.
 *
 * Pure and stateless: same name in, same asset out, no cache to go stale when
 * the catalogue reloads.
 */
export function catalogueArtFor(name: string): CatalogueArtSource | null {
  return packArtFor(name) ?? looseArtFor(name) ?? freshImageFor(name);
}

/**
 * What to draw for a product thumbnail — the decision, without the renderer.
 *
 * The rule, in the order the customer learns the most:
 *
 *   1. the seller's `image_url`       — the real photograph;
 *   2. the catalogue's bundled art    — pack shot, loose art, produce plate;
 *   3. an emoji                       — always renders, never blank.
 *
 * It lives apart from the component (and takes its art lookup as an argument) so
 * the ordering can be tested in plain Node: importing the component would pull in
 * React Native, and importing `catalogueArtFor` directly would `require` `.webp`
 * files Node cannot parse.
 */
import { pickProductArt } from '@zaff-it/shared/tokens';

export type ThumbPlan<A> =
  { kind: 'photo'; uri: string } | { kind: 'art'; asset: A } | { kind: 'glyph'; glyph: string };

/**
 * True when the string holds no printable ASCII — i.e. it is an emoji, not a
 * path or a URL. `SearchResultCard` used to hand `pickProductArt`'s output to
 * `expo-image` as `{ uri: '🥛' }`, which is not a URL, so every photo-less result
 * rendered as an empty grey square.
 */
export function isGlyphNotUrl(value: string): boolean {
  return value.length > 0 && !/[\x20-\x7E]/.test(value);
}

export function thumbPlan<A>(
  name: string,
  uri: string | null | undefined,
  artFor: (name: string) => A | null,
  glyphOverride?: string,
): ThumbPlan<A> {
  const trimmed = typeof uri === 'string' ? uri.trim() : '';
  if (trimmed.length > 0 && !isGlyphNotUrl(trimmed)) return { kind: 'photo', uri: trimmed };

  const art = artFor(name);
  if (art !== null) return { kind: 'art', asset: art };

  return { kind: 'glyph', glyph: glyphOverride ?? pickProductArt(name) };
}

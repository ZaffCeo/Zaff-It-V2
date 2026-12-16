/**
 * A demo tile for a ReUse listing that has no photograph yet.
 *
 * The sell flow cannot attach a photo (no picker, no bucket — see
 * `docs/AUDIT_2026-11-26_SCREEN_BREAKAGE.md` §5), so every listing a seller posts
 * from the app today arrives without one. An empty frame with a 2pt grey outline
 * icon reads as a broken image; a large category glyph on a warm tile reads as
 * "this is what the thing is", which is the most the data can honestly say.
 *
 * It is a placeholder and it looks like one — no invented photograph of a sofa
 * the seller never uploaded.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';

/** Category slug → the glyph the tile shows. Same keys as `CATEGORY_ICON`. */
const CATEGORY_GLYPH: Record<string, string> = {
  furniture: '🛋️',
  appliances: '🔌',
  electronics: '📱',
  books: '📚',
  clothing: '👕',
  kitchen: '🍳',
  kids: '🧸',
  tools: '🧰',
  sports: '🚲',
  other: '📦',
};

export function reuseGlyphFor(slug: string | null | undefined): string {
  if (!slug) return CATEGORY_GLYPH.other;
  return CATEGORY_GLYPH[slug] ?? CATEGORY_GLYPH.other;
}

export interface ReuseGlyphTileProps {
  categorySlug: string | null | undefined;
  /** Short side of the square, in pt. */
  size?: number;
  /** `40%` of the tile is the glyph — big enough to name the thing at a glance. */
  radius?: number;
}

export const ReuseGlyphTile: React.FC<ReuseGlyphTileProps> = ({
  categorySlug,
  size = 96,
  radius = 16,
}) => (
  <View
    style={[styles.tile, { width: '100%', height: '100%', borderRadius: radius }]}
    accessibilityLabel={categorySlug ?? 'listing'}
  >
    <Text style={{ fontSize: Math.round((size || 96) * 0.38) }}>{reuseGlyphFor(categorySlug)}</Text>
  </View>
);

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(47, 107, 47, 0.07)',
  },
});

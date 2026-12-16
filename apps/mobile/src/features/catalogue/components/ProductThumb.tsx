/**
 * One thumbnail for a product, with every fallback the catalogue already owns.
 *
 * The bug this replaces: `SearchResultCard` passed an emoji to `expo-image` as a
 * URL — `source={{ uri: <an emoji> }}` — which is not a URL, so every photo-less
 * result rendered as an empty grey square. The card had a fallback chain on paper
 * and a blank box on screen.
 *
 * The chain, in the order the customer learns the most:
 *
 *   1. the seller's `image_url`             — the real photograph;
 *   2. `catalogueArtFor(name)`              — bundled pack shot, loose art, produce plate;
 *   3. an emoji on a brand-tinted tile      — always renders, never blank.
 *
 * `ProductCard` already implemented steps 1–3 inline. This is the same decision,
 * once, for the screens that did not have it (search results, reorder, ReUse).
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Text } from '@/components/LocalizedText';
import { RADII, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { catalogueArtFor } from '@/features/catalogue/catalogueArt';
import { thumbPlan } from '@/features/catalogue/thumbPlan';

export interface ProductThumbProps {
  name: string;
  uri?: string | null;
  /** Square size in pt. */
  size: number;
  radius?: number;
  /** Shown instead of the emoji when even the name tells us nothing useful. */
  glyph?: string;
  /** Behind the tile, so a pack shot on a white page still gets an edge. */
  background?: string;
  testID?: string;
}

export const ProductThumb: React.FC<ProductThumbProps> = ({
  name,
  uri,
  size,
  radius = RADII.md,
  glyph,
  background = 'rgba(0,0,0,0.05)',
  testID,
}) => {
  const plan = thumbPlan(name, uri, catalogueArtFor, glyph);
  const box = { width: size, height: size, borderRadius: radius };

  if (plan.kind === 'photo') {
    return (
      <Image
        testID={testID}
        source={{ uri: plan.uri }}
        style={[box, { backgroundColor: background }]}
        contentFit="cover"
        transition={120}
        accessibilityLabel={name}
      />
    );
  }

  if (plan.kind === 'art') {
    return (
      <View testID={testID} style={[box, styles.artTile]}>
        <Image
          source={plan.asset}
          style={{ width: size * 0.86, height: size * 0.86 }}
          contentFit="contain"
          accessibilityLabel={name}
        />
      </View>
    );
  }

  return (
    <View testID={testID} style={[box, styles.glyphTile]}>
      <Text style={{ fontSize: Math.round(size * 0.46), lineHeight: Math.round(size * 0.58) }}>
        {plan.glyph}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  /* A bundled picture keeps its own white ground, like the card stage does. */
  artTile: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: SURFACE_CREAM.surface1,
    overflow: 'hidden',
  },
  glyphTile: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: SURFACE_CREAM.surface2,
    overflow: 'hidden',
  },
});

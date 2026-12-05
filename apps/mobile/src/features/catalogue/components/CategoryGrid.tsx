/**
 * CategoryGrid — the shop-by-category tiles, rendered anywhere.
 *
 * ── WHY ONE COMPONENT ──────────────────────────────────────────────────────
 * Home used to carry its own 2x3 grid of five icon tiles while the full
 * `ShopByCategory` screen carried sixteen photographic ones. Two grids meant two
 * designs of the same thing: Home's tiles had no artwork and no request door, the
 * screen's had no Request-It. A customer learned the categories at home and then
 * saw a different set on the screen that claimed to be the same list.
 *
 * Now there is one grid and one source of truth (`categoryTiles.ts`). What
 * changes between the two placements is only *density*:
 *
 *   density="compact"  Home — 4 across, artwork only, no per-card label row.
 *                      Home already has a heading and a "Explore all"; adding
 *                      sixteen two-line labels there would turn a shelf into a
 *                      wall of text.
 *   density="full"     The screen — 4 across, label row under each card, and the
 *                      not-live clock badge, because that screen's job is to
 *                      explain what is and is not available yet.
 *
 * ── TAP BEHAVIOUR ──────────────────────────────────────────────────────────
 * `onSelectTile` is the caller's, so the two placements can differ: the screen
 * navigates to the catalogue (or to search for a not-live tile), while Home
 * filters the feed in place — which is what its old tiles did, and losing that
 * would be a regression dressed as a redesign.
 */
import React, { useCallback, useState } from 'react';
import { Image, Pressable, View, type LayoutChangeEvent } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { Ionicons } from '@expo/vector-icons';
import {
  BRAND_COLORS,
  BRAND_GRADIENTS,
  SURFACE_CREAM,
  SURFACE_DARK,
} from '@zaff-it/shared/tokens';
import { LinearGradient } from 'expo-linear-gradient';
import {
  PASTEL,
  type CategoryTile,
} from '@/features/catalogue/categoryTiles'
import { NOT_LIVE_TILE_IDS, REQUEST_IT_TILE } from '@/features/catalogue/categoryMeta';
import { cardWidthFor, styles } from './categoryGridStyles';

export type CategoryDensity = 'compact' | 'full';

export interface CategoryGridProps {
  tiles: CategoryTile[];
  density: CategoryDensity;
  /** Show the Request-It door as the last tile. */
  showRequestIt?: boolean;
  onSelectTile: (tile: CategoryTile) => void;
  onRequestIt?: () => void;
  /**
   * Card width override, for a caller that genuinely wants a fixed card. The
   * default is fluid (`CARD_BASIS`), which keeps the grid four across at any
   * container width — pixel widths broke on the web export.
   */
  cardWidth?: number;
}

const CategoryCard: React.FC<{
  item: CategoryTile;
  density: CategoryDensity;
  width: number;
  onPress: (item: CategoryTile) => void;
}> = ({ item, density, width, onPress }) => {
  const surface = SURFACE_CREAM;
  const live = !NOT_LIVE_TILE_IDS.has(item.id);
  const compact = density === 'compact';

  return (
    <Pressable
      onPress={() => onPress(item)}
      accessibilityRole="button"
      accessibilityLabel={`${item.title.replace('\n', ' ')}${live ? '' : ', not available yet'}`}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: surface.surface1, borderColor: surface.border },
        { width },
        pressed && { transform: [{ scale: 0.97 }], opacity: 0.92 },
      ]}
    >
      {/*
        * Artwork area is a ratio of the card's own width, so it scales with the
        * row instead of assuming a screen size. `aspectRatio` needs no measurement
        * and survives the web export, a tablet, and a rotating device alike.
        */}
      <View style={[styles.cardImageWrap, { aspectRatio: compact ? 1.06 : 1.14 }]}>
        <View
          style={[
            styles.pastelDisc,
            { backgroundColor: PASTEL[item.backdrop], width: '68%', aspectRatio: 1 },
          ]}
        />
        <Image
          source={item.image}
          style={[styles.cardImage, !live && { opacity: 0.55 }]}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
        />
        {!live ? (
          <View style={[styles.soonBadge, { backgroundColor: surface.surface2 }]}>
            <Ionicons name="time-outline" size={10} color={surface.textMuted} />
          </View>
        ) : null}
        <View
          style={[
            styles.cardIconDisc,
            { backgroundColor: live ? BRAND_COLORS.goldenYellowLight : surface.surface3 },
          ]}
        >
          <Ionicons
            name={item.icon}
            size={9}
            color={live ? BRAND_COLORS.charcoalBlack : surface.textMuted}
          />
        </View>
      </View>

      {/* Two lines at both densities — see cardTitleCompact for why. */}
      <View style={[styles.cardFooter, compact && styles.cardFooterCompact]}>
        <Text
          style={[styles.cardTitle, compact && styles.cardTitleCompact, { color: surface.textPrimary }]}
          numberOfLines={2}
        >
          {compact ? item.title.replace('\n', ' ') : item.title}
        </Text>
      </View>
    </Pressable>
  );
};

const RequestItCard: React.FC<{ width: number; onPress?: () => void }> = ({ width, onPress }) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel="Request-It — ask for something we don't stock"
    style={({ pressed }) => [
      styles.requestCard,
      { width },
      pressed && { transform: [{ scale: 0.97 }] },
    ]}
  >
    <LinearGradient
      colors={[SURFACE_DARK.background, BRAND_GRADIENTS.goldHalo[0]]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.requestGradient}
    >
      <View
        style={[
          styles.requestIconBox,
          {
            backgroundColor: BRAND_COLORS.goldenYellowGlow,
            borderColor: BRAND_COLORS.goldenYellowLight,
          },
        ]}
      >
        <Ionicons name={REQUEST_IT_TILE.icon} size={24} color={BRAND_COLORS.goldenYellow} />
      </View>
      <Text style={[styles.requestLabel, { color: BRAND_COLORS.goldenYellow }]} numberOfLines={1}>
        {REQUEST_IT_TILE.title}
      </Text>
      <View style={[styles.requestChip, { backgroundColor: BRAND_COLORS.goldenYellow }]}>
        <Text style={[styles.requestChipText, { color: BRAND_COLORS.charcoalBlack }]}>SPECIAL</Text>
      </View>
    </LinearGradient>
  </Pressable>
);

export const CategoryGrid: React.FC<CategoryGridProps> = ({
  tiles,
  density,
  showRequestIt = false,
  onSelectTile,
  onRequestIt,
  cardWidth,
}) => {
  /*
   * The row measures itself. A percentage cannot work alongside `gap` (the gaps
   * are added on top of the shares, so four 25% cards never fit), and the screen
   * width is not the row width on web or on a tablet. One measurement, one truth.
   */
  const [rowWidth, setRowWidth] = useState(0);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const next = e.nativeEvent.layout.width;
    setRowWidth((prev) => (Math.abs(prev - next) > 0.5 ? next : prev));
  }, []);

  const width = cardWidth ?? cardWidthFor(rowWidth);

  return (
    <View style={styles.grid} onLayout={onLayout}>
      {tiles.map((item) => (
        <CategoryCard
          key={item.id}
          item={item}
          density={density}
          width={width}
          onPress={onSelectTile}
        />
      ))}
      {showRequestIt ? <RequestItCard width={width} onPress={onRequestIt} /> : null}
    </View>
  );
};

export default CategoryGrid;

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
import { WARM } from '@zaff-it/shared/warm';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  BRAND_COLORS,
  BRAND_GRADIENTS,
  SPACING,
  SURFACE_CREAM,
  SURFACE_DARK,
} from '@zaff-it/shared/tokens';
import { LinearGradient } from 'expo-linear-gradient';
import { type CategoryTile } from '@/features/catalogue/categoryTiles';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import type { CategoryTitleKey } from '@/features/catalogue/categoryMeta';
import { NOT_LIVE_TILE_IDS, REQUEST_IT_TILE } from '@/features/catalogue/categoryMeta';
import { cardWidthFor, rowCardWidthFor, styles } from './categoryGridStyles';

export type CategoryDensity = 'compact' | 'full';
export type CategoryLayout = 'grid' | 'row';

/** Per-tier accent. The disc colour is the only thing that changes. */
export interface TierAccent {
  disc: string;
  ink: string;
}

/**
 * Kwick is the brand: gold, "we have it, it is coming now".
 *
 * Same Day deliberately is *not* gold. Two tiers tinted the same read as one tier
 * with a heading; the customer then treats a 2-hour tile as if it were a 25-minute
 * one and is disappointed at checkout. Blue is the app's neutral "planned" accent
 * (`SEMANTIC_RAMPS.info`), so the promise and the colour agree.
 */
export const TIER_ACCENTS: Record<'kwick' | 'same-day', TierAccent> = {
  kwick: { disc: BRAND_COLORS.goldenYellowLight, ink: WARM.ink },
  /*
   * Same Day used the info ramp's blue. On the warm palette that is the one cool
   * object on the page — it read as a different product, not as a slower tier.
   * Sand instead: a warmer, quieter room, and the difference between the tiers is
   * now "fast green" vs "calm sand" rather than "green vs blue".
   */
  'same-day': { disc: WARM.sandTint, ink: WARM.ink },
};

export interface CategoryGridProps {
  tiles: CategoryTile[];
  density: CategoryDensity;
  /** 'grid' wraps rows (default); 'row' renders all tiles on a single horizontal strip. */
  layout?: CategoryLayout;
  /** Pulls a horizontal row past screen padding so edge tiles peek smoothly. */
  bleed?: boolean;
  /** Show the Request-It door as the last tile. */
  showRequestIt?: boolean;
  onSelectTile: (tile: CategoryTile) => void;
  onRequestIt?: () => void;
  /**
   * Which tier this grid belongs to. Only the accent differs — the card layout is
   * identical, because a customer should not have to relearn the card when they
   * move between tiers.
   */
  accent?: TierAccent;
  /**
   * The active dictionary. Optional so a caller that is not localised yet still
   * renders (English from the tile data) instead of crashing — but every
   * customer-facing placement should pass it.
   */
  t?: Partial<Record<CategoryTitleKey, string>>;
  /**
   * Card width override, for a caller that genuinely wants a fixed card. The
   * default is fluid (measured), which keeps the grid four across at any container
   * width — pixel widths broke on the web export.
   */
  cardWidth?: number;
  /**
   * The word on the "not in the catalogue yet" pill. Passed in rather than
   * hardcoded so it is translated with everything else; defaults to the English
   * word so a caller that is not localised yet still renders the *state* rather
   * than an empty gold chip.
   */
  soonLabel?: string;
  /**
   * Whether a shelf with no catalogue yet wears its "Soon" pill.
   *
   * Home turns it off and says it once, under each tier, in a sentence: the audit
   * of the live Home screen found ten gold pills across sixteen tiles, which reads
   * as an unfinished shop rather than as three shelves opening soon. The tile is
   * still honest without it — its accessibility label says "not available yet", and
   * a tap still lands on a search that answers "do we have it" — and the sentence
   * is where the customer reads *why* the tap searched.
   *
   * The Shop-by-Category screen keeps the pills: there the grid is the whole
   * screen, there is no sentence beside it, and a door that leads somewhere else
   * needs to say so on its own face.
   */
  showSoonBadge?: boolean;
}

/**
 * One category card: artwork on top, then a footer of gold icon disc + label +
 * chevron. That footer is the reference design's whole signature — the gold disc
 * anchors the eye, the chevron says "this opens something", and the two-line
 * label is what makes "Fresh Fruits & Vegetables" fit without a truncation.
 *
 * The disc used to sit on the artwork at 16pt. At four-across on a 414pt phone a
 * card is ~91pt wide; a legible disc needs ~24pt, and on the artwork it either
 * covers the product or shrinks to a dot. Moving it into the footer is what makes
 * it read at this size.
 */
const CategoryCard: React.FC<{
  item: CategoryTile;
  density: CategoryDensity;
  width: number;
  /**
   * The resolved, already-localised name. It arrives as a string rather than a
   * dictionary because the card should not have to know how translation works —
   * and because a test can then render it with a literal.
   */
  label: string;
  /** Localised "not available yet" word for the pill; see `CategoryGridProps`. */
  soonLabel: string;
  /** See `CategoryGridProps.showSoonBadge`. */
  showSoonBadge: boolean;
  onPress: (item: CategoryTile) => void;
}> = ({ item, density, width, label, soonLabel, showSoonBadge, onPress }) => {
  const surface = SURFACE_CREAM;
  const live = !NOT_LIVE_TILE_IDS.has(item.id);
  const compact = density === 'compact';
  const size = compact ? 'sm' : 'md';
  /*
   * The chevron is an affordance, not information — and at four-across on a phone
   * a card is ~91pt wide, where a 9pt glyph plus its gap costs the label about six
   * characters. That was the difference between "Fresh Fruits & Veg" and
   * "Fresh Fruits...". So it appears only when the card can afford it (tablets,
   * three-across shelves) and the label wins on phones.
   */
  /*
   * Only when the card is genuinely wide. At four-across a phone card is ~91pt and
   * the chevron's 14pt came straight out of the label — that is what turned
   * "ReSha Modest Wear" into "ReSha / Modest …" on the Shop-by-Category screen,
   * while the home grid (same component, compact) kept the whole name.
   */
  const showChevron = !compact && width >= 170;

  return (
    <Pressable
      onPress={() => onPress(item)}
      accessibilityRole="button"
      accessibilityLabel={`${label.replace('\n', ' ')}${live ? '' : ', not available yet'}`}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: surface.surface1, borderColor: surface.border, width },
        pressed && { transform: [{ scale: 0.97 }], opacity: 0.92 },
      ]}
    >
      {/* Artwork area is a ratio of the card's own width — no screen assumptions. */}
      <View style={[styles.cardImageWrap, { aspectRatio: compact ? 1.0 : 1.04 }]}>
        {/*
         * Full colour even when the shelf is not stocked yet. Half-opacity art was
         * the old treatment and it made ten of the sixteen tiles — Zaff Pharmacy,
         * Beauty & Care, and the whole Same Day tier — look broken instead of
         * upcoming. The state is carried by the pill, which is a word and cannot
         * be misread as a rendering fault.
         */}
        <Image
          source={item.image}
          style={styles.cardImage}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
        />
        {!live && showSoonBadge ? (
          <View
            style={[
              styles.soonBadge,
              {
                /*
                 * Sand, not brand. "Soon" is the absence of an action; painted
                 * in the action green it read as "available" on every tile that
                 * has no catalogue yet, which is the most tiles on this screen.
                 */
                backgroundColor: WARM.sandTint,
                borderColor: WARM.sandBorder,
                borderWidth: StyleSheet.hairlineWidth,
              },
            ]}
          >
            <Text style={[styles.soonBadgeText, { color: WARM.ink }]} numberOfLines={1}>
              {soonLabel}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Footer: the label, and the chevron where the card can afford one. */}
      <View style={[styles.cardFooter, compact && styles.cardFooterCompact]}>
        <Text
          style={[
            styles.cardTitle,
            size === 'sm' && styles.cardTitleSm,
            { color: surface.textPrimary },
          ]}
          /* Three lines in both densities. "Fruits & Vegetables" needs a third at
           * 10.5pt in a 78pt label box, and "ReSha Modest Wear" needs one at 11.5pt
           * in a 120pt box: an ellipsis after "&" or after "Modest" is the one thing
           * a category name must never do. The footer reserves the third line, so
           * the row stays level. */
          numberOfLines={3}
        >
          {/*
           * The designed line break is kept in both densities. Flattening it (which
           * this card used to do for the compact grid) turned a two-line label into
           * three at the larger size and ellipsised it to "Fresh Fruits & ..", and
           * "ReSha Modest .." after that — the label is the one thing on the card
           * that must survive intact.
           */}
          {label}
        </Text>
        {showChevron ? (
          <Ionicons name="chevron-forward" size={9} color={surface.textMuted} />
        ) : null}
      </View>
    </Pressable>
  );
};

const RequestItCard: React.FC<{ width: number; onPress?: () => void }> = ({ width, onPress }) => {
  const tr = getTranslation(useAppStore((s) => s.language));
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={tr.reqItHint}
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
          <Ionicons name={REQUEST_IT_TILE.icon} size={24} color={SURFACE_DARK.brandOnDark} />
        </View>
        <Text style={[styles.requestLabel, { color: SURFACE_DARK.brandOnDark }]} numberOfLines={1}>
          {tr.reqItTitle ?? REQUEST_IT_TILE.title}
        </Text>
        <View style={[styles.requestChip, { backgroundColor: BRAND_COLORS.goldenYellow }]}>
          <Text style={[styles.requestChipText, { color: BRAND_COLORS.charcoalBlack }]}>
            {tr.reqItChip}
          </Text>
        </View>
      </LinearGradient>
    </Pressable>
  );
};

export const CategoryGrid: React.FC<CategoryGridProps> = ({
  tiles,
  density,
  layout = 'grid',
  bleed = false,
  showRequestIt = false,
  onSelectTile,
  onRequestIt,
  t,
  cardWidth,
  soonLabel = 'Soon',
  showSoonBadge = true,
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

  const width =
    cardWidth ??
    (layout === 'row'
      ? rowCardWidthFor(rowWidth, bleed ? SPACING.screenPadding : 0)
      : cardWidthFor(rowWidth));

  const cards = (
    <>
      {tiles.map((item) => (
        <CategoryCard
          key={item.id}
          item={item}
          density={density}
          width={width}
          label={t?.[item.titleKey] ?? item.title}
          soonLabel={soonLabel}
          showSoonBadge={showSoonBadge}
          onPress={onSelectTile}
        />
      ))}
      {showRequestIt ? <RequestItCard width={width} onPress={onRequestIt} /> : null}
    </>
  );

  if (layout === 'row') {
    return (
      <View style={bleed ? styles.rowOuterBleed : undefined} onLayout={onLayout}>
        <ScrollView
          horizontal
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.rowContent, bleed && styles.rowContentBleed]}
        >
          {cards}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.grid} onLayout={onLayout}>
      {cards}
    </View>
  );
};

export default CategoryGrid;

/**
 * "Shop By Category" — the heading, the "Explore all" door, and then **two tiers
 * stacked, not switched**.
 *
 * ```text
 *  Shop By Category                              Explore All →
 *
 *  ⚡ ZAFF KWICK                                  25–30 MIN
 *  ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐
 *  │ Fruits │ │ Dairy  │ │Grocery │ │Snacks  │
 *  └────────┘ └────────┘ └────────┘ └────────┘
 *
 *  📅 ZAFF SAME DAY                                  MAX 2 HR
 *  ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐
 *  │Furniture│ │Electronics│ │Gifts│ │Festive│
 *  └────────┘ └────────┘ └────────┘ └────────┘
 * ```
 *
 * ## Why stacked, when the header has a tier switch
 *
 * The section used to show one tier's grid and follow the promise chip in the
 * header. That made the two promises an either/or question asked *before* the
 * customer had seen either — and the founder's point is the opposite: Kwick is
 * what you need now, Same Day is what you plan, and a marketplace should show
 * both answers in one scroll instead of hiding one behind a control.
 *
 * So the order is fixed and literal:
 *
 *   1. **Zaff Kwick** — the tier's name and its promise (25–30 min),
 *   2. **its categories** — the eight shelves that are in a 25-minute radius,
 *   3. **Zaff Same Day** — the second promise, named, with its own window,
 *   4. **the Same Day categories** — the shelves that are planned, not rushed.
 *
 * There is no product rail between the two tiers. There was one for a day: a
 * horizontal strip of cards under "Products", between the Kwick grid and the
 * Same Day heading. It duplicated the feed directly below it, and it split the two
 * promises apart with a third thing that belonged to neither. The rows here are
 * category doors, and the products are where they have always been.
 *
 * The header chip still says which promise the basket will get at checkout; it no
 * longer decides which half of this section exists.
 *
 * ## The dead-tile problem
 *
 * Ten of the sixteen category tiles (pharmacy, beauty, tech, toys …) have no
 * catalogue behind them yet. Those route to search — which answers "do we have it"
 * honestly — instead of resetting the feed to everything, which is what
 * `setSelectedCategory(undefined && … ? … : 'All')` used to do. A tap that changes
 * the screen in a way unrelated to the tap is the worst kind of broken.
 */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import type { TranslationDictionary } from '@/i18n';
import { RADII, SPACING, TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import { CategoryGrid, TIER_ACCENTS } from '@/features/catalogue/components/CategoryGrid';
import {
  KWICK_CATEGORIES,
  SAME_DAY_CATEGORIES,
  type CategoryTile,
} from '@/features/catalogue/categoryTiles';
import { NOT_LIVE_TILE_IDS } from '@/features/catalogue/categoryMeta';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CustomerStackParamList } from '@/navigation/types';
import { styles as homeStyles } from '@/features/home/homeStyles';
import { SectionHead } from './SectionHead';

export interface ShopByCategorySectionProps {
  t: TranslationDictionary;
  /** Text colour from the page's surface — the section does not own a palette. */
  surface: { textPrimary: string; textMuted: string };
  /**
   * What the feed is filtered by right now.
   *
   * Needed, not decorative: tapping the tile you are already inside *clears* the
   * filter. Dropping that would leave a customer stuck in a category with no way
   * back except the search box.
   */
  selectedCategoryId: string;
  /** Filters this feed in place; `'All'` clears it. */
  /**
   * @deprecated Tiles open their own page now; the feed is no longer filtered by
   * a tile tap. Kept in the interface so the caller keeps compiling — remove both
   * when the home screen is next touched.
   */
  onSelectCategory: (categoryId: string) => void;
  /** Opens the full category screen, carrying the current tier. */
  onExploreAll: () => void;
  /** Search, for tiles whose shelf is not live yet. */
  onSearchFor: (query: string) => void;
}

/**
 * One tier's name line: the glyph, the promise, and the window.
 *
 * The badge is the promise, so it is never omitted — a tier name with no window
 * next to it is a brand word, and the difference between 25 minutes and 2 hours is
 * the only reason there are two sections.
 */
const TierHeading: React.FC<{
  title: string;
  badge: string;
  icon: keyof typeof Ionicons.glyphMap;
  accent: { disc: string; ink: string };
  a11y: string;
}> = ({ title, badge, icon, accent, a11y }) => (
  <View style={local.heading} accessible accessibilityLabel={a11y} accessibilityRole="header">
    <View style={[local.disc, { backgroundColor: accent.disc }]}>
      <Ionicons name={icon} size={15} color={accent.ink} />
    </View>
    <Text style={local.headingTitle} numberOfLines={1}>
      {title}
    </Text>
    <View style={local.badge}>
      <Text style={local.badgeText}>{badge}</Text>
    </View>
  </View>
);

/**
 * One muted sentence under a tier's grid: how many of its shelves open soon, and
 * what a tap on one does.
 *
 * This replaces ten gold "Soon" pills. The pills were honest but they made the
 * home screen — where six of the eight Kwick tiles carried one — read as a shop
 * that has not opened yet. A sentence is read once and understood; a pill repeated
 * ten times is read as noise and then as a fault.
 */
const TierNote: React.FC<{ count: number; note: string; colour: string }> = ({
  count,
  note,
  colour,
}) =>
  count === 0 ? null : (
    <Text style={[local.soonNote, { color: colour }]}>
      {count} {note}
    </Text>
  );

const notLive = (tiles: readonly { id: string }[]): number =>
  tiles.filter((tile) => NOT_LIVE_TILE_IDS.has(tile.id)).length;

export function ShopByCategorySection({
  t,
  surface,
  onExploreAll,
  onSearchFor,
}: ShopByCategorySectionProps): React.ReactElement {
  /*
   * A tile is a door, not a filter.
   *
   * It used to re-filter the home feed in place, which meant the customer tapped
   * "Fruits" and stayed on the same screen with fewer rows — the tap appeared not
   * to work, and there was nowhere for a category's own banner to live. A tile now
   * opens that shelf's page (`CategoryDeepDive`), which already renders the aisle's
   * items, its counts and its creative.
   *
   * Shelves that are not live yet still go to search: an empty page is a worse
   * answer than a search that says "nothing here yet".
   */
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const onTile = (tile: CategoryTile) => {
    if (NOT_LIVE_TILE_IDS.has(tile.id)) {
      onSearchFor(tile.title.replace(/\n/g, ' '));
      return;
    }
    const category = tile.catalogueCategories[0] ?? tile.id;
    navigation.navigate('CategoryDeepDive', { category });
  };

  return (
    <>
      <SectionHead
        title={t.homeShopByCategory}
        surface={surface}
        trailing={
          <Pressable
            onPress={onExploreAll}
            accessibilityRole="button"
            /* The row is "Shop By Category" on one side and this on the other, so the
               accessible name has to say what it opens, not just "Explore All". */
            accessibilityLabel={`${t.homeExploreAll}: ${t.homeShopByCategory}`}
            style={homeStyles.seeAllBtn}
            hitSlop={TOUCH_TARGETS.hitSlopDefault}
          >
            <Text style={[homeStyles.seeAllText, { color: surface.textPrimary }]}>
              {t.homeExploreAll}
            </Text>
            <Ionicons name="arrow-forward" size={15} color={surface.textPrimary} />
          </Pressable>
        }
      />

      {/* ── 1. Zaff Kwick ───────────────────────────────────────────────── */}
      <TierHeading
        title={t.homeTierKwickTitle}
        badge={t.tierKwickBadge}
        icon="flash"
        accent={TIER_ACCENTS.kwick}
        a11y={`${t.homeTierKwickTitle}, ${t.tierKwickBadge}`}
      />

      {/*
       * The Kwick shelves, where they have always been: directly under the tier's
       * name. The tile grid is the section's own furniture — a "Shop By Category"
       * block with no categories under the first tier is a heading over nothing.
       */}
      <CategoryGrid
        tiles={KWICK_CATEGORIES}
        density="compact"
        t={t}
        accent={TIER_ACCENTS.kwick}
        soonLabel={t.shopSoonChip}
        showSoonBadge={false}
        onSelectTile={onTile}
      />
      <TierNote
        count={notLive(KWICK_CATEGORIES)}
        note={t.shopComingSoonNote}
        colour={surface.textMuted}
      />

      {/* ── 2. Zaff Same Day ────────────────────────────────────────────── */}
      <TierHeading
        title={t.homeTierSameDayTitle}
        badge={t.tierSameDayBadge}
        icon="calendar"
        accent={TIER_ACCENTS['same-day']}
        a11y={`${t.homeTierSameDayTitle}, ${t.tierSameDayBadge}`}
      />

      {/* ── 3. What Same Day is for: the shelves you plan around ─────────── */}
      <CategoryGrid
        tiles={SAME_DAY_CATEGORIES}
        density="compact"
        t={t}
        accent={TIER_ACCENTS['same-day']}
        soonLabel={t.shopSoonChip}
        showSoonBadge={false}
        onSelectTile={onTile}
      />
      <TierNote
        count={notLive(SAME_DAY_CATEGORIES)}
        note={t.shopComingSoonNote}
        colour={surface.textMuted}
      />
    </>
  );
}

const local = StyleSheet.create({
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    /* The head above already ends with `RHYTHM.insideSection` (12) — a tier label
     * is part of that section, not a new one, so it adds no gap of its own. Measured
     * at 390dp the two headings sat 50dp apart, which read as two sections. */
    marginTop: 0,
    marginBottom: SPACING.sm,
    /* 28dp, not the 44dp touch minimum: this row is a label, not a control. The
       44dp was pushing the heading past its own text and left a hole between
       "Shop By Category" and "Zaff Kwick". */
    minHeight: 28,
  },
  disc: {
    width: 24,
    height: 24,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /*
   * A tier name is a sub-heading, so it is smaller than "Shop By Category" — it used
   * to be 800 weight at label size, which made the child louder than the parent and
   * left the screen with two competing titles and no order.
   */
  /*
   * A second level, on purpose: 15/700 is one rung under `SectionHead`'s 17/800, so
   * "Zaff Kwick" reads as belonging to "Shop By Category" rather than competing with
   * it. It was 14.5, which is off the ladder — a size nobody could name from memory.
   */
  headingTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  badge: {
    paddingHorizontal: SPACING.xs + 2,
    paddingVertical: 2,
    borderRadius: RADII.sm,
    backgroundColor: 'rgba(23,20,14,0.06)',
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.1,
    color: 'rgba(23,20,14,0.62)',
  },
  soonNote: {
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '400',
    marginTop: 12,
    marginBottom: SPACING.xxs,
  },
});

export default ShopByCategorySection;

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
 *  Products
 *  ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐
 *  │ Milk │ │ Atta │ │ Eggs │ │ Dal  │   →
 *  └──────┘ └──────┘ └──────┘ └──────┘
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
 *   3. **Products** — the shelf you can actually order right now,
 *   4. **Zaff Same Day** — the second promise, named, with its own window,
 *   5. **the Same Day categories** — the shelves that are planned, not rushed.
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
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import type { TranslationDictionary } from '@/i18n';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import { RADII, SPACING, TYPOGRAPHY, TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import { CategoryGrid, TIER_ACCENTS } from '@/features/catalogue/components/CategoryGrid';
import {
  KWICK_CATEGORIES,
  SAME_DAY_CATEGORIES,
  type CategoryTile,
} from '@/features/catalogue/categoryTiles';
import { NOT_LIVE_TILE_IDS } from '@/features/catalogue/categoryMeta';
import { CompactProductCard } from '@/features/home/components/CompactProductCard';
import type { ProductCardCartLine } from '@/features/home/components/ProductCard';
import { styles as homeStyles } from '@/features/home/homeStyles';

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
  onSelectCategory: (categoryId: string) => void;
  /** Opens the full category screen, carrying the current tier. */
  onExploreAll: () => void;
  /** Search, for tiles whose shelf is not live yet. */
  onSearchFor: (query: string) => void;
  /** The Kwick rail: what can be delivered now. */
  products: CatalogueProduct[];
  cartLine: (productId: string) => ProductCardCartLine | undefined;
  onAdd: (item: CatalogueProduct) => void;
  onChangeQuantity: (productId: string, delta: number) => void;
  onOpenProduct: (item: CatalogueProduct) => void;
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

export function ShopByCategorySection({
  t,
  surface,
  selectedCategoryId,
  onSelectCategory,
  onExploreAll,
  onSearchFor,
  products,
  cartLine,
  onAdd,
  onChangeQuantity,
  onOpenProduct,
}: ShopByCategorySectionProps): React.ReactElement {
  const railItems = products.slice(0, 10);

  const onTile = (tile: CategoryTile) => {
    if (NOT_LIVE_TILE_IDS.has(tile.id)) {
      onSearchFor(tile.title.replace(/\n/g, ' '));
      return;
    }
    const categoryId = tile.catalogueCategories[0];
    onSelectCategory(categoryId && selectedCategoryId !== categoryId ? categoryId : 'All');
  };

  return (
    <>
      <View style={homeStyles.sectionHeaderRow}>
        <Text style={[homeStyles.sectionTitle, { color: surface.textPrimary }]}>
          {t.homeShopByCategory}
        </Text>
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
      </View>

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
        onSelectTile={onTile}
      />

      {/* ── 2. Products: what is deliverable right now ──────────────────── */}
      <Text style={[local.subLabel, { color: surface.textMuted }]}>{t.homeProductsTitle}</Text>
      {railItems.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={homeStyles.rowScroll}
        >
          {railItems.map((item) => (
            <View key={item.product_id} style={homeStyles.rowCardWrap}>
              <CompactProductCard
                item={item}
                inCart={cartLine(item.product_id)}
                onAdd={onAdd}
                onChangeQuantity={onChangeQuantity}
                onOpenDetail={onOpenProduct}
              />
            </View>
          ))}
        </ScrollView>
      ) : (
        /* Empty is a state, not a gap: the rail keeps its label so the customer can
           tell the shelf is empty rather than the section being about to load. */
        <Text style={[local.emptyRail, { color: surface.textMuted }]}>{t.homeEmptySection}</Text>
      )}

      {/* ── 3. Zaff Same Day ────────────────────────────────────────────── */}
      <TierHeading
        title={t.homeTierSameDayTitle}
        badge={t.tierSameDayBadge}
        icon="calendar"
        accent={TIER_ACCENTS['same-day']}
        a11y={`${t.homeTierSameDayTitle}, ${t.tierSameDayBadge}`}
      />

      {/* ── 4. What Same Day is for: the shelves you plan around ─────────── */}
      <CategoryGrid
        tiles={SAME_DAY_CATEGORIES}
        density="compact"
        t={t}
        accent={TIER_ACCENTS['same-day']}
        onSelectTile={onTile}
      />
    </>
  );
}

const local = StyleSheet.create({
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    marginTop: SPACING.sm,
    marginBottom: SPACING.xxs,
    /* 32dp, not the 44dp touch minimum: this row is a label, not a control. The
       44dp was pushing the heading 26dp past its own text and left a hole between
       "Shop By Category" and "Zaff Kwick". */
    minHeight: 32,
  },
  disc: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headingTitle: {
    flex: 1,
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  badge: {
    paddingHorizontal: SPACING.xs + 2,
    paddingVertical: 2,
    borderRadius: RADII.sm,
    backgroundColor: 'rgba(23,20,14,0.06)',
  },
  badgeText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '800',
    letterSpacing: 0.4,
    color: 'rgba(23,20,14,0.62)',
  },
  subLabel: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: SPACING.xxs,
  },
  emptyRail: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    paddingVertical: SPACING.sm,
  },
});

export default ShopByCategorySection;

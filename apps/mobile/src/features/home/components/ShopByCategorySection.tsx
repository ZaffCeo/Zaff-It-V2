/**
 * "Shop By Category" — the heading, the "Explore all" door, and the grid.
 *
 * ```text
 *  Shop By Category                              Explore All →
 *  ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐
 *  │ 🥬     │ │ 🥛     │ │ 🌾     │ │ 🍟     │
 *  │ Fresh  │ │ Dairy  │ │ Grocery│ │ Snacks │
 *  └────────┘ └────────┘ └────────┘ └────────┘
 * ```
 *
 * ## Why this is a file and not 70 lines of `HomeHeader`
 *
 * It was the largest block inside a component that had grown to four jobs — brand
 * rows, search slot, category grid, store rail — and every one of the four kept
 * growing. The grid on its own owns three decisions that a reviewer has to be able to
 * read together:
 *
 *  1. **which tiles** — the tier's list (`KWICK_CATEGORIES` / `SAME_DAY_CATEGORIES`),
 *  2. **what a tap does** — filter this feed, or search, when the shelf is not live,
 *  3. **what a tap must never do** — silently reset the feed to "All", which is what
 *     `setSelectedCategory(undefined && … ? … : 'All')` used to do.
 *
 * ## The dead-tile problem
 *
 * Ten of the sixteen tiles (pharmacy, beauty, tech, toys …) have no catalogue behind
 * them yet. The old handler reset the feed to everything, so tapping "ZAFF Pharmacy"
 * changed the screen in a way unrelated to the tap — the worst kind of broken, because
 * the customer cannot tell whether the shop stocks medicines. Those tiles route to
 * search instead, which answers "do we have it" honestly, and start filtering here the
 * day their shelf goes live.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import type { TranslationDictionary } from '@/i18n';
import { CategoryGrid } from '@/features/catalogue/components/CategoryGrid';
import {
  KWICK_CATEGORIES,
  SAME_DAY_CATEGORIES,
  type CategoryTile,
} from '@/features/catalogue/categoryTiles';
import { NOT_LIVE_TILE_IDS } from '@/features/catalogue/categoryMeta';
import { styles } from '@/features/home/homeStyles';

/** The grid follows the promise, so the two tiers never show the same shelves. */
export const TILES_BY_TIER: Record<'kwick' | 'same-day', CategoryTile[]> = {
  kwick: KWICK_CATEGORIES,
  'same-day': SAME_DAY_CATEGORIES,
};

export type HomeTierId = 'kwick' | 'same-day';

export interface ShopByCategorySectionProps {
  t: TranslationDictionary;
  /** Text colour from the page's surface — the section does not own a palette. */
  surface: { textPrimary: string };
  tier: HomeTierId;
  /**
   * What the feed is filtered by right now.
   *
   * Needed, not decorative: tapping the tile you are already inside *clears* the
   * filter. That toggle is the behaviour the old handler had, and dropping it would
   * leave a customer stuck in a category with no way back except the search box.
   */
  selectedCategoryId: string;
  /** Filters this feed in place; `'All'` clears it. */
  onSelectCategory: (categoryId: string) => void;
  /** Opens the full category screen, carrying the current tier. */
  onExploreAll: () => void;
  /** Search, for tiles whose shelf is not live yet. */
  onSearchFor: (query: string) => void;
}

export function ShopByCategorySection({
  t,
  surface,
  tier,
  selectedCategoryId,
  onSelectCategory,
  onExploreAll,
  onSearchFor,
}: ShopByCategorySectionProps): React.ReactElement {
  const tiles = TILES_BY_TIER[tier];

  return (
    <>
      <View style={styles.sectionHeaderRow}>
        <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
          {t.homeShopByCategory}
        </Text>
        <Pressable
          onPress={onExploreAll}
          accessibilityRole="button"
          /* The row is "Shop By Category" on one side and this on the other, so the
             accessible name has to say what it opens, not just "Explore All". */
          accessibilityLabel={`${t.homeExploreAll}: ${t.homeShopByCategory}`}
          style={styles.seeAllBtn}
        >
          <Text style={[styles.seeAllText, { color: surface.textPrimary }]}>
            {t.homeExploreAll}
          </Text>
          <Ionicons name="arrow-forward" size={15} color={surface.textPrimary} />
        </Pressable>
      </View>

      {/*
       * One grid, shared with the ShopByCategory screen. Compact density: artwork +
       * one line, because Home already has a heading and an "Explore all".
       *
       * No Request-It card here: Home has a dedicated Request-It door further down,
       * and a ninth tile would turn two clean rows into two rows and a straggler.
       */}
      <CategoryGrid
        tiles={tiles}
        density="compact"
        t={t}
        onSelectTile={(tile) => {
          if (NOT_LIVE_TILE_IDS.has(tile.id)) {
            onSearchFor(tile.title.replace('\n', ' '));
            return;
          }
          const categoryId = tile.catalogueCategories[0];
          onSelectCategory(categoryId && selectedCategoryId !== categoryId ? categoryId : 'All');
        }}
      />
    </>
  );
}

export default ShopByCategorySection;

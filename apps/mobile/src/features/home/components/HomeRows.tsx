/**
 * The row shapes the home list renders: a three-up grid row, a horizontal themed
 * row, and the Ask Zaffy banner row.
 *
 * These were three inline closures at the bottom of a 2,300-line screen. The
 * grid row in particular hid a real layout decision in a comment — see
 * `GridRow` below — which is the kind of detail that disappears the moment
 * someone rewrites the list.
 */
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { BRAND_COLORS, SURFACE_CREAM, TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import type { CartFlight } from '@/core/cart/useCartFlight';
import type { TranslationDictionary } from '@/i18n';
import { CompactProductCard } from '@/features/home/components/CompactProductCard';
import { ProductCard, type ProductCardCartLine } from '@/features/home/components/ProductCard';
import { GRID_COLUMNS } from '@/features/home/feedPlan';
import { RAIL_CARD_W, RAIL_GAP, styles } from '@/features/home/homeStyles';

/** Resolves the cart line for a product — passed in, so rows have no cart shape. */
export type CartLineLookup = (productId: string) => ProductCardCartLine | undefined;

export interface GridRowProps {
  items: CatalogueProduct[];
  /** Tapping a tile opens the product sheet. */
  onOpenDetail: (item: CatalogueProduct) => void;
  cartLine: CartLineLookup;
  wishlistIds: Record<string, boolean>;
  onToggleWishlist: (productId: string) => void;
  onAdd: (item: CatalogueProduct) => void;
  onChangeQuantity: (productId: string, delta: number) => void;
  cartFlight: CartFlight;
  t: TranslationDictionary;
  surface?: typeof SURFACE_CREAM;
}

/**
 * One grid row: up to three cards with `flex: 1`.
 *
 * A short last row leaves cards that would otherwise stretch to fill it. The
 * spacers keep every tile exactly one column wide — the sort of thing
 * `numColumns` would have handled, and the reason the list is chunked into rows
 * instead.
 */
export const GridRow: React.FC<GridRowProps> = ({
  items,
  onOpenDetail,
  cartLine,
  wishlistIds,
  onToggleWishlist,
  onAdd,
  onChangeQuantity,
  cartFlight,
  t,
  surface = SURFACE_CREAM,
}) => (
  <View style={styles.gridRow}>
    {items.map((product) => (
      <ProductCard
        key={product.product_id}
        item={product}
        inCart={cartLine(product.product_id)}
        isWishlisted={Boolean(wishlistIds[product.product_id])}
        onToggleWishlist={onToggleWishlist}
        onAdd={onAdd}
        onChangeQuantity={onChangeQuantity}
        onOpenDetail={onOpenDetail}
        cartFlight={cartFlight}
        t={t}
        surface={surface}
      />
    ))}
    {/*
      Pad the last row so a short slot keeps its cards at their real width. Without
      this the remaining cards stretch to fill the row (one card becomes a
      full-width banner of a product), which is the one thing a grid must never do.
    */}
    {Array.from({ length: Math.max(0, GRID_COLUMNS - items.length) }).map((_, index) => (
      <View key={`spacer-${index}`} style={styles.gridSpacer} />
    ))}
  </View>
);

export interface ThemedRowProps {
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  items: CatalogueProduct[];
  badge?: string;
  /** Product ids in the cart, resolved by the caller. */
  cartLine: CartLineLookup;
  onAdd: (item: CatalogueProduct) => void;
  onChangeQuantity: (productId: string, delta: number) => void;
  onOpenDetail: (item: CatalogueProduct) => void;
  /**
   * Shown when a themed row has no items.
   *
   * This was the literal string "Items in this section are coming soon" — the
   * only English sentence left in an otherwise translated screen, so a Hindi or
   * Marwari customer saw one stray English line in the middle of the feed. It is
   * a prop now, fed from the translation dictionary.
   */
  emptyLabel: string;
  surface?: typeof SURFACE_CREAM;
  /**
   * A second line under the title — the promise the rail is making.
   *
   * Optional and unused by most rows: a title is enough for "Steal Deals", but
   * Zaff Fresh has to say *why* it is fresh ("Fresh From Mandi, daily
   * Delivery.") or the green card above it reads as decoration.
   */
  subtitle?: string;
  /**
   * Adds a "See all" button to the header, which opens `onSeeAll`.
   *
   * Omitted for rows that are a taste rather than a slice — "Your Usuals" has no
   * complete list to open, so it gets no button. The label comes from the
   * dictionary (`t.homeSeeAll`), never from a literal here.
   */
  onSeeAll?: () => void;
  seeAllLabel?: string;
}

/** Horizontal themed row: title + icon + optional badge + scrolling cards. */
export const ThemedRow: React.FC<ThemedRowProps> = ({
  title,
  icon,
  items,
  badge,
  cartLine,
  onAdd,
  onChangeQuantity,
  onOpenDetail,
  surface = SURFACE_CREAM,
  subtitle,
  onSeeAll,
  seeAllLabel,
}) =>
  /*
   * No items, no section.
   *
   * The row used to render its heading, its icon and a sentence — "Items in this
   * section are coming soon" — over an empty strip. On a page that already asks the
   * customer to scroll, an empty section is the most expensive kind of content: it
   * costs a screen of attention and pays back one apology. A feed shows what it has.
   */
  items.length === 0 ? null : (
    <View style={styles.rowSection}>
      <View style={styles.sectionHeaderRow}>
        <View style={styles.rowTitleWrap}>
          <Ionicons name={icon} size={16} color={BRAND_COLORS.goldenYellowPressed} />
          {/*
          `flexShrink: 1` + one line. "Steal Deals — Under ₹99 Store" is long
          enough to sit on the badge's pixels: the title had no shrink limit, so
          the badge (which cannot shrink) was pushed past the right edge and the
          customer saw half a badge with no way to read it.
        */}
          <Text
            style={[styles.sectionTitle, { color: surface.textPrimary, flexShrink: 1 }]}
            numberOfLines={1}
          >
            {title}
          </Text>
        </View>
        {/*
        Badge and See-all share the right-hand slot. When both exist the button
        wins: a badge states a fact, a button is the thing the customer can act
        on, and the fresh row already repeats the fact in its subtitle.
      */}
        {onSeeAll && seeAllLabel ? (
          <Pressable
            onPress={onSeeAll}
            accessibilityRole="button"
            accessibilityLabel={seeAllLabel}
            style={styles.seeAllBtn}
            hitSlop={TOUCH_TARGETS.hitSlopDefault}
          >
            <Text style={[styles.seeAllText, { color: surface.textPrimary }]}>{seeAllLabel}</Text>
            <Ionicons name="arrow-forward" size={15} color={surface.textPrimary} />
          </Pressable>
        ) : badge ? (
          <View style={styles.rowBadge}>
            <Text style={styles.rowBadgeText}>{badge}</Text>
          </View>
        ) : null}
      </View>
      {subtitle ? (
        <Text style={[styles.rowSubtitle, { color: surface.textMuted }]}>{subtitle}</Text>
      ) : null}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rowScroll}
        /*
         * Snap, or the rail stops wherever the thumb let go — half a card at the edge
         * reads as a bug, not as freedom. The interval is the card plus the gap from
         * homeStyles, never a number typed here: a snapped rail that is 4 px off looks
         * broken and there is no way to see why.
         *
         * `decelerationRate="fast"` is what makes it feel premium: native momentum,
         * one card per flick, no JS drag layer to fight the gesture recogniser.
         */
        snapToInterval={RAIL_CARD_W + RAIL_GAP}
        snapToAlignment="start"
        decelerationRate="fast"
      >
        {items.map((pr) => (
          <View key={pr.product_id} style={styles.rowCardWrap}>
            <CompactProductCard
              item={pr}
              inCart={cartLine(pr.product_id)}
              onAdd={onAdd}
              onChangeQuantity={onChangeQuantity}
              onOpenDetail={onOpenDetail}
              surface={surface}
            />
          </View>
        ))}
      </ScrollView>
    </View>
  );

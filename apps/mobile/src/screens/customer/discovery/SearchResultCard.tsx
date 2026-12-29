import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, RADII, SEMANTIC } from '@zaff-it/shared/tokens';
import { ProductThumb } from '@/features/catalogue/components/ProductThumb';
import { DietMark } from '@/features/catalogue/components/DietMark';
import { formatPaise } from '@zaff-it/shared/money';
import { styles } from './searchStyles';
import type { SearchRow } from './searchData';
import type { SURFACE_CREAM } from '@zaff-it/shared/tokens';

type SurfaceTokens = typeof SURFACE_CREAM;

/**
 * One search result card.
 *
 * ── WHY THIS IS ITS OWN FILE ────────────────────────────────────────────────
 * It was ninety lines inlined inside `UniversalSearchScreen`'s render, which is
 * how that screen reached its 859-line budget with zero slack. Extracting it was
 * not cosmetic: adding paging to the list required room the screen did not have,
 * and the honest options were "raise the budget" or "move the card out". The card
 * is self-contained — it takes a row and two callbacks and owns no state — so it
 * belonged outside already.
 *
 * ── WHAT IT MUST NOT DECIDE ─────────────────────────────────────────────────
 * It renders `selling_price_paise` and `available_to_sell` exactly as the server
 * sent them. Search results are a read of the catalogue, not an authority on it:
 * the price is re-checked at basket and at checkout, and stock is re-checked when
 * the item is added. Nothing here computes a discount the server did not state,
 * and the "% OFF" pill is derived purely from the two prices the row carries.
 */
export type SearchResultCardProps = {
  row: SearchRow;
  surface: SurfaceTokens;
  /** Units of this exact (product, store) already in the basket. 0 hides the badge. */
  inCartQty: number;
  onOpen: () => void;
  onOpenStore: () => void;
  onQuickAdd: () => void;
};

const formatPrice = (paise: number) => formatPaise(paise);

export const SearchResultCard: React.FC<SearchResultCardProps> = React.memo(
  ({ row, surface, inCartQty, onOpen, onOpenStore, onQuickAdd }) => {
    const off =
      row.mrp_paise > row.selling_price_paise
        ? Math.round(((row.mrp_paise - row.selling_price_paise) / row.mrp_paise) * 100)
        : 0;
    const inStock = row.available_to_sell > 0;

    /*
     * The row identity belongs in the label, not just the visual text: a
     * screen-reader user hears the name, the price and the store, and can decide
     * without entering the card. (Kept outside the tag deliberately — a `>` in a
     * JSX comment inside a tag truncates the tag for the a11y scanner, which
     * then reports a labelled button as bare.)
     */
    return (
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`Open ${row.name}, ${formatPrice(row.selling_price_paise)}, ${
          inStock ? `in stock at ${row.store_name}` : 'out of stock'
        }`}
        style={({ pressed }) => [
          styles.resultCard,
          {
            backgroundColor: surface.surface1,
            borderColor: surface.borderStrong,
            opacity: pressed ? 0.94 : 1,
            transform: [{ scale: pressed ? 0.985 : 1 }],
          },
        ]}
      >
        {/* Every fallback the catalogue owns, not an emoji handed to the image
            loader as a URL — which is what made photo-less results grey squares. */}
        <ProductThumb
          name={row.name}
          uri={row.image_url}
          size={72}
          radius={RADII.md}
          testID={`search-thumb-${row.product_id}`}
        />
        <View style={styles.resultBody}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {/* Only when the catalogue has recorded it — an unknown item gets no
                mark at all, rather than a guessed green square. */}
            <DietMark dietary={row.dietary} size={12} />
            <Text
              numberOfLines={2}
              style={[styles.resultName, { color: surface.textPrimary, flexShrink: 1 }]}
            >
              {row.name}
            </Text>
          </View>
          <Pressable
            onPress={onOpenStore}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Browse ${row.store_name}`}
            style={styles.storeTap}
          >
            <Text numberOfLines={1} style={[styles.resultStore, { color: surface.textSecondary }]}>
              🏪 {row.store_name}
              {row.category_name ? ` · ${row.category_name}` : ''}
            </Text>
          </Pressable>
          <View style={styles.priceRow}>
            <Text style={[styles.resultPrice, { color: surface.textPrimary }]}>
              {formatPrice(row.selling_price_paise)}
            </Text>
            {off > 0 && (
              <>
                <Text style={[styles.resultMrp, { color: surface.textMuted }]}>
                  {formatPrice(row.mrp_paise)}
                </Text>
                <View style={styles.offPill}>
                  <Text style={styles.offText}>{off}% OFF</Text>
                </View>
              </>
            )}
          </View>
          <View style={styles.metaRow}>
            <View
              style={[
                styles.stockPill,
                {
                  backgroundColor: inStock ? 'rgba(12,131,31,0.12)' : 'rgba(220,38,38,0.12)',
                },
              ]}
            >
              <Text
                style={[
                  styles.stockPillText,
                  { color: inStock ? BRAND_COLORS.electricGreen : SEMANTIC.danger },
                ]}
              >
                {inStock ? `In stock · ${row.unit_label}` : 'Out of stock'}
              </Text>
            </View>
            {inStock ? (
              <Pressable
                onPress={onQuickAdd}
                accessibilityRole="button"
                accessibilityLabel={`Add ${row.name} to basket`}
                style={({ pressed }) => [styles.quickAddBtn, { opacity: pressed ? 0.85 : 1 }]}
              >
                {inCartQty > 0 ? <Text style={styles.quickAddQty}>{inCartQty}</Text> : null}
                <Ionicons name="add" size={16} color={BRAND_COLORS.charcoalBlack} />
              </Pressable>
            ) : null}
          </View>
        </View>
      </Pressable>
    );
  },
);

SearchResultCard.displayName = 'SearchResultCard';

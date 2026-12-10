/**
 * One product tile on the home grid.
 *
 * Pulled out of `CustomerHomeScreen` unchanged. The screen used to define this
 * as an inline closure that closed over fourteen pieces of component state, so
 * the tile could not be rendered, storybooked or reasoned about on its own — and
 * every card re-ran `cartItems.find(...)` against the same array.
 *
 * The props are deliberately explicit: everything the tile reads is passed in.
 * `cartItems` is not passed as a whole array; the caller resolves the one line
 * this product needs (`inCart`), which keeps the lookup out of the tile and lets
 * the list virtualise without the tile depending on cart shape.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import {
  BRAND_COLORS,
  STATUS_COLORS,
  SURFACE_CREAM,
  TOUCH_TARGETS,
  pickProductArt,
} from '@zaff-it/shared/tokens';
import { formatPaise } from '@/store/useAppStore';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import type { CartFlight } from '@/core/cart/useCartFlight';
import type { TranslationDictionary } from '@/i18n';
import { PopInView, BouncePress } from '@/shared/ui';
import { styles } from '@/features/home/homeStyles';
import { catalogueArtFor } from '@/features/catalogue/catalogueArt';

/** The cart line for this product, or `undefined` when it is not in the cart. */
export interface ProductCardCartLine {
  quantity: number;
}

export interface ProductCardProps {
  item: CatalogueProduct;
  /** Resolved by the caller: the cart line for `item`, if any. */
  inCart: ProductCardCartLine | undefined;
  isWishlisted: boolean;
  onToggleWishlist: (productId: string) => void;
  /** Add button (empty cart line). */
  onAdd: (item: CatalogueProduct) => void;
  /** Stepper +/- as one call, same contract as the store. */
  onChangeQuantity: (productId: string, delta: number) => void;
  cartFlight: CartFlight;
  t: TranslationDictionary;
  surface?: typeof SURFACE_CREAM;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  item,
  inCart,
  isWishlisted,
  onToggleWishlist,
  onAdd,
  onChangeQuantity,
  cartFlight,
  t,
  surface = SURFACE_CREAM,
}) => {
  const outOfStock = item.available_to_sell <= 0;
  const savingsPaise = Math.max(0, item.mrp_paise - item.selling_price_paise);
  const discountPct =
    item.mrp_paise > item.selling_price_paise
      ? Math.round(((item.mrp_paise - item.selling_price_paise) / item.mrp_paise) * 100)
      : 0;
  const imageUrl =
    typeof item.image_url === 'string' && item.image_url.length > 0 ? item.image_url : null;
  /*
   * The fallback chain, in order of how much it tells the customer:
   *
   *   1. `image_url`      — the catalogue's own photograph, best and freshest.
   *   2. packed pack art  — for a branded SKU the pack *is* the product; the
   *                         customer spots the Tata Salt bag before the words.
   *   3. produce art      — for `Zaff Fresh` fruit and veg, the bundled photo.
   *   4. emoji            — always renders, never wrong, never blank.
   *
   * Steps 2 and 3 are local `require`s: no network, no spinner, no layout shift
   * when the feed recycles a row on a 4G connection.
   */
  const localArt = imageUrl ? null : catalogueArtFor(item.name);

  return (
    <View
      style={[
        styles.productCard,
        {
          backgroundColor: surface.surface1,
          borderColor: surface.border,
        },
      ]}
    >
      {/* Visual: DB photography → bundled pack/produce art → emoji */}
      <View style={[styles.productVisualBox, { backgroundColor: surface.surface2 }]}>
        {imageUrl ? (
          <Image
            source={{ uri: imageUrl }}
            style={styles.productImage}
            contentFit="contain"
            /*
             * `memory-disk` is the reason this moved off RN's Image at all:
             * a product card is re-rendered every time the feed recycles a row,
             * and without a disk cache each recycle is a fresh network request
             * on the 4G connection this app targets.
             */
            cachePolicy="memory-disk"
            transition={120}
            accessibilityLabel={item.name}
          />
        ) : localArt ? (
          <Image
            source={localArt}
            style={styles.productImage}
            contentFit="contain"
            transition={120}
            accessibilityLabel={item.name}
          />
        ) : (
          <Text style={styles.productArtText} accessibilityLabel={item.name}>
            {pickProductArt(item.name)}
          </Text>
        )}

        {/* Blinkit-style discount badge */}
        <View style={[styles.discountBadge, discountPct > 0 ? null : styles.freshBadge]}>
          <Text style={[styles.discountBadgeText, discountPct > 0 ? null : styles.freshBadgeText]}>
            {discountPct > 0 ? `${discountPct}% OFF` : 'FRESH'}
          </Text>
        </View>

        <Pressable
          onPress={() => onToggleWishlist(item.product_id)}
          accessibilityRole="button"
          accessibilityLabel={`Wishlist ${item.name}`}
          style={styles.heartBtn}
          hitSlop={TOUCH_TARGETS.hitSlopDefault}
        >
          <Ionicons
            name={isWishlisted ? 'heart' : 'heart-outline'}
            size={17}
            color={isWishlisted ? STATUS_COLORS.error : surface.textMuted}
          />
        </Pressable>

        {/* ETA promise chip overlay (glass) */}
        <View style={styles.etaChip}>
          <Ionicons name="flash" size={10} color={BRAND_COLORS.electricGreen} />
          <Text style={[styles.etaText, { color: BRAND_COLORS.electricGreen }]}>
            {item.eta_min_minutes}-{item.eta_max_minutes} {t.etaUnit}
          </Text>
        </View>
      </View>

      <Text style={[styles.productName, { color: surface.textPrimary }]} numberOfLines={2}>
        {item.name}
      </Text>
      <Text style={[styles.unitLabel, { color: surface.textMuted }]}>{item.unit_label}</Text>

      <View style={styles.productBottomRow}>
        <View style={styles.priceStack}>
          <Text style={[styles.sellingPrice, { color: surface.textPrimary }]}>
            {formatPaise(item.selling_price_paise)}
          </Text>
          {item.mrp_paise > item.selling_price_paise ? (
            <Text style={[styles.mrpPrice, { color: surface.textMuted }]}>
              {formatPaise(item.mrp_paise)}
            </Text>
          ) : null}
        </View>

        {outOfStock ? (
          <View
            style={[
              styles.oosBadge,
              { backgroundColor: surface.surface2, borderColor: surface.border },
            ]}
          >
            <Text style={[styles.oosText, { color: surface.textMuted }]}>{t.outOfStock}</Text>
          </View>
        ) : inCart !== undefined ? (
          <PopInView key="stepper">
            <View style={styles.stepperBox}>
              <Pressable
                ref={cartFlight.refFor(item.product_id)}
                onPress={() => {
                  cartFlight.launch({
                    kind: 'remove',
                    productId: item.product_id,
                    glyph: pickProductArt(item.name),
                  });
                  onChangeQuantity(item.product_id, -1);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Decrease ${item.name}`}
                style={styles.stepperBtn}
                hitSlop={TOUCH_TARGETS.hitSlopDefault}
              >
                <Ionicons name="remove" size={15} color={BRAND_COLORS.pureWhite} />
              </Pressable>
              <Text style={styles.stepperQty}>{inCart.quantity}</Text>
              <Pressable
                onPress={() => onChangeQuantity(item.product_id, 1)}
                accessibilityRole="button"
                accessibilityLabel={`Increase ${item.name}`}
                style={styles.stepperBtn}
                hitSlop={TOUCH_TARGETS.hitSlopDefault}
              >
                <Ionicons name="add" size={15} color={BRAND_COLORS.pureWhite} />
              </Pressable>
            </View>
          </PopInView>
        ) : (
          <PopInView key="add">
            <BouncePress
              ref={cartFlight.refFor(item.product_id)}
              onPress={() => onAdd(item)}
              accessibilityRole="button"
              accessibilityLabel={`${t.addBtn} ${item.name}`}
              style={styles.addButton}
            >
              <Ionicons name="add" size={14} color={BRAND_COLORS.pureWhite} />
              <Text style={styles.addButtonText}>{t.addBtn}</Text>
            </BouncePress>
          </PopInView>
        )}
      </View>

      {savingsPaise > 0 ? (
        <Text style={styles.savingsText}>You save {formatPaise(savingsPaise)}</Text>
      ) : null}
    </View>
  );
};

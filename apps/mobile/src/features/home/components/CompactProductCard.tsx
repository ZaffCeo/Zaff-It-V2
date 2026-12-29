/**
 * The horizontal-scroll product card used by the home rows
 * (Taaza Mandi / Essentials / Steal Deals).
 *
 * Extracted from `CustomerHomeScreen` unchanged in behaviour. Two things about
 * this card are deliberate and were nearly lost in the move, so they are
 * recorded here:
 *
 *  **It is not announced as a button.** The whole card is tappable (it opens
 *  product detail), but it contains real buttons — the add control and the
 *  stepper. A button inside a button is invalid HTML, which logged a hydration
 *  error on every card, and screen readers saw two competing actions. Without
 *  `accessibilityRole` the outer `Pressable` stays a plain tappable container
 *  while the inner controls keep their own semantics.
 *
 *  **The add control is `onAdd`, not a raw quantity call.** `addToCart` already
 *  increments an existing line (`quantity + 1`), so the same handler serves both
 *  "first add" and "add another". Routing it through the screen's `onAdd` keeps
 *  the store-switch confirmation and the fly-to-cart animation working — a bare
 *  `updateItemQuantity(..., +1)` here would silently skip both.
 */
import React from 'react';
import { useAppStore } from '@/store/useAppStore';
import { translateTemplate } from '@/i18n/phrases';
import { getTranslation } from '@/i18n';
import { Animated, Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import {
  BRAND_COLORS,
  BRAND_FAMILY,
  SURFACE_CREAM,
  TOUCH_TARGETS,
  pickProductArt,
} from '@zaff-it/shared/tokens';
import { formatPaise } from '@/store/useAppStore';
import { WARM } from '@zaff-it/shared/warm';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import type { ProductCardCartLine } from '@/features/home/components/ProductCard';
import { styles } from '@/features/home/homeStyles';
import { catalogueArtFor } from '@/features/catalogue/catalogueArt';
import { DietMark } from '@/features/catalogue/components/DietMark';
import { unitPriceText } from '@/features/catalogue/unitPrice';
import { brandEyebrow, lowStockCount } from '@/features/home/productCardCopy';
import { PopInView, ProductStage, usePressSpring } from '@/shared/ui';

export interface CompactProductCardProps {
  item: CatalogueProduct;
  /** Resolved by the caller: the cart line for `item`, if any. */
  inCart: ProductCardCartLine | undefined;
  onAdd: (item: CatalogueProduct) => void;
  onChangeQuantity: (productId: string, delta: number, storeId?: string | null) => void;
  onOpenDetail: (item: CatalogueProduct) => void;
  surface?: typeof SURFACE_CREAM;
}

export const CompactProductCard: React.FC<CompactProductCardProps> = ({
  item,
  inCart,
  onAdd,
  onChangeQuantity,
  onOpenDetail,
  surface = SURFACE_CREAM,
}) => {
  const language = useAppStore((s) => s.language);
  /* The pill said a literal "ADD", so a Hindi or Marwari customer read English on
   * the one control this card exists to offer. Same dictionary key as the grid card. */
  const copy = getTranslation(language);
  const addLabel = copy.addBtn;
  const outOfStock = item.available_to_sell <= 0;
  const imageUrl =
    typeof item.image_url === 'string' && item.image_url.length > 0 ? item.image_url : null;
  /*
   * Three sources, in order of authority: the seller's own upload, then the
   * founder's catalogue photograph for that exact item, then the emoji. The
   * photo is only consulted when there is no upload, so a merchant who shoots
   * their own mango always wins — see `freshArt.ts` for why the local table is
   * narrow enough to trust.
   */
  const freshImage = imageUrl ? null : catalogueArtFor(item.name);
  const discountPct =
    item.mrp_paise > item.selling_price_paise
      ? Math.round(((item.mrp_paise - item.selling_price_paise) / item.mrp_paise) * 100)
      : 0;
  const brand = brandEyebrow(item.name, item.brand);
  const low = lowStockCount(item.available_to_sell);
  const unitPrice = unitPriceText(item.unit_label, item.selling_price_paise, formatPaise);
  const pressSpring = usePressSpring(0.97);

  return (
    <Animated.View style={pressSpring.animatedStyle}>
      <Pressable
        onPress={() => onOpenDetail(item)}
        onPressIn={pressSpring.onPressIn}
        onPressOut={pressSpring.onPressOut}
        accessibilityLabel={item.name}
        style={[
          styles.rowCard,
          { backgroundColor: surface.surface1, borderColor: surface.borderStrong },
        ]}
      >
        <ProductStage
          source={imageUrl ? { uri: imageUrl } : (freshImage ?? null)}
          /* White and flat: this is a white card, and a blurred backdrop on the card's
           * own white traced the photograph's white ground as a grey box around it. */
          surfaceColor={BRAND_COLORS.pureWhite}
          fallbackColor={surface.surface2}
          flat
          blurRadius={22}
          inset={6}
          /* 84px tall: an ellipse here reads as a smudge, not as light. */
          hasShadow={false}
          style={styles.rowCardVisual}
          accessibilityLabel={item.name}
          recyclingKey={item.product_id}
          overlay={
            <>
              {discountPct > 0 ? (
                <View style={styles.rowCardBadge}>
                  <Text style={styles.rowCardBadgeText}>{discountPct}% OFF</Text>
                </View>
              ) : null}
            </>
          }
        >
          <Text style={styles.rowCardArt} accessibilityLabel={item.name}>
            {pickProductArt(item.name)}
          </Text>
        </ProductStage>
        {/* Reserved, so every card in the rail starts its name on the same line —
         * see the note in `ProductCard`. */}
        <View style={styles.rowCardBrandSlot}>
          {brand ? (
            <Text style={[styles.rowCardBrand, { color: surface.textMuted }]} numberOfLines={1}>
              {brand}
            </Text>
          ) : null}
        </View>
        <Text style={[styles.rowCardName, { color: surface.textPrimary }]} numberOfLines={2}>
          {item.name}
        </Text>
        <View style={styles.rowCardMeta}>
          {item.dietary ? <DietMark dietary={item.dietary} size={10} /> : null}
          <Text style={[styles.rowCardUnit, { color: surface.textMuted }]} numberOfLines={1}>
            {item.unit_label}
            {unitPrice ? ` · ${unitPrice}` : ''}
          </Text>
          {low !== null ? (
            <Text style={[styles.rowCardLow, { color: WARM.offer }]} numberOfLines={1}>
              {copy.pdOnlyLeft.replace('{n}', String(low))}
            </Text>
          ) : null}
        </View>
        <View style={styles.rowCardPriceRow}>
          <View style={styles.rowCardPrices}>
            <Text style={[styles.rowCardPrice, { color: surface.textPrimary }]}>
              {formatPaise(item.selling_price_paise, { trimZeros: true })}
            </Text>
            {item.mrp_paise > item.selling_price_paise ? (
              <Text style={[styles.rowCardMrp, { color: surface.textMuted }]}>
                {formatPaise(item.mrp_paise, { trimZeros: true })}
              </Text>
            ) : null}
          </View>
          {outOfStock ? (
            <View style={[styles.rowCardAdd, { backgroundColor: surface.surface3 }]}>
              <Ionicons name="snow-outline" size={14} color={surface.textMuted} />
            </View>
          ) : inCart && inCart.quantity > 0 ? (
            <PopInView key="stepper">
              <View style={[styles.rowCardStepper, { backgroundColor: BRAND_COLORS.goldenYellow }]}>
                <Pressable
                  onPress={() => onChangeQuantity(item.product_id, -1, item.store_id)}
                  accessibilityRole="button"
                  accessibilityLabel={translateTemplate('Decrease {x0}', language, {
                    x0: item.name,
                  })}
                  style={styles.rowCardStepBtn}
                  hitSlop={TOUCH_TARGETS.hitSlopDefault}
                >
                  <Ionicons name="remove" size={13} color={BRAND_FAMILY.onBrand} />
                </Pressable>
                <Text style={styles.rowCardStepQty}>{inCart.quantity}</Text>
                <Pressable
                  onPress={() => onAdd(item)}
                  accessibilityRole="button"
                  accessibilityLabel={translateTemplate('Increase {x0}', language, {
                    x0: item.name,
                  })}
                  style={styles.rowCardStepBtn}
                  hitSlop={TOUCH_TARGETS.hitSlopDefault}
                >
                  <Ionicons name="add" size={13} color={BRAND_FAMILY.onBrand} />
                </Pressable>
              </View>
            </PopInView>
          ) : (
            <PopInView key="add">
              <Pressable
                onPress={() => onAdd(item)}
                accessibilityRole="button"
                accessibilityLabel={translateTemplate('Add {x0}', language, { x0: item.name })}
                style={[styles.rowCardAdd, { backgroundColor: BRAND_COLORS.goldenYellow }]}
                hitSlop={TOUCH_TARGETS.hitSlopDefault}
              >
                <Ionicons name="add" size={13} color={BRAND_FAMILY.onBrand} />
                <Text style={styles.rowCardAddLabel} allowFontScaling={false}>
                  {addLabel}
                </Text>
              </Pressable>
            </PopInView>
          )}
        </View>
      </Pressable>
    </Animated.View>
  );
};

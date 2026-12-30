/**
 * One product tile on the home grid — the **ultra-compact, image-first** card.
 *
 * ```text
 *    ┌──────────────┐
 *    │ 10% OFF   ♡  │
 *    │              │   ← the photograph, square, edge-to-edge
 *    │    (pack)    │
 *    │           ╭━╮│   ← the floating gold "+" (or the − qty + stepper)
 *    ├──────────────┤
 *    │ Tata Salt    │   2 lines, no more
 *    │ 1 kg         │
 *    │ ₹28  ₹32     │
 *    └──────────────┘
 * ```
 *
 * ## Why this replaced the old card
 *
 * The previous tile was a bordered cream box with a 96dp picture, a green
 * "ADD" button with a label, a wishlist heart, an ETA chip, a unit line and a
 * "You save ₹5" line. At two columns it read fine; at the three columns the
 * approved design calls for, all of that furniture is wider than the product.
 *
 * So the card is now a *photograph with a caption*: the image is square and
 * fills the card's width (≈70–75% of the tile's height), the name gets two
 * lines, and the only control is the floating gold button sitting on the
 * picture's bottom-right corner — where a thumb already is.
 *
 * What was removed and why it is not missed:
 *   - **the green ADD pill with a label** → the gold "+" is one tap in the same
 *     place; the word "ADD" was 40% of the button's width and told a returning
 *     customer nothing they did not already know.
 *   - **the ETA chip** → the same promise is made once, in the header, instead of
 *     on every one of thirty tiles.
 *   - **"You save ₹5"** → the struck-through MRP beside the price says it.
 *
 * ## The cart control
 *
 * Empty: a 30dp gold rounded-square with a dark plus. In the basket: the same
 * shape grown into `− qty +`, so the control never moves, changes colour or
 * jumps to another corner when the first item is added — it only widens.
 *
 * ## Server authority
 *
 * Nothing here computes money. `onAdd`/`onChangeQuantity` are the screen's
 * existing handlers, and the quantity drawn is the cart line's quantity — the
 * authoritative one. A rejected write therefore shows the old number, not an
 * optimistic lie.
 */
import React from 'react';
import { useAppStore } from '@/store/useAppStore';
import { translateTemplate } from '@/i18n/phrases';
import { Animated, Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { CARD_EDGE_TOKENS, CARD_RADIUS, GLASS_SURFACE, WARM } from '@zaff-it/shared/warm';
import {
  BRAND_COLORS,
  CARD,
  NUMERIC,
  RADII,
  RADIUS_ROLE,
  SPRING,
  STATUS_COLORS,
  SURFACE_CREAM,
  TOUCH_TARGETS,
  pickProductArt,
} from '@zaff-it/shared/tokens';
import { formatPaise } from '@/store/useAppStore';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import type { CartFlight } from '@/core/cart/useCartFlight';
import type { TranslationDictionary } from '@/i18n';
import { PopInView, BouncePress, LiftPress, ProductStage } from '@/shared/ui';
import { useAnimatedValue } from '@/core/navigation/useAnimatedValue';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';

const tapHaptic = (style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Light) => {
  if (Platform.OS === 'web') return;
  try {
    void Haptics.impactAsync(style);
  } catch {
    /* decorative; never let it break a tap */
  }
};
import { catalogueArtFor } from '@/features/catalogue/catalogueArt';
import { DietMark } from '@/features/catalogue/components/DietMark';
import { unitPriceText } from '@/features/catalogue/unitPrice';
import { lowStockCount } from '@/features/home/productCardCopy';
import { INK_ON_DARK, INK_ON_GOLD } from '@/core/navigation/docks/dockTheme';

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
  onChangeQuantity: (productId: string, delta: number, storeId?: string | null) => void;
  /** Tapping the tile itself opens the product sheet — it must not add. */
  onOpenDetail: (item: CatalogueProduct) => void;
  cartFlight: CartFlight;
  t: TranslationDictionary;
  surface?: typeof SURFACE_CREAM;
  /** Optional subtle comparison chip (e.g. Screen 2 "Compare 3 Shops"). */
  compareLabel?: string | null;
}

/**
 * Rupees as a shelf price: `₹45`, never `₹45.00`.
 *
 * The two zeros belong on an invoice; on a tile they cost a character of width that
 * the name needs, and they read as a total rather than a unit price.
 */
const money = (paise: number) => formatPaise(paise, { trimZeros: true });

/** Gold of the add control: the same material as the dock's disc and CTA. */
const ADD_GOLD = BRAND_COLORS.goldenYellow;
/** Ink on gold for the + Add pill. */
const ADD_INK = INK_ON_GOLD;

export const ProductCard: React.FC<ProductCardProps> = ({
  item,
  inCart,
  isWishlisted,
  onToggleWishlist,
  onAdd,
  onChangeQuantity,
  onOpenDetail,
  cartFlight,
  t,
  surface = SURFACE_CREAM,
  compareLabel,
}) => {
  const language = useAppStore((s) => s.language);
  const reducedMotion = usePrefersReducedMotion();
  /* The wishlist heart pops when it is tapped, so the state change is seen. */
  const heartScale = useAnimatedValue(1);
  const outOfStock = item.available_to_sell <= 0;
  const discountPct =
    item.mrp_paise > item.selling_price_paise
      ? Math.round(((item.mrp_paise - item.selling_price_paise) / item.mrp_paise) * 100)
      : 0;
  const imageUrl =
    typeof item.image_url === 'string' && item.image_url.length > 0 ? item.image_url : null;
  const localArt = imageUrl ? null : catalogueArtFor(item.name);
  const low = lowStockCount(item.available_to_sell);
  const unitPrice = unitPriceText(item.unit_label, item.selling_price_paise, formatPaise);

  return (
    /* No `accessibilityRole="button"` on the card itself (see CompactProductCard header). */
    <LiftPress
      onPress={() => onOpenDetail(item)}
      accessibilityLabel={translateTemplate('{x0}, {x1}', language, {
        x0: item.name,
        x1: money(item.selling_price_paise),
      })}
      tilt
      gloss
      depth
      depthEdge={CARD_RADIUS}
      style={styles.cardWrap}
      contentStyle={[
        styles.card,
        { backgroundColor: surface.surface1, borderColor: surface.borderStrong },
      ]}
      pressedContentStyle={styles.cardPressed}
    >
      <View style={styles.visualWrap}>
        <ProductStage
          source={imageUrl ? { uri: imageUrl } : (localArt ?? null)}
          surfaceColor={BRAND_COLORS.pureWhite}
          fallbackColor={surface.surface2}
          flat
          blurRadius={18}
          inset={10}
          style={[styles.visual, outOfStock && styles.visualSoldOut]}
          accessibilityLabel={item.name}
          recyclingKey={item.product_id}
          overlay={
            <>
              {item.dietary ? (
                <View style={styles.vegDotOverlay}>
                  <DietMark dietary={item.dietary} size={11} />
                </View>
              ) : null}

              <Pressable
                onPress={() => {
                  onToggleWishlist(item.product_id);
                  if (!reducedMotion) {
                    Animated.sequence([
                      Animated.spring(heartScale, {
                        toValue: 1.32,
                        ...SPRING.pop,
                        useNativeDriver: true,
                      }),
                      Animated.spring(heartScale, {
                        toValue: 1,
                        ...SPRING.pop,
                        useNativeDriver: true,
                      }),
                    ]).start();
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel={translateTemplate('Wishlist {x0}', language, { x0: item.name })}
                style={styles.heart}
                hitSlop={TOUCH_TARGETS.hitSlopDefault}
              >
                <Animated.View style={[styles.heartDisc, { transform: [{ scale: heartScale }] }]}>
                  <Ionicons
                    name={isWishlisted ? 'heart' : 'heart-outline'}
                    size={14}
                    color={isWishlisted ? STATUS_COLORS.error : surface.textSecondary}
                  />
                </Animated.View>
              </Pressable>
            </>
          }
        >
          <Text style={styles.artGlyph} accessibilityLabel={item.name}>
            {pickProductArt(item.name)}
          </Text>
        </ProductStage>
      </View>

      <Text style={[styles.name, { color: surface.textPrimary }]} numberOfLines={2}>
        {item.name}
      </Text>

      <View style={styles.pillRow}>
        {discountPct > 0 ? (
          <View style={styles.discountBadge}>
            <Text style={styles.discountText} allowFontScaling={false}>
              {discountPct}% OFF
            </Text>
          </View>
        ) : null}
        {item.unit_label ? (
          <View style={styles.unitChip}>
            <Text style={[styles.unit, { color: surface.textSecondary }]} numberOfLines={1}>
              {item.unit_label}
              {unitPrice ? ` · ${unitPrice}` : ''}
            </Text>
          </View>
        ) : null}
      </View>

      {item.store_name ? (
        <Text style={[styles.shopLine, { color: surface.textMuted }]} numberOfLines={1}>
          {item.store_name}
        </Text>
      ) : null}

      {compareLabel ? (
        <View style={styles.compareBadge}>
          <Ionicons name="swap-horizontal-outline" size={11} color={WARM.mintInk} />
          <Text style={styles.compareText} numberOfLines={1}>
            {compareLabel}
          </Text>
        </View>
      ) : null}

      {low !== null ? (
        <Text style={[styles.stockNote, { color: WARM.offer }]} numberOfLines={1}>
          {t.pdOnlyLeft.replace('{n}', String(low))}
        </Text>
      ) : null}

      <View style={styles.priceRow}>
        <View style={styles.priceLeft}>
          <Text
            style={[styles.price, { color: surface.textPrimary }]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.25}
          >
            {money(item.selling_price_paise)}
          </Text>
          {item.mrp_paise > item.selling_price_paise ? (
            <Text
              style={[styles.mrp, { color: surface.textMuted }]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.25}
            >
              {money(item.mrp_paise)}
            </Text>
          ) : null}
        </View>

        {outOfStock ? (
          <View style={[styles.oos, { backgroundColor: surface.surface2 }]}>
            <Text style={[styles.oosText, { color: surface.textMuted }]} allowFontScaling={false}>
              {t.outOfStock}
            </Text>
          </View>
        ) : inCart !== undefined ? (
          <PopInView key="stepper">
            <View style={styles.stepper}>
              <Pressable
                hitSlop={10}
                ref={cartFlight.refFor(item.product_id)}
                onPress={() => {
                  tapHaptic(
                    inCart.quantity === 1
                      ? Haptics.ImpactFeedbackStyle.Medium
                      : Haptics.ImpactFeedbackStyle.Light,
                  );
                  cartFlight.launch({
                    kind: 'remove',
                    productId: item.product_id,
                    glyph: pickProductArt(item.name),
                  });
                  onChangeQuantity(item.product_id, -1, item.store_id);
                }}
                accessibilityRole="button"
                accessibilityLabel={translateTemplate('Decrease {x0}', language, {
                  x0: item.name,
                })}
                style={styles.stepperBtn}
              >
                <Ionicons
                  name={inCart.quantity === 1 ? 'trash-outline' : 'remove'}
                  size={14}
                  color={ADD_GOLD}
                />
              </Pressable>
              <Text style={styles.stepperQty} allowFontScaling={false}>
                {inCart.quantity}
              </Text>
              <Pressable
                hitSlop={10}
                onPress={() => {
                  tapHaptic();
                  onChangeQuantity(item.product_id, 1, item.store_id);
                }}
                accessibilityRole="button"
                accessibilityLabel={translateTemplate('Increase {x0}', language, {
                  x0: item.name,
                })}
                style={styles.stepperBtn}
              >
                <Ionicons name="add" size={14} color={ADD_GOLD} />
              </Pressable>
            </View>
          </PopInView>
        ) : (
          <PopInView key="add">
            <BouncePress
              ref={cartFlight.refFor(item.product_id)}
              hitSlop={TOUCH_TARGETS.hitSlopDefault}
              onPress={() => {
                tapHaptic();
                onAdd(item);
              }}
              accessibilityRole="button"
              accessibilityLabel={translateTemplate('Add {x0}', language, { x0: item.name })}
              style={styles.add}
            >
              <Ionicons name="add" size={13} color={ADD_INK} />
              <Text style={styles.addLabel} allowFontScaling={false}>
                {t.addBtn}
              </Text>
            </BouncePress>
          </PopInView>
        )}
      </View>
    </LiftPress>
  );
};

const styles = StyleSheet.create({
  cardWrap: {
    flex: 1,
    margin: 6,
  },
  card: {
    flex: 1,
    padding: 10,
    borderRadius: CARD_RADIUS,
    borderWidth: 1,
    overflow: 'visible',
    /* Raised weight: the warm brand-tinted shadow lifts the white card off the
     * cream page, which the old 0.04 neutral shadow did not do. */
    ...CARD.raised.layers.ambient,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadowStrong } as unknown as ViewStyle)
      : null),
  },
  cardPressed: {
    opacity: 0.94,
  },
  visualWrap: {
    position: 'relative',
  },
  visual: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: RADIUS_ROLE.image,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  visualSoldOut: {
    opacity: 0.45,
  },
  artGlyph: {
    fontSize: 52,
  },
  vegDotOverlay: {
    position: 'absolute',
    top: 4,
    left: 4,
    padding: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
  },
  heart: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heartDisc: {
    width: 24,
    height: 24,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GLASS_SURFACE.light.fillStrong,
    borderWidth: 1,
    borderColor: GLASS_SURFACE.light.border,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: GLASS_SURFACE.light.blurSubtle,
          WebkitBackdropFilter: GLASS_SURFACE.light.blurSubtle,
          boxShadow: CARD_EDGE_TOKENS.webGlassShadow,
        } as unknown as ViewStyle)
      : null),
  },
  name: {
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '700',
    marginTop: 8,
    minHeight: 38,
  },
  compareBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    marginTop: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: WARM.mintBg,
  },
  compareText: {
    color: WARM.mintInk,
    fontSize: 11,
    fontWeight: '700',
  },
  pillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  discountBadge: {
    // A discount is an offer, not an action: terracotta, always. Matches the
    // list card's rowCardBadge; the grid card had kept a green pill.
    backgroundColor: WARM.offer,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  discountText: {
    // 4.73:1 on `WARM.offer`; `onBrand` ink measured 3.68:1 there (it is the ink
    // for the gold fill, and this badge is terracotta).
    color: BRAND_COLORS.pureWhite,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.1,
    fontVariant: NUMERIC.fontVariant,
  },
  unitChip: {
    backgroundColor: WARM.surface,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  unit: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
  },
  shopLine: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '500',
    marginTop: 6,
  },
  stockNote: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
    marginTop: 2,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 'auto',
    paddingTop: 8,
  },
  priceLeft: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    flexShrink: 1,
  },
  price: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
    fontVariant: NUMERIC.fontVariant,
  },
  mrp: {
    fontSize: 12,
    textDecorationLine: 'line-through',
    fontVariant: NUMERIC.fontVariant,
  },
  add: {
    /* Same geometry as `AddToCartPill`: 30dp tall, 9dp of side padding, 1dp gap.
     * Measured on the export, the grid's ADD was 60x30 next to the rails' 57x30
     * for the identical word — the third variant of one control, in 3dp. */
    flexDirection: 'row',
    gap: 1,
    paddingHorizontal: 9,
    height: 30,
    minWidth: 30,
    borderRadius: RADII.full,
    backgroundColor: ADD_GOLD,
    alignItems: 'center',
    justifyContent: 'center',
    /* Soft-UI: a lit top lip and a warm underside so the gold reads raised. */
    boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.55), 0 2px 4px rgba(150, 100, 20, 0.28)',
  },
  addLabel: {
    color: ADD_INK,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: WARM.cta,
    borderRadius: RADII.full,
    paddingHorizontal: 4,
    height: 30,
    /* Soft-UI well: the quantity sits in a pressed groove, not a flat pill. */
    boxShadow: 'inset 0 1px 2px rgba(0, 0, 0, 0.32), 0 2px 4px rgba(120, 80, 20, 0.26)',
  },
  stepperBtn: {
    width: 24,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperQty: {
    color: INK_ON_DARK,
    fontSize: 12,
    fontWeight: '800',
    fontVariant: NUMERIC.fontVariant,
    minWidth: 16,
    textAlign: 'center',
  },
  oos: {
    height: 28,
    paddingHorizontal: 8,
    borderRadius: RADII.full,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: WARM.sandBorder,
  },
  oosText: {
    fontSize: 11,
    fontWeight: '700',
  },
});

export default ProductCard;

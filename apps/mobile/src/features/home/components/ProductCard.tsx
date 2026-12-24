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
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { WARM } from '@zaff-it/shared/warm';
import {
  BRAND_COLORS,
  NUMERIC,
  RADIUS_ROLE,
  STATUS_COLORS,
  SURFACE_CREAM,
  TOUCH_TARGETS,
  pickProductArt,
} from '@zaff-it/shared/tokens';
import { formatPaise } from '@/store/useAppStore';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import type { CartFlight } from '@/core/cart/useCartFlight';
import type { TranslationDictionary } from '@/i18n';
import { PopInView, BouncePress, ProductStage } from '@/shared/ui';

/* ─────────────────────────────── haptics ─────────────────────────────── */

/**
 * A tap on the cart control should be felt, not just seen — the spec's
 * `Haptics.impactAsync(Light)`.
 *
 * Fire-and-forget, web is a no-op, and a rejection is swallowed: a decorative
 * buzz must never be the reason an add fails. Same shape as the dock's helper.
 */
const tapHaptic = (style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Light) => {
  if (Platform.OS === 'web') return;
  try {
    void Haptics.impactAsync(style);
  } catch {
    /* decorative; never let it break a tap */
  }
};
import { catalogueArtFor } from '@/features/catalogue/catalogueArt';
import { GOLD_SHADOW, INK_ON_GOLD, PEARL_RING } from '@/core/navigation/docks/dockTheme';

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
/** Ink on gold, and the ring that separates the control from a photograph. */
const ADD_INK = INK_ON_GOLD;
const ADD_RING = PEARL_RING;
/** The amber the gold control casts, so it floats rather than sits. */
const ADD_SHADOW = GOLD_SHADOW;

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
}) => {
  const language = useAppStore((s) => s.language);
  const outOfStock = item.available_to_sell <= 0;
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
   *   2. packed pack art  — for a branded SKU the pack *is* the product.
   *   3. produce art      — for `Zaff Fresh` fruit and veg, the bundled photo.
   *   4. emoji            — always renders, never blank.
   */
  const localArt = imageUrl ? null : catalogueArtFor(item.name);

  return (
    <Pressable
      onPress={() => onOpenDetail(item)}
      accessibilityRole="button"
      accessibilityLabel={translateTemplate('{x0}, {x1}', language, {
        x0: item.name,
        x1: money(item.selling_price_paise),
      })}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      {/*
        The photograph IS the card's top half, edge to edge: no inner padding
        around the tile, only the staging inset that keeps the product off the
        very edge of its own background.

        It lives in this relative wrapper because the two things that float on a
        tile — the unit chip and the add control — must be anchored to the
        *picture*, not to the card. Anchored to the card, the add button drifted
        into the product name as soon as a name wrapped to two lines.
      */}
      <View style={styles.visualWrap}>
        <ProductStage
          source={imageUrl ? { uri: imageUrl } : (localArt ?? null)}
          surfaceColor={surface.surface1}
          fallbackColor={surface.surface2}
          /* Flat: the catalogue's photographs arrive on their own white ground, and a
           * blurred backdrop behind them traced that ground as a frame around every
           * tile. See the `flat` note in ProductStage. */
          flat
          blurRadius={18}
          inset={10}
          style={styles.visual}
          accessibilityLabel={item.name}
          recyclingKey={item.product_id}
          overlay={
            <>
              {discountPct > 0 ? (
                <View style={styles.discountBadge}>
                  <Text style={styles.discountText} allowFontScaling={false}>
                    {discountPct}% OFF
                  </Text>
                </View>
              ) : null}

              <Pressable
                onPress={() => onToggleWishlist(item.product_id)}
                accessibilityRole="button"
                accessibilityLabel={translateTemplate('Wishlist {x0}', language, { x0: item.name })}
                style={styles.heart}
                hitSlop={TOUCH_TARGETS.hitSlopDefault}
              >
                <Ionicons
                  name={isWishlisted ? 'heart' : 'heart-outline'}
                  size={15}
                  color={isWishlisted ? STATUS_COLORS.error : surface.textMuted}
                />
              </Pressable>
            </>
          }
        >
          <Text style={styles.artGlyph} accessibilityLabel={item.name}>
            {pickProductArt(item.name)}
          </Text>
        </ProductStage>

        {/*
        The cart control floats on the picture's bottom-right corner — the spot a
        thumb reaches without moving. It is inside the image's own box (not
        straddling the caption below it) so it can never overlap the product name.
      */}
        <View style={styles.controlSlot} pointerEvents="box-none">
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
                  ref={cartFlight.refFor(item.product_id)}
                  onPress={() => {
                    /* At one, `-` is not a decrement — it is a removal, so it says so. */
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
                  hitSlop={TOUCH_TARGETS.hitSlopDefault}
                >
                  <Ionicons
                    name={inCart.quantity === 1 ? 'trash-outline' : 'remove'}
                    size={14}
                    color={ADD_INK}
                  />
                </Pressable>
                <Text style={styles.stepperQty} allowFontScaling={false}>
                  {inCart.quantity}
                </Text>
                <Pressable
                  onPress={() => {
                    tapHaptic();
                    onChangeQuantity(item.product_id, 1, item.store_id);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={translateTemplate('Increase {x0}', language, {
                    x0: item.name,
                  })}
                  style={styles.stepperBtn}
                  hitSlop={TOUCH_TARGETS.hitSlopDefault}
                >
                  <Ionicons name="add" size={14} color={ADD_INK} />
                </Pressable>
              </View>
            </PopInView>
          ) : (
            <PopInView key="add">
              <BouncePress
                ref={cartFlight.refFor(item.product_id)}
                onPress={() => {
                  tapHaptic();
                  onAdd(item);
                }}
                accessibilityRole="button"
                accessibilityLabel={translateTemplate('{x0} {x1}', language, {
                  x0: t.addBtn,
                  x1: item.name,
                })}
                style={styles.add}
              >
                <Ionicons name="add" size={15} color={ADD_INK} />
                <Text style={styles.addLabel} allowFontScaling={false}>
                  {t.addBtn}
                </Text>
              </BouncePress>
            </PopInView>
          )}
        </View>
      </View>

      {/*
        Three lines, not two. "Aashirvaad Shudh Chakki Atta" is a normal name for an
        atta pack and it was arriving as "Aashirvaad Shudh Chakki …" — a truncated
        product name is the one place a customer cannot guess the missing word.
      */}
      <Text style={[styles.name, { color: surface.textPrimary }]} numberOfLines={3}>
        {item.name}
      </Text>

      {/*
        The pack size used to be a chip on the photograph's bottom-left, where the
        only thing between it and the customer was the + Add pill sitting on the
        same corner — on a 106dp tile "200 g" came out as "200" with the button
        over the rest. It is a caption now: one muted line, never covered.
      */}
      <Text style={[styles.unit, { color: surface.textMuted }]} numberOfLines={1}>
        {item.unit_label}
      </Text>

      <View style={styles.priceRow}>
        <Text style={[styles.price, { color: surface.textPrimary }]} allowFontScaling={false}>
          {money(item.selling_price_paise)}
        </Text>
        {item.mrp_paise > item.selling_price_paise ? (
          <Text style={[styles.mrp, { color: surface.textMuted }]} allowFontScaling={false}>
            {money(item.mrp_paise)}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  /*
   * No border, no card fill, and only 4dp of gutter. At three columns the card is
   * ~106dp wide on a 360dp phone, and a 1dp border on each side plus 8dp of inner
   * padding would cost the photograph 18dp — a sixth of its width — for furniture
   * the eye does not need.
   */
  card: {
    flex: 1,
    margin: 6,
    overflow: 'visible',
  },
  cardPressed: {
    opacity: 0.72,
  },
  /** The picture's own box: everything floating on the tile anchors here. */
  visualWrap: {
    position: 'relative',
  },
  /** Square: the image is 100% of the tile's width. */
  visual: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: RADIUS_ROLE.card,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    /*
     * No keyline (round 128). The stage tint already separates the pack shot from the
     * page, and a hairline on top of it read as a second frame around every product —
     * the "chhota lag raha hai" the founder kept pointing at. The supply chain here
     * crops most photographs onto a warm ground, so the edge is the tint's job.
     */
  },
  artGlyph: {
    fontSize: 52,
  },
  discountBadge: {
    position: 'absolute',
    top: 4,
    left: 4,
    // Offers are terracotta, not brand: a green discount badge reads as
    // "available", and the brief keeps green for actions only.
    backgroundColor: WARM.offer,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  discountText: {
    color: BRAND_COLORS.pureWhite,
    /* 11 is the floor: an 8.5px badge is a dot at arm's length in a shop. */
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  heart: {
    /* Breathing space, per the teardown of the two big apps: a heart mashed into the
     * pack shot is what makes a wide tile feel cramped. 30 dp with the ring's inset. */
    position: 'absolute',
    top: 2,
    right: 2,
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** Anchored to the picture's bottom-right corner. */
  controlSlot: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    alignItems: 'flex-end',
  },
  /**
   * The pack size, on the picture's bottom-left corner.
   *
   * It is a chip rather than a caption line because the caption is what keeps the
   * photograph from filling the tile: at three columns the image is ~104dp and
   * every caption line costs it ~7% of the card. Moved onto the photo, the card
   * is picture + name + price, and the picture is ~70% of the tile — which is the
   * approved proportion.
   */
  unit: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '400',
    marginTop: 1,
  },
  add: {
    /*
     * A pill that says ADD, not a bare disc.
     *
     * The disc was a deliberate choice once (the word was 40% of the width and
     * a returning customer knows what a plus does). The brief asks for `+ ADD`
     * by name, and the label is doing real work on a shelf where the same tile
     * shape also means "open the product": the word is the only thing that says
     * "this tap spends money".
     */
    flexDirection: 'row',
    gap: 2,
    paddingHorizontal: 9,
    height: 32,
    minWidth: 32,
    borderRadius: 999,
    backgroundColor: ADD_GOLD,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: ADD_RING,
    shadowColor: ADD_SHADOW,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 3,
  },
  addLabel: {
    color: ADD_INK,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ADD_GOLD,
    borderRadius: RADIUS_ROLE.tile,
    borderWidth: 2,
    borderColor: ADD_RING,
    height: 30,
    shadowColor: ADD_SHADOW,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 3,
  },
  stepperBtn: {
    width: 24,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperQty: {
    color: ADD_INK,
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    minWidth: 12,
    textAlign: 'center',
  },
  oos: {
    height: 26,
    paddingHorizontal: 6,
    borderRadius: RADIUS_ROLE.tile,
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: ADD_RING,
  },
  oosText: {
    fontSize: 11,
    fontWeight: '700',
  },
  /*
   * No reserved box. The row stretches every card to the tallest one
   * (`gridRow: alignItems: 'stretch'`) and the price row is pushed to the bottom, so
   * prices line up across the row without a two-line hole under a one-line name —
   * which is what a `minHeight` reservation was buying, at the cost of 32pt of air on
   * most cards.
   */
  name: {
    /*
     * 13.5 / 19 at two columns. The name is read, not skimmed: on a 160 dp tile
     * "Aashirvaad Shudh Chakki Atta" fits two lines at this size and still leaves the
     * weight and the price their own rows. Three-up forced 12 dp, which is a caption.
     */
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '700',
    marginTop: 8,
  },
  /*
   * No wrap. The struck MRP belongs beside the price, and on a narrow rail card it
   * was dropping to its own line below — "₹45" over "₹50" reads as two prices, one of
   * which the customer cannot explain, rather than as a discount.
   */
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
    /* The bottom of the card, so every price in a row shares a baseline. */
    marginTop: 'auto',
    paddingTop: 2,
    flexWrap: 'nowrap',
  },
  price: {
    /* Big and bold, the way the category sells: the price is the card's
     * second-loudest thing after the picture, and the name is third. */
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
    /* Tabular figures: 1, 4 and 7 are different widths in a proportional face,
     * so a column of thirty prices shimmers. */
    fontVariant: NUMERIC.fontVariant,
  },
  mrp: {
    fontSize: 12,
    textDecorationLine: 'line-through',
    fontVariant: NUMERIC.fontVariant,
  },
});

export default ProductCard;

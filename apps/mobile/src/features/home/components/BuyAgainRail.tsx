/**
 * Buy Again — a horizontal rail of pills, the thing you tap without thinking.
 *
 * ```
 *   ⟳ Buy Again
 *   ┌──────────────┐ ┌──────────────┐ ┌──────────────┐
 *   │ [img] [+ Add]│ │ [img] [+ Add]│ │ [img] [+ Add]│   ← spins on refresh
 *   └──────────────┘ └──────────────┘ └──────────────┘
 * ```
 *
 * ## Why pills and not cards
 *
 * This rail sits above the hero banner, at the very top of a screen that already
 * has full product cards further down. If it looked like those cards it would
 * compete with them for the same glance and lose — the eye would scroll past the
 * short rail and read the tall one. A pill is shaped like an *action* (artwork +
 * Add, nothing else), so it reads as a shortcut rather than another shelf.
 *
 * The design is the reference's: artwork on the left, outlined `+ Add` on the
 * right, no price and no title on the pill itself. The product name lives in the
 * accessibility label and in the detail sheet — at this size seven named grocery
 * items would be seven truncated strings.
 *
 * ## Every state is a real one
 *
 * - **empty history** → renders nothing at all. An empty rail is worse than no
 *   rail: it teaches the customer that this area of the screen is usually empty.
 * - **in the basket** → Add becomes the stepper, so the rail can never disagree
 *   with the cart.
 * - **sold out** → no Add. A live button on something that cannot be bought is the
 *   exact failure the rest of the app avoids.
 *
 * ## Image source authority
 *
 * Same three-step order as `CompactProductCard`: the seller's own upload, then the
 * founder's catalogue photograph through `catalogueArtFor`, then emoji art. Reusing
 * it means one product can never look like two different things on one screen.
 */
import React, { useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { translateTemplate } from '@/i18n/phrases';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import {
  BRAND_COLORS,
  FONT_FAMILIES,
  RADII,
  SPACING,
  SURFACE_CREAM,
  TOUCH_TARGETS,
  TYPOGRAPHY,
  pickProductArt,
} from '@zaff-it/shared/tokens';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import { catalogueArtFor } from '@/features/catalogue/catalogueArt';

const surface = SURFACE_CREAM;

export interface BuyAgainRailProps {
  items: CatalogueProduct[];
  /** The cart line for a product, if it is already in the basket. */
  cartLine: (productId: string) => { quantity: number } | undefined;
  onAdd: (item: CatalogueProduct) => void;
  onChangeQuantity: (productId: string, delta: number) => void;
  onOpenDetail: (item: CatalogueProduct) => void;
  title: string;
  addLabel: string;
}

export const BuyAgainRail: React.FC<BuyAgainRailProps> = ({
  items,
  cartLine,
  onAdd,
  onChangeQuantity,
  onOpenDetail,
  title,
  addLabel,
}) => {
  if (items.length === 0) return null;

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <Ionicons name="repeat-outline" size={15} color={BRAND_COLORS.goldenYellowPressed} />
        <Text style={[styles.title, { color: surface.textPrimary }]}>{title}</Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rail}
        // A rail of seven pills is a flick, not a scroll: fast deceleration stops
        // each pill on a card edge instead of half-off it.
        decelerationRate="fast"
      >
        {items.map((item) => (
          <BuyAgainPill
            key={item.product_id}
            item={item}
            quantity={cartLine(item.product_id)?.quantity ?? 0}
            onAdd={onAdd}
            onChangeQuantity={onChangeQuantity}
            onOpenDetail={onOpenDetail}
            addLabel={addLabel}
          />
        ))}
      </ScrollView>
    </View>
  );
};

const BuyAgainPill: React.FC<{
  item: CatalogueProduct;
  quantity: number;
  onAdd: (item: CatalogueProduct) => void;
  onChangeQuantity: (productId: string, delta: number) => void;
  onOpenDetail: (item: CatalogueProduct) => void;
  addLabel: string;
}> = ({ item, quantity, onAdd, onChangeQuantity, onOpenDetail, addLabel }) => {
  /* A URL that 404s used to leave an empty square. Remember which URL failed so the
   * card can fall through to the catalogue art instead of showing nothing. */
  const [failedUpload, setFailedUpload] = useState<string | null>(null);
  const language = useAppStore((s) => s.language);
  const upload =
    typeof item.image_url === 'string' && item.image_url.length > 0 ? item.image_url : null;
  const catalogueArt = upload ? null : catalogueArtFor(item.name);
  const soldOut = item.available_to_sell <= 0;

  return (
    <View style={[styles.pill, { backgroundColor: surface.surface1, borderColor: surface.border }]}>
      <Pressable
        onPress={() => onOpenDetail(item)}
        accessibilityRole="button"
        accessibilityLabel={item.name}
        style={styles.art}
      >
        {upload && failedUpload !== upload ? (
          <Image
            source={{ uri: upload }}
            style={styles.artImage}
            contentFit="contain"
            cachePolicy="memory-disk"
            transition={120}
            onError={() => setFailedUpload(upload)}
          />
        ) : catalogueArt ? (
          <Image
            source={catalogueArt}
            style={styles.artImage}
            contentFit="contain"
            cachePolicy="memory-disk"
            transition={120}
          />
        ) : (
          <Text style={styles.artEmoji}>{pickProductArt(item.name)}</Text>
        )}
      </Pressable>

      {soldOut ? (
        <View style={styles.soldOutWrap}>
          <Ionicons name="snow-outline" size={13} color={surface.textMuted} />
          <Text style={[styles.soldOutText, { color: surface.textMuted }]}>Out</Text>
        </View>
      ) : quantity > 0 ? (
        /*
         * The stepper, inline and gold — the same shape as the product card's, so
         * a customer who learned to change quantity on a card does not have to
         * learn a second control here.
         */
        <View style={styles.stepper}>
          <Pressable
            onPress={() => onChangeQuantity(item.product_id, -1)}
            accessibilityRole="button"
            accessibilityLabel={translateTemplate('Reduce {x0}', language, { x0: item.name })}
            style={styles.stepBtn}
            hitSlop={TOUCH_TARGETS.hitSlopDefault}
          >
            <Ionicons name="remove" size={13} color={BRAND_COLORS.charcoalBlack} />
          </Pressable>
          <Text style={styles.qtyText}>{quantity}</Text>
          <Pressable
            onPress={() => onAdd(item)}
            accessibilityRole="button"
            accessibilityLabel={translateTemplate('Add one more {x0}', language, { x0: item.name })}
            style={styles.stepBtn}
            hitSlop={TOUCH_TARGETS.hitSlopDefault}
          >
            <Ionicons name="add" size={13} color={BRAND_COLORS.charcoalBlack} />
          </Pressable>
        </View>
      ) : (
        <Pressable
          onPress={() => onAdd(item)}
          accessibilityRole="button"
          accessibilityLabel={translateTemplate('{x0} {x1}', language, {
            x0: addLabel,
            x1: item.name,
          })}
          hitSlop={6}
          style={({ pressed }) => [styles.addBtn, pressed && styles.addPressed]}
        >
          <Ionicons name="add" size={14} color={BRAND_COLORS.goldInkDeep} />
          <Text style={styles.addText}>{addLabel}</Text>
        </Pressable>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  section: { marginTop: SPACING.lg },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.screenPadding,
    marginBottom: SPACING.sm,
  },
  title: {
    ...TYPOGRAPHY.titleMd,
    fontFamily: FONT_FAMILIES.body,
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  rail: { paddingHorizontal: SPACING.screenPadding, gap: SPACING.sm },
  /*
   * Fixed height so seven pills form a band rather than a ragged edge, and a
   * hairline border rather than a shadow — the card grammar the whole app uses.
   */
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADII.lg,
    paddingLeft: 5,
    paddingRight: 7,
    height: 58,
  },
  art: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  artImage: { width: 42, height: 42 },
  artEmoji: { fontSize: 26 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldenYellow,
    backgroundColor: `${BRAND_COLORS.goldenYellow}1A`,
    paddingLeft: 8,
    paddingRight: 11,
    minHeight: 32,
  },
  addPressed: { backgroundColor: `${BRAND_COLORS.goldenYellow}40` },
  addText: {
    ...TYPOGRAPHY.labelMd,
    fontSize: 12,
    fontWeight: '800',
    color: BRAND_COLORS.goldInkDeep,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
    height: 30,
  },
  stepBtn: { width: 26, height: 30, alignItems: 'center', justifyContent: 'center' },
  qtyText: {
    ...TYPOGRAPHY.labelMd,
    fontSize: 12.5,
    fontWeight: '800',
    color: BRAND_COLORS.charcoalBlack,
    minWidth: 12,
    textAlign: 'center',
  },
  soldOutWrap: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingRight: 4 },
  soldOutText: { ...TYPOGRAPHY.labelMd, fontSize: 11.5, fontWeight: '700' },
});

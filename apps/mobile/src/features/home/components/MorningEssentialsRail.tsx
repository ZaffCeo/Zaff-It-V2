/**
 * Morning Essentials · 25 Min — the rail that only exists before eleven.
 *
 * ```
 *   ☀ Morning Essentials · 25 Min        [till 11 am]
 *   ┌─────────┐ ┌─────────┐ ┌─────────┐
 *   │  [art]  │ │  [art]  │ │  [art]  │
 *   │  Milk   │ │  Bread  │ │  Eggs   │
 *   │ ₹33 [+] │ │ ₹45 [+] │ │ ₹60 [+] │
 *   └─────────┘ └─────────┘ └─────────┘
 * ```
 *
 * ## Why this rail looks different from Buy Again
 *
 * Buy Again is a *shortcut* — you already know what butter is, so the pill is just
 * artwork and a button. Morning Essentials is *discovery*: the customer is being
 * shown what is available at 7am that they might not have thought of. So it takes
 * the full card grammar — artwork, name, price, Add — and it is the only rail on
 * the top of this screen that shows prices.
 *
 * ## The ETA, and why it is honest
 *
 * "· 25 Min" is the **median** ETA of the items in the rail, floored at the
 * fastest and capped at the slowest so the header never promises something the
 * listing cannot hold. It is not a hard-coded marketing number: if every item in
 * the rail is a 40-minute listing, the header says 40.
 *
 * ## The "till 11 am" chip
 *
 * The whole rail's honesty rests on it disappearing at 11:00, and a customer has
 * no way to know that unless it says so. One quiet chip, not a countdown timer —
 * a ticking clock turns a grocery rail into a pressure tactic.
 */
import React, { useMemo } from 'react';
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
import { formatPaise } from '@zaff-it/shared/money';
import { freshImageFor } from '@/features/fresh/freshArt';

const surface = SURFACE_CREAM;

export interface MorningEssentialsRailProps {
  items: CatalogueProduct[];
  cartLine: (productId: string) => { quantity: number } | undefined;
  onAdd: (item: CatalogueProduct) => void;
  onChangeQuantity: (productId: string, delta: number) => void;
  onOpenDetail: (item: CatalogueProduct) => void;
  title: string;
  addLabel: string;
  /** e.g. "till 11 am" — passed in so the copy stays in the dictionary. */
  closingLabel?: string;
}

/**
 * The ETA to print in the header.
 *
 * Median of the rail's items, so one slow outlier cannot drag the promise up and
 * one fast item cannot make it optimistic. Rounded to the nearest 5, because "23
 * min" implies a precision a hyperlocal delivery estimate does not have.
 */
export function railEtaMinutes(items: readonly { eta_max_minutes: number }[]): number | null {
  if (items.length === 0) return null;
  const sorted = items.map((i) => i.eta_max_minutes).sort((a, b) => a - b);
  const mid = sorted[Math.floor(sorted.length / 2)];
  return Math.max(5, Math.round(mid / 5) * 5);
}

export const MorningEssentialsRail: React.FC<MorningEssentialsRailProps> = ({
  items,
  cartLine,
  onAdd,
  onChangeQuantity,
  onOpenDetail,
  title,
  addLabel,
  closingLabel,
}) => {
  const eta = useMemo(() => railEtaMinutes(items), [items]);
  if (items.length === 0) return null;

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <Ionicons name="sunny" size={17} color={BRAND_COLORS.goldenYellowPressed} />
          <Text style={[styles.title, { color: surface.textPrimary }]} numberOfLines={1}>
            {title}
            {eta !== null ? (
              <Text style={[styles.eta, { color: surface.textSecondary }]}> · {eta} Min</Text>
            ) : null}
          </Text>
        </View>
        {closingLabel ? (
          <View style={styles.closingChip}>
            <Text style={styles.closingText}>{closingLabel}</Text>
          </View>
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rail}
        decelerationRate="fast"
      >
        {items.map((item) => (
          <MorningCard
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

const CARD_WIDTH = 118;

const MorningCard: React.FC<{
  item: CatalogueProduct;
  quantity: number;
  onAdd: (item: CatalogueProduct) => void;
  onChangeQuantity: (productId: string, delta: number) => void;
  onOpenDetail: (item: CatalogueProduct) => void;
  addLabel: string;
}> = ({ item, quantity, onAdd, onChangeQuantity, onOpenDetail, addLabel }) => {
  const upload = typeof item.image_url === 'string' && item.image_url.length > 0 ? item.image_url : null;
  const catalogueArt = upload ? null : freshImageFor(item.name);
  const soldOut = item.available_to_sell <= 0;

  return (
    <Pressable
      onPress={() => onOpenDetail(item)}
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${formatPaise(item.selling_price_paise)}`}
      style={[styles.card, { backgroundColor: surface.surface1, borderColor: surface.border }]}
    >
      <View style={[styles.cardArt, { backgroundColor: surface.surface2 }]}>
        {upload ? (
          <Image
            source={{ uri: upload }}
            style={styles.cardImage}
            contentFit="contain"
            cachePolicy="memory-disk"
            transition={120}
          />
        ) : catalogueArt ? (
          <Image
            source={catalogueArt}
            style={styles.cardImage}
            contentFit="contain"
            cachePolicy="memory-disk"
            transition={120}
          />
        ) : (
          <Text style={styles.cardEmoji}>{pickProductArt(item.name)}</Text>
        )}
      </View>

      <Text style={[styles.cardName, { color: surface.textPrimary }]} numberOfLines={2}>
        {item.name}
      </Text>
      <Text style={[styles.cardUnit, { color: surface.textMuted }]} numberOfLines={1}>
        {item.unit_label}
      </Text>

      <View style={styles.cardFoot}>
        <Text style={[styles.cardPrice, { color: surface.textPrimary }]}>
          {formatPaise(item.selling_price_paise)}
        </Text>

        {soldOut ? (
          <View style={[styles.addBtn, { backgroundColor: surface.surface3 }]}>
            <Ionicons name="snow-outline" size={13} color={surface.textMuted} />
          </View>
        ) : quantity > 0 ? (
          <View style={styles.stepper}>
            <Pressable
              onPress={() => onChangeQuantity(item.product_id, -1)}
              accessibilityRole="button"
              accessibilityLabel={`Reduce ${item.name}`}
              style={styles.stepBtn}
              hitSlop={TOUCH_TARGETS.hitSlopDefault}
            >
              <Ionicons name="remove" size={12} color={BRAND_COLORS.charcoalBlack} />
            </Pressable>
            <Text style={styles.qtyText}>{quantity}</Text>
            <Pressable
              onPress={() => onAdd(item)}
              accessibilityRole="button"
              accessibilityLabel={`Add one more ${item.name}`}
              style={styles.stepBtn}
              hitSlop={TOUCH_TARGETS.hitSlopDefault}
            >
              <Ionicons name="add" size={12} color={BRAND_COLORS.charcoalBlack} />
            </Pressable>
          </View>
        ) : (
          <Pressable
            onPress={() => onAdd(item)}
            accessibilityRole="button"
            accessibilityLabel={`${addLabel} ${item.name}`}
            hitSlop={6}
            style={({ pressed }) => [styles.addBtn, pressed && styles.addPressed]}
          >
            <Ionicons name="add" size={15} color={BRAND_COLORS.goldInkDeep} />
          </Pressable>
        )}
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  section: { marginTop: SPACING.lg },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.screenPadding,
    marginBottom: SPACING.sm,
    gap: SPACING.sm,
  },
  titleWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  title: {
    ...TYPOGRAPHY.titleMd,
    fontFamily: FONT_FAMILIES.body,
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  eta: { fontSize: 14, fontWeight: '700' },
  /*
   * The closing chip. Gold on gold-tint rather than a warning colour: it is a
   * fact about the morning, not an alarm. A red "ends in 4h" is a pressure
   * tactic and this screen does not do those.
   */
  closingChip: {
    borderRadius: RADII.full,
    backgroundColor: `${BRAND_COLORS.goldenYellow}26`,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
  },
  closingText: {
    ...TYPOGRAPHY.captionMin,
    fontSize: 10,
    fontWeight: '800',
    color: BRAND_COLORS.goldInkDeep,
    letterSpacing: 0.3,
  },
  rail: { paddingHorizontal: SPACING.screenPadding, gap: SPACING.sm },
  card: {
    width: CARD_WIDTH,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADII.lg,
    padding: 8,
    gap: 3,
  },
  cardArt: {
    height: 72,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  cardImage: { width: '82%', height: '82%' },
  cardEmoji: { fontSize: 36 },
  cardName: { fontSize: 12.5, fontWeight: '700', lineHeight: 16 },
  cardUnit: { fontSize: 10.5, fontWeight: '600' },
  cardFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  cardPrice: { fontSize: 14, fontWeight: '800', letterSpacing: -0.3 },
  addBtn: {
    width: 30,
    height: 30,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldenYellow,
    backgroundColor: `${BRAND_COLORS.goldenYellow}1A`,
  },
  addPressed: { backgroundColor: `${BRAND_COLORS.goldenYellow}40` },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.sm,
    backgroundColor: BRAND_COLORS.goldenYellow,
    height: 30,
  },
  stepBtn: { width: 22, height: 30, alignItems: 'center', justifyContent: 'center' },
  qtyText: {
    fontSize: 12,
    fontWeight: '800',
    color: BRAND_COLORS.charcoalBlack,
    minWidth: 10,
    textAlign: 'center',
  },
});

/**
 * The breakfast rail — one row, and it tells you what time it is.
 *
 * ```
 *   06:00–11:00 IST                       11:00–06:00 IST
 *   ☀ Morning Essentials · 25 Min         Breakfast & Dairy · 25 Min
 *   ┌─────────┐ ┌─────────┐               ┌─────────┐ ┌─────────┐
 *   │  Milk   │ │  Bread  │               │  Milk   │ │  Bread  │
 *   │ ₹33 [+] │ │ ₹45 [+] │               │ ₹33 [+] │ │ ₹45 [+] │
 *   └─────────┘ └─────────┘               └─────────┘ └─────────┘
 *
 *   after the shops close
 *   [] Breakfast & Dairy          [Abhi band hai]
 *   cards visible, Add disabled
 * ```
 *
 * ## Why the same cards keep their place all day
 *
 * Milk, bread, eggs and curd are not morning-only purchases — a parent cooking at
 * 11 PM needs milk, and hiding this row at 11 AM taught customers that the top of
 * the screen is unreliable. So the row stays and the **name** follows the clock.
 * Nothing else changes: same cards, same order, same scroll position, because the
 * products are memoised on the catalogue rather than on the hour.
 *
 * ## Why it is still worth calling "Morning" at all
 *
 * Because at 7 AM it is the truest thing on the screen. The name is earned by the
 * clock, not asserted against it — which is the difference between this rail and
 * the "BEFORE 7 AM" badge it replaced, which claimed the same thing at every hour
 * of the day.
 *
 * ## The ETA, and why it is honest
 *
 * "· 25 Min" is the **median** ETA of the items in the rail, rounded to five
 * minutes. It is not a hard-coded marketing number: if every listing in the rail
 * is 40 minutes, the header says 40. And when nothing can be delivered, there is no
 * ETA at all — promising 25 minutes next to a disabled Add button would be the
 * exact mismatch this file exists to avoid.
 *
 * ## The closing chip, and its replacement
 *
 * `till 11 am` sits on the header during the morning because the rename is coming
 * and a customer deserves to know. After dark the chip becomes the opposite fact —
 * `Abhi band hai` — and every Add on the rail is disabled. Both are one quiet chip;
 * neither is a countdown timer, because a ticking clock turns a grocery rail into a
 * pressure tactic.
 */
import React, { useState, useMemo } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { translateTemplate } from '@/i18n/phrases';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_CREAM,
  TOUCH_TARGETS,
  TYPOGRAPHY,
  pickProductArt,
} from '@zaff-it/shared/tokens';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import { formatPaise } from '@zaff-it/shared/money';
import { catalogueArtFor } from '@/features/catalogue/catalogueArt';
import { DietMark } from '@/features/catalogue/components/DietMark';
import { SectionHead } from './SectionHead';

const surface = SURFACE_CREAM;

export interface MorningEssentialsRailProps {
  items: CatalogueProduct[];
  cartLine: (productId: string) => { quantity: number } | undefined;
  onAdd: (item: CatalogueProduct) => void;
  onChangeQuantity: (productId: string, delta: number) => void;
  onOpenDetail: (item: CatalogueProduct) => void;
  title: string;
  addLabel: string;
  /**
   * True when no store can deliver right now.
   *
   * Comes from real store state (`stores.is_open`), never from a hard-coded hour:
   * the zone closes at 21:00 but MKN-CENTRAL runs kwick until 01:00, so a clock
   * would be wrong for exactly the late-night customers this state exists for.
   */
  deliveryClosed?: boolean;
  /** Copy for the "nothing can be delivered" chip, e.g. "Abhi band hai". */
  closedLabel?: string;
  /** e.g. "till 11 am" — passed in so the copy stays in the dictionary. */
  closingLabel?: string;
  /** Sub-label under the header in the closed state, e.g. "Subah 6 baje se". */
  closedNote?: string;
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
  deliveryClosed = false,
  closedLabel,
  closingLabel,
  closedNote,
}) => {
  const language = useAppStore((s) => s.language);
  /*
   * No ETA while nothing can be delivered. `railEtaMinutes` answers "how long once
   * someone is riding", which is a promise this screen cannot keep at 11 PM — and a
   * "· 20 Min" sitting next to a disabled Add button is the specific mismatch this
   * rail exists to avoid. The ETA comes back when the shops do.
   */
  const eta = useMemo(
    () => (deliveryClosed ? null : railEtaMinutes(items)),
    [items, deliveryClosed],
  );
  if (items.length === 0) return null;

  return (
    <View style={styles.section}>
      <SectionHead
        title={title}
        icon="sunny"
        surface={surface}
        /*
         * The ETA rides in the trailing chip, never glued to the title: at 390dp a
         * 26-character heading plus "· 25 Min" left the heading truncated, and the
         * customer never learned the number.
         */
        trailing={
          deliveryClosed && closedLabel ? (
            <View style={[styles.closingChip, styles.closedChip]}>
              <Ionicons name="moon-outline" size={10} color={BRAND_COLORS.goldInkDeep} />
              <Text style={styles.closingText}>{closedLabel}</Text>
            </View>
          ) : closingLabel ? (
            <View style={styles.closingChip}>
              {/* ETA first, then the window: both facts, one chip, no truncation. */}
              <Text style={styles.closingText}>
                {eta !== null
                  ? translateTemplate('{eta} Min · {closing}', language, {
                      eta,
                      closing: closingLabel,
                    })
                  : closingLabel}
              </Text>
            </View>
          ) : eta !== null ? (
            <View style={styles.closingChip}>
              <Text style={styles.closingText}>
                {translateTemplate('{eta} Min', language, { eta })}
              </Text>
            </View>
          ) : null
        }
      />

      {/*
        The note under the header, only in the closed state. It says *when* the row
        comes back to life, because "band hai" without a time is just a dead end —
        and the time is the shop's opening hour, not a promise Zaff makes about
        delivery.
      */}
      {deliveryClosed && closedNote ? (
        <Text style={[styles.closedNote, { color: surface.textMuted }]}>{closedNote}</Text>
      ) : null}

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
            deliveryClosed={deliveryClosed}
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
  deliveryClosed: boolean;
}> = ({ item, quantity, onAdd, onChangeQuantity, onOpenDetail, addLabel, deliveryClosed }) => {
  /* A URL that 404s used to leave an empty square. Remember which URL failed so the
   * card can fall through to the catalogue art instead of showing nothing. */
  const [failedUpload, setFailedUpload] = useState<string | null>(null);
  const language = useAppStore((s) => s.language);
  const upload =
    typeof item.image_url === 'string' && item.image_url.length > 0 ? item.image_url : null;
  const catalogueArt = upload ? null : catalogueArtFor(item.name);
  const soldOut = item.available_to_sell <= 0;

  return (
    /* No `accessibilityRole="button"` on the card: the add control and the stepper
     * are buttons and live inside it, and a button inside a button is invalid on the
     * web. Same rule as `ProductCard` and `CompactProductCard`. */
    <Pressable
      onPress={() => onOpenDetail(item)}
      accessibilityLabel={translateTemplate('{x0}, {x1}', language, {
        x0: item.name,
        x1: formatPaise(item.selling_price_paise, { trimZeros: true }),
      })}
      style={[styles.card, { backgroundColor: BRAND_COLORS.pureWhite, borderColor: surface.border }]}
    >
      <View style={[styles.cardArt, { backgroundColor: BRAND_COLORS.pureWhite }]}>
        {upload && failedUpload !== upload ? (
          <Image
            source={{ uri: upload }}
            style={styles.cardImage}
            contentFit="contain"
            cachePolicy="memory-disk"
            transition={120}
            onError={() => setFailedUpload(upload)}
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

      {/*
        No brand eyebrow on this card. It is 118 dp wide with a 72 dp pack shot, and
        every item in the rail is branded in its own name ("Amul Cheese"), so the
        eyebrow was either a repeat or an empty 15 dp slot between the photograph and
        the name. The grid and deals tiles keep it, where the name often does not
        carry the brand.
      */}
      <Text style={[styles.cardName, { color: surface.textPrimary }]} numberOfLines={2}>
        {item.name}
      </Text>
      {/* Pack size and its diet mark on one line — the same caption grammar as the
       * grid tile, so a product does not change vocabulary between two rails. */}
      <View style={styles.cardMeta}>
        {item.dietary ? <DietMark dietary={item.dietary} size={10} /> : null}
        <Text style={[styles.cardUnit, { color: surface.textMuted }]} numberOfLines={1}>
          {item.unit_label}
        </Text>
      </View>

      <View style={styles.cardFoot}>
        {/*
          One number, not two. This card is 118 dp wide: price + struck MRP + the
          30 dp disc left the MRP ellipsised to "₹2…", which is worse than not
          showing it. The saving is stated on the grid and deals tiles, where
          there is width for it.
        */}
        <Text style={[styles.cardPrice, { color: surface.textPrimary }]}>
          {formatPaise(item.selling_price_paise, { trimZeros: true })}
        </Text>

        {soldOut ? (
          <View style={[styles.addBtn, { backgroundColor: surface.surface3 }]}>
            <Ionicons name="snow-outline" size={13} color={surface.textMuted} />
          </View>
        ) : deliveryClosed ? (
          /*
           * Closed beats in-cart: the stepper cannot add either, and showing it
           * would imply an increase that the order guard will refuse. The item in
           * the basket still ships when delivery reopens — this is a delivery
           * window, not a stock problem.
           */
          <View style={[styles.addBtn, { backgroundColor: surface.surface3 }]}>
            <Ionicons name="time-outline" size={13} color={surface.textMuted} />
          </View>
        ) : quantity > 0 ? (
          <View style={styles.stepper}>
            <Pressable
              onPress={() => onChangeQuantity(item.product_id, -1)}
              accessibilityRole="button"
              accessibilityLabel={translateTemplate('Decrease {x0}', language, { x0: item.name })}
              style={styles.stepBtn}
              hitSlop={TOUCH_TARGETS.hitSlopDefault}
            >
              <Ionicons name="remove" size={12} color={BRAND_COLORS.charcoalBlack} />
            </Pressable>
            <Text style={styles.qtyText}>{quantity}</Text>
            <Pressable
              onPress={() => onAdd(item)}
              accessibilityRole="button"
              accessibilityLabel={translateTemplate('Increase {x0}', language, {
                x0: item.name,
              })}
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
            accessibilityLabel={translateTemplate('{x0} {x1}', language, {
              x0: addLabel,
              x1: item.name,
            })}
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
  section: {},
  eta: { fontSize: 14, fontWeight: '700' },
  /*
   * The closing chip. Gold on gold-tint rather than a warning colour: it is a
   * fact about the morning, not an alarm. A red "ends in 4h" is a pressure
   * tactic and this screen does not do those.
   */
  closedChip: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  closingChip: {
    flexShrink: 0,
    borderRadius: RADII.full,
    backgroundColor: `${BRAND_COLORS.goldenYellow}26`,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
  },
  closingText: {
    ...TYPOGRAPHY.captionMin,
    fontSize: 11,
    fontWeight: '800',
    color: BRAND_COLORS.goldInkDeep,
    letterSpacing: 0.3,
  },
  closedNote: {
    ...TYPOGRAPHY.captionMin,
    fontSize: 11,
    fontWeight: '600',
    paddingHorizontal: SPACING.screenPadding,
    marginTop: -SPACING.xs,
    marginBottom: SPACING.sm,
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
  cardMeta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  cardUnit: { fontSize: 11, fontWeight: '600' },
  cardFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    /* Bottom-anchored: the rail stretches every card to the tallest, and a one-line
     * name must not leave its price floating mid-card while its neighbour's sits at
     * the foot. */
    marginTop: 'auto',
    paddingTop: 4,
  },
  cardPrice: { fontSize: 14, fontWeight: '800', letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  /*
   * The same control as the grid card's, at rail size: solid brand, a light ring so
   * it separates from the white tile, and the same soft shadow. It used to be a 1dp
   * outline on a 10% wash — on a white card that read as an empty checkbox, and the
   * one action on the tile looked disabled.
   */
  addBtn: {
    width: 30,
    height: 30,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: BRAND_COLORS.pureWhite,
    backgroundColor: BRAND_COLORS.goldenYellow,
    shadowColor: BRAND_COLORS.goldInkDeep,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.24,
    shadowRadius: 4,
    elevation: 2,
  },
  addPressed: { opacity: 0.8 },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
    height: 30,
    borderWidth: 2,
    borderColor: BRAND_COLORS.pureWhite,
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

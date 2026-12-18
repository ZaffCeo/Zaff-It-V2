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
import { catalogueArtFor } from '@/features/catalogue/catalogueArt';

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
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <Ionicons name="sunny" size={17} color={BRAND_COLORS.goldenYellowPressed} />
          {/*
            Title only. The ETA used to be glued onto the end of this line
            ("Morning Essentials · 25 Min"), which with the "till 11 am" chip on
            the right left roughly 150dp for a 26-character heading — on a 390dp
            phone the rail read "Morning Essentials · 3…" and the customer never
            learned the number. The ETA now rides in the chip, where it has its
            own width and cannot fight the title.
          */}
          <Text style={[styles.title, { color: surface.textPrimary }]} numberOfLines={1}>
            {title}
          </Text>
        </View>
        {/*
          One chip, two facts, never both: "till 11 am" while the rename is coming,
          "Abhi band hai" while nothing can be delivered. A customer should never
          have to guess which of the two states they are looking at.
        */}
        {deliveryClosed && closedLabel ? (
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
        ) : null}
      </View>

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
    <Pressable
      onPress={() => onOpenDetail(item)}
      accessibilityRole="button"
      accessibilityLabel={translateTemplate('{x0}, {x1}', language, {
        x0: item.name,
        x1: formatPaise(item.selling_price_paise),
      })}
      style={[styles.card, { backgroundColor: surface.surface1, borderColor: surface.border }]}
    >
      <View style={[styles.cardArt, { backgroundColor: surface.surface2 }]}>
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
              accessibilityLabel={translateTemplate('Reduce {x0}', language, { x0: item.name })}
              style={styles.stepBtn}
              hitSlop={TOUCH_TARGETS.hitSlopDefault}
            >
              <Ionicons name="remove" size={12} color={BRAND_COLORS.charcoalBlack} />
            </Pressable>
            <Text style={styles.qtyText}>{quantity}</Text>
            <Pressable
              onPress={() => onAdd(item)}
              accessibilityRole="button"
              accessibilityLabel={translateTemplate('Add one more {x0}', language, {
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
  section: { marginTop: SPACING.lg },
  /*
   * Wrap, don't squeeze.
   *
   * The title and the chip shared one line, and on a 390dp phone the title lost
   * the fight every time — "Morning Essentials · 30 Min" became "Morning
   * Essenti…" the moment the chip got its ETA back. Neither element can honestly
   * shorten (one is the section's name, the other is when the offer ends), so the
   * row wraps instead: the chip drops to its own line when there is no room, in
   * whichever language needs it.
   */
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    paddingHorizontal: SPACING.screenPadding,
    marginBottom: SPACING.sm,
    gap: SPACING.sm,
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
    maxWidth: '100%',
  },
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
  cardUnit: { fontSize: 11, fontWeight: '600' },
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

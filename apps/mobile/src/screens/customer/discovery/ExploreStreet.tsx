/**
 * The Explore street: a signboard, and a filmstrip of what is under it.
 *
 * ## The idea
 *
 * Makrana's main market is one street of shopfronts. Each has a painted board
 * over the shutter and its stock spilling out front. That is the model here —
 * not a category rail with a product grid beside it, which is the layout every
 * quick-commerce app ships and the one we were copying.
 *
 * So: one column. Every category is a band. The band's board sits on the left
 * edge like a shop sign, and its goods run off to the right edge of the screen,
 * the way stock spills onto the pavement. Scrolling Explore is walking the
 * street; the Aisle Index above it is the map at the entrance.
 *
 * ## Why horizontal strips and not a grid
 *
 * A two-column grid inside a band would just be the old grid with extra
 * headings. A filmstrip shows *breadth* — you see seven things in one band
 * instead of two and a half, and a band with a single item does not leave a
 * hole. The full catalogue for any band is one tap away (its "see all").
 */
import React from 'react';
import { useAppStore } from '@/store/useAppStore';
import { translateTemplate } from '@/i18n/phrases';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image as ExpoImage } from 'expo-image';
import { Text } from '@/components/LocalizedText';
import {
  BRAND_COLORS,
  pickProductArt,
  RADII,
  SPACING,
  SURFACE_CREAM,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { formatPaise } from '@zaff-it/shared/money';
import type { CartFlight } from '@/core/cart/useCartFlight';
import type { Aisle, AisleRow } from '@/screens/customer/discovery/exploreAisles';

/** The whole street: every band, in the order the planner decided. */
export interface ExploreStreetProps {
  aisles: readonly Aisle[];
  /** "See all" per band — opens that category's full list. */
  onOpenAisle: (aisle: Aisle) => void;
  onOpenProduct: (row: AisleRow) => void;
  onQuickAdd: (row: AisleRow) => void;
  /** The product whose add button is showing its "added" tick. */
  addedId: string | null;
  /** Registers the add button so the cart-flight token can launch from it. */
  addRefFor: CartFlight['refFor'];
}

/* ────────────────────────────────────────────────────────────────────────────
   The signboard
   ──────────────────────────────────────────────────────────────────────────── */

export interface AisleBoardProps {
  title: string;
  count: number;
  soldOut: boolean;
  onPress: () => void;
  seeAllLabel: string;
  itemsLabel: string;
}

/**
 * A band's shop sign: vertical name (like a board bolted to a wall), item count,
 * and the way into the full list.
 *
 * The count reads "N items" and counts *buyable* items — the planner guarantees
 * it. A closed shop says so instead of showing a zero.
 */
export const AisleBoard: React.FC<AisleBoardProps> = ({
  title,
  count,
  soldOut,
  onPress,
  seeAllLabel,
  itemsLabel,
}) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={translateTemplate('{x0}, {x1}', useAppStore.getState().language, {
      x0: title,
      x1: seeAllLabel,
    })}
    style={({ pressed }) => [styles.board, { opacity: pressed ? 0.75 : 1 }]}
  >
    <View style={styles.boardRule} />
    <View style={styles.boardBody}>
      {/*
        Three lines, not two: merchant categories are named by the merchant
        ("Snacks & Namkeen", "Home & Cleaning") and clipping them to "Snacks & …"
        makes the sign unreadable — which is the one thing a sign may not be.
      */}
      <Text numberOfLines={3} style={styles.boardTitle}>
        {title}
      </Text>
      {soldOut ? (
        <View style={styles.boardClosed}>
          <Text style={styles.boardClosedText}>SOLD OUT</Text>
        </View>
      ) : (
        <Text numberOfLines={1} style={styles.boardCount}>
          {count} {itemsLabel}
        </Text>
      )}
      <View style={styles.boardSeeAll}>
        <Text style={styles.boardSeeAllText}>{seeAllLabel}</Text>
        <Ionicons name="arrow-forward" size={11} color={BRAND_COLORS.charcoalBlack} />
      </View>
    </View>
  </Pressable>
);

/* ────────────────────────────────────────────────────────────────────────────
   One product on the pavement
   ──────────────────────────────────────────────────────────────────────────── */

export interface StreetCardProps {
  row: AisleRow;
  added: boolean;
  onOpen: () => void;
  onAdd: () => void;
  addRef: ReturnType<CartFlight['refFor']>;
}

/**
 * A single item in a band.
 *
 * Fixed width so the strip scrolls predictably and a band's rhythm does not
 * change with the length of a product name. The add control is a real button,
 * not a "+" painted inside the image: it is 44dp tall and it is the only thing
 * in the card that touches the cart.
 */
export const StreetCard: React.FC<StreetCardProps> = ({ row, added, onOpen, onAdd, addRef }) => {
  const language = useAppStore((s) => s.language);
  const out = row.available_to_sell <= 0;
  const off =
    row.mrp_paise > row.selling_price_paise
      ? Math.round(((row.mrp_paise - row.selling_price_paise) / row.mrp_paise) * 100)
      : 0;

  return (
    <View style={styles.card}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={row.name}>
        <View style={styles.cardArtWrap}>
          {/*
            The fallback is a *glyph*, not a picture.

            `pickProductArt` returns an emoji. Handing it to an image component as
            `{ uri: '🥛' }` renders nothing at all — which is exactly what the
            round-38 screenshot pass caught: every product tile in a mocked
            storefront was a blank rectangle. A merchant with no photo still needs
            a tile that reads as the product, so the emoji is drawn as text.
          */}
          {/*
              `priority` and `transition` are read from this repo's installed
              expo-image typings (`node scripts/api-lookup.mjs expo-image
              "priority?:"`), not from memory: `priority` is
              'low' | 'normal' | 'high' | null, and `transition` accepts a number
              of milliseconds. A filmstrip is a horizontal scroller, so the cards
              just off-screen are the ones about to be seen — `normal` warms them
              without competing with the visible row.
            */}
          {row.image_url ? (
            <ExpoImage
              source={{ uri: row.image_url }}
              style={[styles.cardArt, out ? { opacity: 0.4 } : null]}
              contentFit="contain"
              transition={120}
              priority="normal"
              recyclingKey={row.product_id}
            />
          ) : (
            <Text style={[styles.cardArtGlyph, out ? { opacity: 0.4 } : null]}>
              {pickProductArt(row.name)}
            </Text>
          )}
          {off > 0 && !out ? (
            <View style={styles.offPill}>
              <Text style={styles.offText}>{off}%</Text>
            </View>
          ) : null}
          {out ? (
            <View style={styles.outPill}>
              <Text style={styles.outText}>SOLD OUT</Text>
            </View>
          ) : null}
        </View>
      </Pressable>

      <Text numberOfLines={2} style={styles.cardName}>
        {row.name}
      </Text>
      <Text numberOfLines={1} style={styles.cardUnit}>
        {row.unit_label}
      </Text>
      <View style={styles.cardBottom}>
        <View style={styles.priceStack}>
          <Text style={styles.cardPrice}>{formatPaise(row.selling_price_paise)}</Text>
          {off > 0 ? <Text style={styles.cardMrp}>{formatPaise(row.mrp_paise)}</Text> : null}
        </View>
        <Pressable
          hitSlop={5}
          ref={addRef}
          onPress={onAdd}
          disabled={out}
          accessibilityRole="button"
          accessibilityLabel={translateTemplate('Add {x0} to basket', language, { x0: row.name })}
          style={[
            styles.addBtn,
            {
              backgroundColor: out
                ? SURFACE_CREAM.border
                : added
                  ? BRAND_COLORS.electricGreen
                  : BRAND_COLORS.goldenYellow,
            },
          ]}
        >
          <Ionicons
            name={added ? 'checkmark' : 'add'}
            size={17}
            color={BRAND_COLORS.charcoalBlack}
          />
        </Pressable>
      </View>
    </View>
  );
};

/* ────────────────────────────────────────────────────────────────────────────
   A whole band
   ──────────────────────────────────────────────────────────────────────────── */

export interface AisleBandProps extends Omit<ExploreStreetProps, 'aisles'> {
  aisle: Aisle;
  seeAllLabel: string;
  itemsLabel: string;
}

export const AisleBand: React.FC<AisleBandProps> = ({
  aisle,
  seeAllLabel,
  itemsLabel,
  onOpenAisle,
  onOpenProduct,
  onQuickAdd,
  addedId,
  addRefFor,
}) => (
  <View style={styles.band}>
    <AisleBoard
      title={aisle.title}
      count={aisle.inStock}
      soldOut={aisle.soldOut}
      onPress={() => onOpenAisle(aisle)}
      seeAllLabel={seeAllLabel}
      itemsLabel={itemsLabel}
    />
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.strip}
    >
      {aisle.items.map((row) => (
        <StreetCard
          key={`${row.product_id}-${row.store_id}`}
          row={row}
          added={addedId === row.product_id}
          onOpen={() => onOpenProduct(row)}
          onAdd={() => onQuickAdd(row)}
          addRef={addRefFor(row.product_id)}
        />
      ))}
    </ScrollView>
  </View>
);

const styles = StyleSheet.create({
  band: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingVertical: SPACING.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: SURFACE_CREAM.border,
  },
  board: {
    width: 112,
    flexDirection: 'row',
    paddingLeft: SPACING.screenPadding,
  },
  boardRule: {
    width: 3,
    borderRadius: 4,
    backgroundColor: BRAND_COLORS.goldenYellow,
    marginRight: SPACING.sm,
  },
  boardBody: { flex: 1, gap: 4 },
  boardTitle: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    lineHeight: 17,
    fontWeight: '900',
    color: SURFACE_CREAM.textPrimary,
  },
  boardCount: {
    fontSize: 11,
    fontWeight: '700',
    color: SURFACE_CREAM.textMuted,
  },
  boardClosed: {
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
    backgroundColor: 'rgba(18,20,22,0.08)',
  },
  boardClosedText: { fontSize: 11, fontWeight: '900', color: SURFACE_CREAM.textMuted },
  boardSeeAll: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 3,
    marginTop: 2,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  boardSeeAllText: { fontSize: 11, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },

  strip: { paddingRight: SPACING.screenPadding, gap: SPACING.sm },
  card: { width: 132, gap: 3 },
  cardArtWrap: {
    height: 104,
    borderRadius: RADII.lg,
    backgroundColor: SURFACE_CREAM.surface1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: SURFACE_CREAM.border,
    overflow: 'hidden',
  },
  cardArt: { width: '100%', height: '100%' },
  cardArtGlyph: { fontSize: 44, lineHeight: 56, textAlign: 'center', marginTop: 22 },
  offPill: {
    position: 'absolute',
    top: 6,
    left: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  offText: { fontSize: 11, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },
  outPill: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
    backgroundColor: 'rgba(18,20,22,0.72)',
  },
  outText: { fontSize: 11, fontWeight: '900', color: BRAND_COLORS.pureWhite },
  cardName: {
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 15,
    color: SURFACE_CREAM.textPrimary,
  },
  cardUnit: { fontSize: 11, fontWeight: '600', color: SURFACE_CREAM.textMuted },
  cardBottom: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: 1,
  },
  priceStack: { flex: 1, gap: 0 },
  cardPrice: { fontSize: 13, fontWeight: '900', color: SURFACE_CREAM.textPrimary },
  cardMrp: {
    fontSize: 11,
    fontWeight: '600',
    color: SURFACE_CREAM.textMuted,
    textDecorationLine: 'line-through',
  },
  addBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

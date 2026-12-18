/**
 * Rupees as a shelf price: `₹169`, never `₹169.00`. The two zeros are invoice
 * furniture, and on a tile they cost a character of width the name needs.
 */
const money = (paise: number) => formatINR(paise, { trimZeros: true });

/**
 * The product *shapes* the home feed takes between one break and the next.
 *
 * ## Why a feed needs more than one card style
 *
 * A four-hundred-row store rendered as one 2-up grid is a spreadsheet with
 * photographs. The customer scrolls fifteen identical screens and stops reading
 * — not because the stock is wrong but because nothing in the page says "this is
 * a shop, being merchandised". Every serious grocery app solves this the same
 * way: it varies the *shape* of the row while keeping the card recognisable.
 *
 * Four shapes live here, and `feedPlan.ts` decides where they go:
 *
 *   deals       — 2×2 offer tiles. Only ever real cuts (the plan will not place
 *                 this block unless the stock behind it is genuinely discounted).
 *   compact     — one-line rows for the person reordering what they already
 *                 know. Name, size, price, add. No photography to scroll past.
 *   collection  — a shopping-mission card: four tiles under one heading, so
 *                 "breakfast" is a thing you can see rather than a filter you
 *                 have to invent.
 *   featured    — one product, given the whole width. The breath between blocks.
 *
 * ## The rule they share
 *
 * **A style may not lie about its content.** `deals` never appears over
 * full-price stock; `collection` only claims a shared category when every tile
 * really shares one; `compact` does not hide the size, because "₹85" for an
 * unstated quantity is the oldest trick in the aisle. Anything a block cannot
 * honestly say, it does not render.
 */
import React from 'react';
import { useAppStore } from '@/store/useAppStore';
import { translateTemplate } from '@/i18n/phrases';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_CREAM,
  TOUCH_TARGETS,
  pickProductArt,
} from '@zaff-it/shared/tokens';
import { formatINR } from '@zaff-it/shared/money';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import type { TranslationDictionary } from '@/i18n';
import { catalogueArtFor } from '@/features/catalogue/catalogueArt';
import { ProductStage } from '@/shared/ui';

/** Everything the style blocks need that the screen owns. */
export interface FeedStyleProps {
  items: CatalogueProduct[];
  /** Resolved cart line for a product id — the same lookup the grid row uses. */
  cartLine: (productId: string) => { quantity: number } | undefined;
  onAdd: (item: CatalogueProduct) => void;
  onChangeQuantity: (productId: string, delta: number) => void;
  onOpenDetail: (item: CatalogueProduct) => void;
  t: TranslationDictionary;
  surface?: typeof SURFACE_CREAM;
  /** Set by the plan when a collection's items all share one category. */
  sharedCategory?: string;
}

/* ────────────────────────────────────────────────────────────────────────────
   Shared primitives
   ──────────────────────────────────────────────────────────────────────────── */

const discountPctOf = (item: CatalogueProduct): number =>
  item.mrp_paise > item.selling_price_paise
    ? Math.round(((item.mrp_paise - item.selling_price_paise) / item.mrp_paise) * 100)
    : 0;

/** The picture for a card: the seller's upload first, then the bundled art. */
const artFor = (item: CatalogueProduct) => {
  const uploaded =
    typeof item.image_url === 'string' && item.image_url.length > 0 ? item.image_url : null;
  if (uploaded) return { uri: uploaded };
  return catalogueArtFor(item.name) ?? null;
};

const SectionHead: React.FC<{
  title: string;
  subtitle?: string;
  icon: keyof typeof Ionicons.glyphMap;
  surface: typeof SURFACE_CREAM;
  tone?: 'warm' | 'cool';
}> = ({ title, subtitle, icon, surface, tone = 'warm' }) => (
  <View style={headStyles.wrap}>
    <View
      style={[
        headStyles.icon,
        {
          backgroundColor: tone === 'cool' ? surface.greenChipBg : surface.amberChipBg,
        },
      ]}
    >
      <Ionicons
        name={icon}
        size={16}
        color={tone === 'cool' ? surface.greenChipText : surface.amberChipText}
      />
    </View>
    <View style={headStyles.text}>
      <Text
        accessibilityRole="header"
        style={[headStyles.title, { color: surface.textPrimary }]}
        numberOfLines={1}
      >
        {title}
      </Text>
      {subtitle ? (
        <Text style={[headStyles.subtitle, { color: surface.textMuted }]} numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  </View>
);

/**
 * Price and add, in the one arrangement every block uses.
 *
 * Duplicated add logic is how a "compact" row ends up incrementing a cart line
 * the grid row would have opened a store-switch sheet for. One control, one
 * behaviour: `onAdd` for the first tap *and* every increment, because
 * `addToCart` already understands both.
 */
const PriceAndAdd: React.FC<{
  item: CatalogueProduct;
  quantity: number;
  onAdd: (item: CatalogueProduct) => void;
  onChangeQuantity: (productId: string, delta: number) => void;
  surface: typeof SURFACE_CREAM;
  compact?: boolean;
}> = ({ item, quantity, onAdd, onChangeQuantity, surface, compact = false }) => {
  const language = useAppStore((s) => s.language);
  const outOfStock = item.available_to_sell <= 0;
  return (
    <View style={compact ? styles.priceRowCompact : styles.priceRow}>
      <View style={styles.priceText}>
        {/*
          `numberOfLines={1}` on both: a price that wraps mid-number ("₹265." /
          "00") is worse than a shortened name, and the deals tile is a third of
          the row — narrow enough that the wrap was reachable at 360dp.
        */}
        <Text
          numberOfLines={1}
          allowFontScaling={false}
          style={[compact ? styles.priceCompact : styles.price, { color: surface.textPrimary }]}
        >
          {money(item.selling_price_paise)}
        </Text>
        {item.mrp_paise > item.selling_price_paise ? (
          <Text
            numberOfLines={1}
            allowFontScaling={false}
            style={[styles.mrp, { color: surface.textMuted }]}
          >
            {money(item.mrp_paise)}
          </Text>
        ) : null}
      </View>
      {outOfStock ? (
        /* A snowflake, not the word "Out": a glyph needs no translation and the
           card already dims itself when a product is unavailable. */
        <View style={[styles.addBtn, { backgroundColor: surface.surface3 }]}>
          <Ionicons name="snow-outline" size={15} color={surface.textMuted} />
        </View>
      ) : quantity > 0 ? (
        <View style={[styles.stepper, { backgroundColor: BRAND_COLORS.goldenYellow }]}>
          <Pressable
            onPress={() => onChangeQuantity(item.product_id, -1)}
            accessibilityRole="button"
            accessibilityLabel={translateTemplate('Reduce {x0}', language, { x0: item.name })}
            style={styles.stepBtn}
            hitSlop={TOUCH_TARGETS.hitSlopDefault}
          >
            <Ionicons name="remove" size={14} color={BRAND_COLORS.charcoalBlack} />
          </Pressable>
          <Text style={styles.stepQty}>{quantity}</Text>
          <Pressable
            onPress={() => onAdd(item)}
            accessibilityRole="button"
            accessibilityLabel={translateTemplate('Add {x0}', language, { x0: item.name })}
            style={styles.stepBtn}
            hitSlop={TOUCH_TARGETS.hitSlopDefault}
          >
            <Ionicons name="add" size={14} color={BRAND_COLORS.charcoalBlack} />
          </Pressable>
        </View>
      ) : (
        <Pressable
          onPress={() => onAdd(item)}
          accessibilityRole="button"
          accessibilityLabel={translateTemplate('Add {x0}', language, { x0: item.name })}
          style={styles.addBtn}
          hitSlop={TOUCH_TARGETS.hitSlopDefault}
        >
          <Ionicons name="add" size={18} color={BRAND_COLORS.charcoalBlack} />
        </Pressable>
      )}
    </View>
  );
};

const Thumb: React.FC<{
  item: CatalogueProduct;
  size?: number;
  /** Fluid variant: fills its parent instead of taking a fixed square. */
  fluid?: boolean;
  surface: typeof SURFACE_CREAM;
}> = ({ item, size = 56, fluid = false, surface }) => (
  <ProductStage
    source={artFor(item)}
    surfaceColor={surface.surface1}
    fallbackColor={surface.surface2}
    blurRadius={18}
    inset={4}
    hasShadow={false}
    recyclingKey={item.product_id}
    style={fluid ? styles.thumbFluid : { width: size, height: size, borderRadius: RADII.md }}
    /*
     * Deliberately unlabelled: the tile around it already announces the product
     * name, and a second identical label inside it makes the tile read twice to
     * a screen reader (and gives tests two elements to choose between).
     */
  >
    <Text style={[styles.thumbArt, size < 50 && styles.thumbArtSmall]}>
      {pickProductArt(item.name)}
    </Text>
  </ProductStage>
);

/* ────────────────────────────────────────────────────────────────────────────
   Style 1 — deals (2×2 offer tiles)
   ──────────────────────────────────────────────────────────────────────────── */

export const DealsBlock: React.FC<FeedStyleProps> = ({
  items,
  cartLine,
  onAdd,
  onChangeQuantity,
  onOpenDetail,
  surface = SURFACE_CREAM,
}) => {
  if (items.length === 0) return null;
  return (
    <View style={styles.block}>
      <SectionHead
        title="Today's deals"
        subtitle="Special prices on today's stock"
        icon="pricetags-outline"
        surface={surface}
      />
      <View style={styles.dealsRow}>
        {items.map((item) => {
          const pct = discountPctOf(item);
          const line = cartLine(item.product_id);
          return (
            <Pressable
              key={item.product_id}
              onPress={() => onOpenDetail(item)}
              accessibilityRole="button"
              accessibilityLabel={item.name}
              style={styles.dealTile}
            >
              <View style={styles.dealPhoto}>
                <Thumb item={item} fluid surface={surface} />
                {pct > 0 ? (
                  <View style={styles.dealBadge}>
                    <Text style={styles.dealBadgeText}>{`${pct}% OFF`}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.dealName, { color: surface.textPrimary }]} numberOfLines={2}>
                {item.name}
              </Text>
              <Text style={[styles.dealUnit, { color: surface.textMuted }]} numberOfLines={1}>
                {item.unit_label}
              </Text>
              <PriceAndAdd
                item={item}
                quantity={line?.quantity ?? 0}
                onAdd={onAdd}
                onChangeQuantity={onChangeQuantity}
                surface={surface}
                compact
              />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

/* ────────────────────────────────────────────────────────────────────────────
   Style 2 — compact restock list
   ──────────────────────────────────────────────────────────────────────────── */

export const CompactBlock: React.FC<FeedStyleProps> = ({
  items,
  cartLine,
  onAdd,
  onChangeQuantity,
  onOpenDetail,
  surface = SURFACE_CREAM,
}) => {
  if (items.length === 0) return null;
  return (
    <View style={styles.block}>
      <SectionHead
        title="Quick restock"
        subtitle="Everyday items, one tap each"
        icon="refresh-outline"
        surface={surface}
        tone="cool"
      />
      <View
        style={[
          styles.listCard,
          { backgroundColor: surface.surface1, borderColor: surface.border },
        ]}
      >
        {items.map((item, index) => {
          const line = cartLine(item.product_id);
          return (
            <Pressable
              key={item.product_id}
              onPress={() => onOpenDetail(item)}
              accessibilityRole="button"
              accessibilityLabel={item.name}
              style={[
                styles.listRow,
                index > 0 && {
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderTopColor: surface.border,
                },
              ]}
            >
              <Thumb item={item} size={44} surface={surface} />
              <View style={styles.listText}>
                {/* Two lines: "Medium Sabudana (Tapioca Pearls)" is one word
                    away from unreadable on one, and a restock list is exactly
                    where the customer is checking the name they typed. */}
                <Text style={[styles.listName, { color: surface.textPrimary }]} numberOfLines={2}>
                  {item.name}
                </Text>
                <Text style={[styles.listUnit, { color: surface.textMuted }]} numberOfLines={1}>
                  {item.unit_label}
                </Text>
              </View>
              <PriceAndAdd
                item={item}
                quantity={line?.quantity ?? 0}
                onAdd={onAdd}
                onChangeQuantity={onChangeQuantity}
                surface={surface}
                compact
              />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

/* ────────────────────────────────────────────────────────────────────────────
   Style 3 — collection card
   ──────────────────────────────────────────────────────────────────────────── */

export const CollectionBlock: React.FC<FeedStyleProps> = ({
  items,
  onOpenDetail,
  surface = SURFACE_CREAM,
  sharedCategory,
}) => {
  if (items.length === 0) return null;
  /*
   * The heading is the items' own category when they agree, and a neutral
   * "Handpicked for you" when they do not. A collection card that invents a
   * theme ("Monsoon picks") over four unrelated products is the kind of copy
   * that makes a customer distrust every other label in the app.
   */
  const heading =
    sharedCategory && sharedCategory.length > 0 ? sharedCategory : 'Handpicked for you';
  const subtitle = sharedCategory ? 'Handpicked for you' : 'Four picks from this shelf';

  return (
    <View style={styles.block}>
      <Pressable
        onPress={() => onOpenDetail(items[0])}
        accessibilityRole="button"
        accessibilityLabel={heading}
        style={[
          styles.collectionCard,
          { backgroundColor: surface.surface2, borderColor: surface.border },
        ]}
      >
        <View style={styles.collectionHead}>
          <Text
            accessibilityRole="header"
            style={[styles.collectionTitle, { color: surface.textPrimary }]}
            numberOfLines={1}
          >
            {heading}
          </Text>
          <Text style={[styles.collectionSub, { color: surface.textMuted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
        <View style={styles.collectionGrid}>
          {items.slice(0, 4).map((item) => (
            <View key={item.product_id} style={styles.collectionTile}>
              <Thumb item={item} size={64} surface={surface} />
              <Text
                style={[styles.collectionTileText, { color: surface.textSecondary }]}
                numberOfLines={2}
              >
                {item.name}
              </Text>
            </View>
          ))}
        </View>
        <View style={styles.collectionCta}>
          <Text style={styles.collectionCtaText}>{'See all'}</Text>
          <Ionicons name="arrow-forward" size={14} color={BRAND_COLORS.charcoalBlack} />
        </View>
      </Pressable>
    </View>
  );
};

/* ────────────────────────────────────────────────────────────────────────────
   Style 4 — featured pick
   ──────────────────────────────────────────────────────────────────────────── */

export const FeaturedBlock: React.FC<FeedStyleProps> = ({
  items,
  cartLine,
  onAdd,
  onChangeQuantity,
  onOpenDetail,
  surface = SURFACE_CREAM,
}) => {
  const item = items[0];
  if (!item) return null;
  const line = cartLine(item.product_id);

  return (
    <View style={styles.block}>
      <Pressable
        onPress={() => onOpenDetail(item)}
        accessibilityRole="button"
        accessibilityLabel={item.name}
        style={[
          styles.featuredCard,
          { backgroundColor: surface.surface1, borderColor: surface.border },
        ]}
      >
        <View style={styles.featuredRow}>
          <Thumb item={item} size={96} surface={surface} />
          <View style={styles.featuredText}>
            <Text style={[styles.featuredKicker, { color: surface.textMuted }]} numberOfLines={1}>
              {"Today's pick"}
            </Text>
            <Text style={[styles.featuredName, { color: surface.textPrimary }]} numberOfLines={2}>
              {item.name}
            </Text>
            <Text style={[styles.featuredUnit, { color: surface.textMuted }]} numberOfLines={1}>
              {`${item.unit_label} · ${item.store_name}`}
            </Text>
            <PriceAndAdd
              item={item}
              quantity={line?.quantity ?? 0}
              onAdd={onAdd}
              onChangeQuantity={onChangeQuantity}
              surface={surface}
            />
          </View>
        </View>
      </Pressable>
    </View>
  );
};

/* ────────────────────────────────────────────────────────────────────────────
   Styles
   ──────────────────────────────────────────────────────────────────────────── */

const headStyles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.screenPadding,
    marginBottom: SPACING.sm,
  },
  icon: {
    width: 30,
    height: 30,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1 },
  title: { fontSize: 16, fontWeight: '800', letterSpacing: -0.2 },
  subtitle: { fontSize: 11.5, marginTop: 1 },
});

const styles = StyleSheet.create({
  block: { paddingTop: SPACING.sectionGap },

  /* deals */
  /*
   * One row of two, on the page — not two rows of three inside a card (round 128).
   *
   * The old block was a bordered white card holding 33%-wide tiles: a 56 dp thumb, a
   * badge wedged beside it, and a price row whose add button was wider than what was
   * left for the number. At two per row with the photograph carrying the badge, the
   * deals look like the rest of the shop instead of like a widget inside it.
   */
  dealsRow: {
    marginHorizontal: SPACING.screenPadding,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  /**
   * One deals tile — a third of the row, matching the grid's columns.
   *
   * It was 50% when the feed was two-up. At three columns a 50% tile leaves the
   * third offer stranded on a second row with an empty half beside it, which
   * reads as a section that failed to load rather than as a deals block.
   */
  dealTile: {
    width: '48%',
    paddingVertical: SPACING.xs,
  },
  dealPhoto: { position: 'relative' },
  thumbFluid: { width: '100%', aspectRatio: 1, borderRadius: RADII.md },
  dealBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.xs,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  dealBadgeText: { fontSize: 10.5, fontWeight: '800', color: BRAND_COLORS.charcoalBlack },
  dealName: { fontSize: 13.5, lineHeight: 19, fontWeight: '700', marginTop: 8, minHeight: 38 },
  dealUnit: { fontSize: 11.5 },

  /* compact list */
  listCard: {
    marginHorizontal: SPACING.screenPadding,
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    minHeight: TOUCH_TARGETS.recommendedSize + 8,
  },
  listText: { flex: 1 },
  listName: { fontSize: 13, fontWeight: '700' },
  listUnit: { fontSize: 11, marginTop: 1 },

  /* collection */
  collectionCard: {
    marginHorizontal: SPACING.screenPadding,
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.md,
  },
  collectionHead: { marginBottom: SPACING.sm },
  collectionTitle: { fontSize: 16, fontWeight: '800', letterSpacing: -0.2 },
  collectionSub: { fontSize: 11.5, marginTop: 1 },
  collectionGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  collectionTile: { width: '50%', alignItems: 'center', paddingVertical: SPACING.xs },
  collectionTileText: { fontSize: 10.5, marginTop: 4, textAlign: 'center', paddingHorizontal: 4 },
  collectionCta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    marginTop: SPACING.xs,
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
  },
  collectionCtaText: { fontSize: 11.5, fontWeight: '800', color: BRAND_COLORS.charcoalBlack },

  /* featured */
  featuredCard: {
    marginHorizontal: SPACING.screenPadding,
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.md,
  },
  featuredRow: { flexDirection: 'row', gap: SPACING.md },
  featuredText: { flex: 1, justifyContent: 'center' },
  featuredKicker: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  featuredName: { fontSize: 15, fontWeight: '800', marginTop: 2 },
  featuredUnit: { fontSize: 11, marginTop: 2 },

  /* price + add */
  priceRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginTop: SPACING.sm,
    gap: SPACING.sm,
  },
  priceRowCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: SPACING.xs,
    gap: 2,
    // The button is fixed at 34dp; the price gets everything else and is never
    // allowed to wrap, so the row cannot grow a second line inside a deals tile.
    flexWrap: 'nowrap',
  },
  priceText: { flexShrink: 1, minWidth: 0 },
  price: { fontSize: 17, fontWeight: '800' },
  // 12.5, not 13.5: a deals tile is a third of the row and "₹265.00" plus a
  // 34dp button is 100dp of its ~108dp of content width. At 13.5 the longest
  // price in the real catalogue ellipsised its last digit.
  priceCompact: { fontSize: 12.5, fontWeight: '800' },
  mrp: { fontSize: 10.5, textDecorationLine: 'line-through' },
  addBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.sm,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.sm,
    height: 34,
    paddingHorizontal: 2,
  },
  stepBtn: { width: 28, height: 30, alignItems: 'center', justifyContent: 'center' },
  stepQty: { minWidth: 16, textAlign: 'center', fontSize: 13, fontWeight: '800' },

  /* thumb */
  thumbArt: { fontSize: 26 },
  thumbArtSmall: { fontSize: 20 },
});

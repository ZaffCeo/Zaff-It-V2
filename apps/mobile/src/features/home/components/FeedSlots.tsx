/**
 * The non-product breaks in the home feed.
 *
 * ## Why this file exists separately from `HomeHeader`
 *
 * All commercial and editorial surfaces used to live *inside the header* — the
 * banner carousel, the sponsored stores, the category tiles, the ad banners.
 * That works, and it means everything fires before the first product and then
 * never again: on a 200-item store the customer scrolls two hundred identical
 * cards with nothing to break them.
 *
 * These components are the *content* of a break. `feedPlan.ts` decides the
 * *schedule* (where a break goes, and how often). Splitting them means the
 * schedule can be tested without rendering, and a break can be redesigned
 * without touching the plan.
 *
 * ## The rule every one of these obeys
 *
 * **A break must earn its interruption.** The feed is a catalogue; these are the
 * four things allowed to stand between a customer and the next product:
 *
 *   banner      — a real offer with a real code (never a decorative image)
 *   sponsored   — a paid placement, always labelled, never disguised as organic
 *   editorial   — categories and brand story, ours, not paid
 *   askZaffy    — one offer of help, halfway down, never twice
 *
 * If a slot cannot meet that bar it renders `null` and the feed simply closes up.
 * An empty banner shell is worse than no break: it teaches the customer that
 * space in this app is filler.
 */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_CREAM,
} from '@zaff-it/shared/tokens';

/* ────────────────────────────────────────────────────────────────────────────
   Editorial: category strip
   ──────────────────────────────────────────────────────────────────────────── */

/** One chip in the mid-feed category strip — already translated by the caller. */
export interface CategoryChip {
  id: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}

export interface CategoryBreakProps {
  title: string;
  categories: readonly CategoryChip[];
  onOpen: (key: string) => void;
  onSeeAll: () => void;
}

/**
 * A horizontal category strip that can appear anywhere in the feed.
 *
 * The home screen opens with a 2×3 grid of categories, which is the right thing
 * at the top (it is the fastest way to leave the page). Further down it is the
 * wrong thing — a full grid mid-feed is a wall. So the mid-feed variant is a
 * *strip*: same information, one thumb-swipe wide, so it reads as a shortcut and
 * not a destination.
 */
export const CategoryBreak: React.FC<CategoryBreakProps> = ({
  title,
  categories,
  onOpen,
  onSeeAll,
}) => {
    if (categories.length === 0) return null;

  return (
    <View style={styles.break}>
      <View style={styles.breakHead}>
        <Text
          accessibilityRole="header"
          style={[styles.breakTitle, { color: SURFACE_CREAM.textPrimary }]}
        >
          {title}
        </Text>
        <Pressable
          onPress={onSeeAll}
          accessibilityRole="button"
          accessibilityLabel={`See all ${title}`}
          hitSlop={10}
          style={styles.seeAll}
        >
          <Text style={styles.seeAllText}>See all</Text>
          <Ionicons name="arrow-forward" size={13} color={BRAND_COLORS.goldInkDeep} />
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.strip}
      >
        {categories.map((c) => (
          <Pressable
            key={c.id}
            onPress={() => onOpen(c.id)}
            accessibilityRole="button"
            accessibilityLabel={`Open ${c.label}`}
            style={({ pressed }) => [
              styles.catChip,
              {
                backgroundColor: SURFACE_CREAM.surface2,
                borderColor: SURFACE_CREAM.border,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <View style={styles.catChipIcon}>
              <Ionicons name={c.icon} size={18} color={BRAND_COLORS.goldenYellow} />
            </View>
            <Text
              numberOfLines={2}
              style={[styles.catChipText, { color: SURFACE_CREAM.textPrimary }]}
            >
              {c.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
};

/* ────────────────────────────────────────────────────────────────────────────
   Ad banner — a paid campaign, sold by banner slot
   ──────────────────────────────────────────────────────────────────────────── */

export interface AdBannerBreakProps {
  /** The campaign line the merchant bought. */
  headline: string;
  storeName: string;
  /** Which bought slot this is — shown because the receipt matters. */
  slot: number;
  onPress: () => void;
}

/**
 * A bought banner placement.
 *
 * Different from `SponsoredBreak` on purpose: a sponsored break promotes a
 * *store* the customer can browse, a banner promotes one *message* — a discount,
 * a launch, a seasonal offer. Keeping them visually distinct means a customer
 * learns the vocabulary instead of reading every gold card as "an ad".
 *
 * The slot number is printed. It is a small thing, but it makes the placement
 * honest: this is slot 2 of 4 today, not a curated recommendation.
 */
export const AdBannerBreak: React.FC<AdBannerBreakProps> = ({
  headline,
  storeName,
  slot,
  onPress,
}) => {
    return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Sponsored banner: ${headline}`}
      style={({ pressed }) => [
        styles.adBanner,
        {
          backgroundColor: BRAND_COLORS.goldSoft,
          borderColor: BRAND_COLORS.goldBorder,
          opacity: pressed ? 0.75 : 1,
        },
      ]}
    >
      <View style={[styles.adBannerIcon, { backgroundColor: BRAND_COLORS.goldenYellow }]}>
        <Ionicons name="megaphone" size={17} color={BRAND_COLORS.charcoalBlack} />
      </View>
      <View style={styles.adBannerBody}>
        <Text
          numberOfLines={2}
          style={[styles.adBannerHeadline, { color: SURFACE_CREAM.textPrimary }]}
        >
          {headline}
        </Text>
        <Text
          numberOfLines={1}
          style={[styles.adBannerMeta, { color: SURFACE_CREAM.textMuted }]}
        >
          {storeName} · Slot {slot}
        </Text>
      </View>
      <View style={styles.sponsoredTag}>
        <Text style={styles.sponsoredTagText}>SPONSORED</Text>
      </View>
    </Pressable>
  );
};

/* ────────────────────────────────────────────────────────────────────────────
   Sponsored store
   ──────────────────────────────────────────────────────────────────────────── */

export interface SponsoredBreakProps {
  storeName: string;
  /** One line the merchant wrote — mandatory, because a paid slot with no
   *  reason to click is just a logo. */
  pitch: string;
  onPress: () => void;
}

/**
 * A paid store placement.
 *
 * Two non-negotiables:
 *
 * 1. **The word "Sponsored" is visible**, not a tooltip, not a 6px caption. An
 *    unlabelled paid block that looks like an editorial pick is the single
 *    fastest way to lose a customer's trust in everything else on the screen.
 * 2. **It shows a reason.** "Sponsored" plus a logo is an advert; "Sponsored ·
 *    Fresh produce at mandi rates, delivered in 20 min" is a useful suggestion
 *    that happens to be paid. The merchant writes the line; we do not invent it.
 */
export const SponsoredBreak: React.FC<SponsoredBreakProps> = ({
  storeName,
  pitch,
  onPress,
}) => {
    return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Sponsored: ${storeName}. ${pitch}`}
      style={({ pressed }) => [
        styles.sponsored,
        {
          backgroundColor: BRAND_COLORS.goldSoft,
          borderColor: BRAND_COLORS.goldBorder,
          opacity: pressed ? 0.75 : 1,
        },
      ]}
    >
      <View style={[styles.sponsoredIcon, { backgroundColor: BRAND_COLORS.goldenYellow }]}>
        <Ionicons name="storefront" size={18} color={BRAND_COLORS.charcoalBlack} />
      </View>
      <View style={styles.sponsoredBody}>
        <View style={styles.sponsoredTopRow}>
          <Text
            numberOfLines={1}
            style={[styles.sponsoredName, { color: SURFACE_CREAM.textPrimary }]}
          >
            {storeName}
          </Text>
          <View style={styles.sponsoredTag}>
            <Text style={styles.sponsoredTagText}>SPONSORED</Text>
          </View>
        </View>
        <Text
          numberOfLines={2}
          style={[styles.sponsoredPitch, { color: SURFACE_CREAM.textSecondary }]}
        >
          {pitch}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={BRAND_COLORS.goldInkDeep} />
    </Pressable>
  );
};

/* ────────────────────────────────────────────────────────────────────────────
   Ask Zaffy — the one break that offers help
   ──────────────────────────────────────────────────────────────────────────── */

export interface AskZaffyBreakProps {
  title: string;
  subtitle: string;
  ctaLabel: string;
  onPress: () => void;
}

/**
 * "Can't find it? Ask Zaffy."
 *
 * Deliberately the loudest thing in the feed, because it is the only break that
 * is not trying to sell something. It appears exactly once (the plan guarantees
 * it) and it is styled as an offer of help rather than a card: near-black
 * surface, gold icon, one action.
 */
export const AskZaffyBreak: React.FC<AskZaffyBreakProps> = ({
  title,
  subtitle,
  ctaLabel,
  onPress,
}) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={`${title}. ${subtitle}`}
    style={({ pressed }) => [styles.askCard, { opacity: pressed ? 0.85 : 1 }]}
  >
    <View style={styles.askGlow} />
    {/*
      Zaffy's own face, not a generic sparkle.

      A sparkles glyph is what every app uses to mean "AI"; the mascot is what
      makes this *our* assistant. The art is the founder's (ask-zaffy assets) and
      was already sitting in the repo behind a component that nothing rendered —
      see the note in `components/AskZaffyBanner.tsx`'s removal in this commit.
      `expo-image` rather than RN `Image` for the same reason the product cards
      use it: it caches to disk and does not flash on a list scroll.
    */}
    <Image
      source={require('../../../../assets/ask-zaffy/ask-zaffy-mark.png')}
      style={styles.askMascot}
      contentFit="contain"
      cachePolicy="memory-disk"
      accessibilityIgnoresInvertColors
    />
    <View style={styles.askBody}>
      <Text style={styles.askTitle}>{title}</Text>
      <Text style={styles.askSubtitle}>{subtitle}</Text>
    </View>
    <View style={styles.askCta}>
      <Text style={styles.askCtaText}>{ctaLabel}</Text>
      <Ionicons name="arrow-forward" size={13} color={BRAND_COLORS.charcoalBlack} />
    </View>
  </Pressable>
);

/* ────────────────────────────────────────────────────────────────────────────
   Loading the next page
   ──────────────────────────────────────────────────────────────────────────── */

/**
 * The "more is coming" footer.
 *
 * Deliberately quiet: three dots and a line of copy, not a skeleton grid. A
 * skeleton promises a specific shape of content and then reflows when it
 * arrives; a small footer says "the feed is still going" without pretending to
 * know what is on the next page. It is the honest middle state between a
 * product row and the end card.
 */
export const FeedLoadingMore: React.FC<{ label: string }> = ({ label }) => (
  <View style={styles.loadingMore} accessibilityRole="progressbar" accessibilityLabel={label}>
    <View style={styles.loadingDots}>
      {[0, 1, 2].map((i) => (
        <View
          key={i}
          style={[
            styles.loadingDot,
            { backgroundColor: BRAND_COLORS.goldenYellow, opacity: 0.35 + i * 0.2 },
          ]}
        />
      ))}
    </View>
    <Text style={[styles.loadingText, { color: SURFACE_CREAM.textMuted }]}>{label}</Text>
  </View>
);

/* ────────────────────────────────────────────────────────────────────────────
   End of feed
   ──────────────────────────────────────────────────────────────────────────── */

export interface EndOfFeedProps {
  message: string;
  ctaLabel: string;
  onPress: () => void;
}

/**
 * The honest close.
 *
 * A feed that ends in a spinner implies more is coming. A feed that ends in
 * white space looks broken. This says "that's everything" and offers the one
 * useful next step — browse shops by category, which is where a customer goes
 * when the list did not have what they wanted.
 */
export const EndOfFeed: React.FC<EndOfFeedProps> = ({ message, ctaLabel, onPress }) => (
  <View style={styles.endWrap}>
    <View style={styles.endRule} />
    <Text style={styles.endText}>{message}</Text>
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={ctaLabel}
      style={({ pressed }) => [styles.endCta, { opacity: pressed ? 0.7 : 1 }]}
    >
      <Text style={styles.endCtaText}>{ctaLabel}</Text>
      <Ionicons name="arrow-forward" size={13} color={BRAND_COLORS.charcoalBlack} />
    </Pressable>
  </View>
);

/* ────────────────────────────────────────────────────────────────────────────
   Styles
   ──────────────────────────────────────────────────────────────────────────── */

const styles = StyleSheet.create({
  /* shared */
  break: { marginTop: SPACING.lg, marginBottom: SPACING.sm },
  breakHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.screenPadding,
    marginBottom: 10,
  },
  breakTitle: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  seeAllText: {
    fontSize: 12,
    fontWeight: '700',
    color: BRAND_COLORS.goldInkDeep,
  },
  strip: { gap: 10, paddingHorizontal: SPACING.screenPadding },

  /* category chip — compact, two lines, thumb-sized */
  catChip: {
    width: 96,
    minHeight: 92,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: 9,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  catChipIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  catChipEmoji: { fontSize: 24 },
  catChipText: {
    fontSize: 10.5, // 8.5px was unreadable (pixel audit §4); 10.5 is the floor here
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 13,
  },

  /* sponsored */
  sponsored: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: SPACING.screenPadding,
    marginTop: SPACING.lg,
    marginBottom: SPACING.sm,
    padding: 12,
    borderRadius: RADII.lg,
    borderWidth: 1,
  },
  sponsoredIcon: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sponsoredBody: { flex: 1, gap: 3 },
  sponsoredTopRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  sponsoredName: { fontSize: 14, fontWeight: '800', flexShrink: 1 },
  sponsoredTag: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: SURFACE_CREAM.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: BRAND_COLORS.goldBorder,
  },
  loadingMore: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: SPACING.lg,
  },
  loadingDots: { flexDirection: 'row', gap: 6 },
  loadingDot: { width: 7, height: 7, borderRadius: 4 },
  loadingText: { fontSize: 12, fontWeight: '600' },
  adBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1.5,
    borderRadius: RADII.lg,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    marginHorizontal: SPACING.screenPadding,
    marginVertical: SPACING.sm,
  },
  adBannerIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adBannerBody: { flex: 1, gap: 2 },
  adBannerHeadline: { fontSize: 14, fontWeight: '900' },
  adBannerMeta: { fontSize: 11, fontWeight: '600' },
  sponsoredTagText: {
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: BRAND_COLORS.goldInkDeep,
  },
  sponsoredPitch: { fontSize: 12, lineHeight: 16 },

  /* ask zaffy */
  /*
   * The mascot sits where the sparkle icon used to: same slot, same 40dp box, so
   * the card's rhythm and the 68dp height are unchanged. `contain` because the
   * art is a face with transparent margins — `cover` would crop the ears.
   */
  askMascot: {
    width: 40,
    height: 40,
  },
  askCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: SPACING.screenPadding,
    marginTop: SPACING.lg,
    marginBottom: SPACING.sm,
    padding: 14,
    borderRadius: RADII.lg,
    backgroundColor: BRAND_COLORS.charcoalBlack,
    overflow: 'hidden',
  },
  /*
   * A soft pool of light in one corner, not a second panel.
   *
   * At 110dp with the card's own padding it read as a cream block wedged into the
   * right edge — visible in the round-38 screenshot pass — because it covered the
   * whole height of a 68dp card. Smaller, and pushed further out, it reads as
   * light falling on charcoal, which is what the card wants.
   */
  askGlow: {
    position: 'absolute',
    right: -40,
    top: -46,
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: BRAND_COLORS.goldSoft,
    opacity: 0.5,
  },
  askIcon: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  askBody: { flex: 1, gap: 2 },
  askTitle: { fontSize: 14, fontWeight: '800', color: BRAND_COLORS.pureWhite },
  askSubtitle: { fontSize: 11.5, lineHeight: 16, color: BRAND_COLORS.slateMuted },
  askCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  askCtaText: { fontSize: 11, fontWeight: '800', color: BRAND_COLORS.charcoalBlack },

  /* end */
  endWrap: {
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: SPACING.xl,
    paddingBottom: SPACING.lg,
  },
  endRule: {
    width: 40,
    height: 3,
    borderRadius: 2,
    backgroundColor: BRAND_COLORS.goldBorder,
    marginBottom: 4,
  },
  endText: {
    fontSize: 12,
    textAlign: 'center',
    color: BRAND_COLORS.goldInkDeep,
    fontWeight: '600',
  },
  endCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 44, // pixel-audit rule: never below 44
    paddingHorizontal: 16,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldSoft,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldBorder,
  },
  endCtaText: { fontSize: 12, fontWeight: '800', color: BRAND_COLORS.charcoalBlack },
});

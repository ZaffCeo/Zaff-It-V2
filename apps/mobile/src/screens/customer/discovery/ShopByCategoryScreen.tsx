/**
 * Shop by Category — the two delivery tiers, sixteen categories, one grid.
 *
 * ── WHAT THIS SCREEN IS FOR ────────────────────────────────────────────────
 * Answers "what can Zaff-It bring me, and how fast" in one glance. Tier 1
 * (Kwick, 25–30 min) is what you ran out of; tier 2 (Same Day, max 2 hr) is what
 * you plan for. The split is the product promise, so it is the layout, not a
 * filter chip.
 *
 * ── THE CONTROLS ───────────────────────────────────────────────────────────
 * First cut of this screen had no way off it, no search, and no door for things
 * we don't stock — four controls a customer needs before a grid means anything:
 *
 *   back           every pushed screen must be escapable without the dock.
 *   search         sixteen tiles is already a menu; typing beats hunting.
 *   tier jump      Kwick vs Same Day is a real fork, so each tier is one tap away
 *                  instead of a scroll past sixteen cards.
 *   Request-It     the one door for "not in the catalogue" — previously only on
 *                  Home.
 *
 * ── WHY THE DESIGN'S BOTTOM BAR IS NOT HERE ────────────────────────────────
 * The incoming design shipped its own 5-tab bar with a centred FAB. The app
 * already has exactly one dock (`core/navigation/docks/CustomerDock`), rendered
 * by the navigator for every customer screen — its Home tab is the same Home this
 * screen was reached from. Drawing a second bar would stack two of them with two
 * different "active" tabs. So the screen scrolls above the real dock and reserves
 * its height; the design's *card* language is what we took, not its navigation.
 *
 * ── HONESTY ────────────────────────────────────────────────────────────────
 * Only five catalogue categories exist in the online catalogue today. A tile that
 * maps to none of them still opens search for its own name (so Zaffy can find a
 * nearby store) but carries a clock badge and the screen says how many are not
 * live instead of pretending the grid is populated.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { translateTemplate } from '@/i18n/phrases';
import {
  Pressable,
  ScrollView,
  View,
  type LayoutChangeEvent,
  type ScrollViewInstance,
} from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BRAND_COLORS, BRAND_FAMILY, SPACING, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';
import { useAutoHideBar } from '@/core/navigation/useAutoHideBar';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';

type ProcT = ReturnType<typeof getTranslation>;
import { useBottomBarHeight } from '@/core/navigation/useDockHeight';
import type { CustomerStackParamList } from '@/navigation/types';
import {
  DELIVERY_TIERS,
  type CategoryTile,
  type DeliveryTier,
} from '@/features/catalogue/categoryTiles';
import {
  CategoryGrid,
  TIER_ACCENTS,
  type TierAccent,
} from '@/features/catalogue/components/CategoryGrid';
import { DELIVERY_TIER_META, NOT_LIVE_TILE_IDS } from '@/features/catalogue/categoryMeta';
import { styles } from './shopByCategoryStyles';

type Nav = NativeStackNavigationProp<CustomerStackParamList>;

/**
 * Panel tint per tier. Kwick borrows the brand's warm cream so it still feels like
 * the home tier; Same Day takes the info ramp's surface so it reads as a separate,
 * slower service rather than a second helping of the same one.
 *
 * These are surface tokens, not invented colours — a panel must never be a colour
 * that exists nowhere else in the app.
 */
const TIER_PANELS: Record<'kwick' | 'same-day', { bg: string; border: string; ink: string }> = {
  kwick: {
    bg: SURFACE_CREAM.cream,
    border: BRAND_COLORS.goldenYellowLight,
    ink: SURFACE_CREAM.textSecondary,
  },
  'same-day': {
    bg: WARM.sandTint,
    border: WARM.sandBorder,
    ink: WARM.ink,
  },
};

/**
 * A delivery tier as its own panel.
 *
 * ── WHY A PANEL, NOT JUST A HEADING ────────────────────────────────────────
 * Two tiers used to be two headings on one cream background, which read as one
 * long grid with an interruption. They are two different promises, so they get two
 * different rooms: a tinted, bordered panel per tier, its own accent colour, its
 * own blurb, and a clear gap between them. A customer can now tell at a glance
 * that Kwick and Same Day are different services rather than a filter.
 *
 * The tint is deliberately weak (the accent's own surface token, not an invented
 * colour) so the cards stay the brightest thing on the screen.
 */
const TierSection: React.FC<{
  tier: DeliveryTier;
  surface: typeof SURFACE_CREAM;
  accent: TierAccent;
  /** Weak panel tint + border, from the same accent so the two never disagree. */
  panel: { bg: string; border: string; ink: string };
  t: ProcT;
  onPress: (item: CategoryTile) => void;
  onLayout: (e: LayoutChangeEvent) => void;
}> = ({ tier, surface, accent, panel, t, onPress, onLayout }) => {
  const isKwick = tier.id === 'kwick';
  const meta = DELIVERY_TIER_META[isKwick ? 0 : 1];
  const tierTitle = t[isKwick ? 'tierKwick' : 'tierSameDay'];
  const tierBlurb = t[isKwick ? 'tierKwickBlurb' : 'tierSameDayBlurb'];
  /* The promise pill is copy, not data: "Max 2 Hr" has to read in the customer's
   * language too, so it lives in the dictionary beside the tier's name. */
  const tierBadge = t[isKwick ? 'tierKwickBadge' : 'tierSameDayBadge'];

  return (
    <View
      onLayout={onLayout}
      style={[
        styles.tierPanel,
        {
          backgroundColor: panel.bg,
          borderColor: panel.border,
          marginTop: isKwick ? 0 : SPACING.md,
        },
      ]}
    >
      {/* Panel header: tier identity, then the promise, then the pill. */}
      <View style={styles.tierHeader}>
        <View style={[styles.tierIconDisc, { backgroundColor: accent.disc }]}>
          <Ionicons name={meta.icon} size={14} color={accent.ink} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.tierTitle, { color: surface.textPrimary }]} numberOfLines={1}>
            {tierTitle}
          </Text>
          <Text style={[styles.tierBlurb, { color: panel.ink }]} numberOfLines={2}>
            {tierBlurb}
          </Text>
        </View>
        <View style={[styles.tierPill, { backgroundColor: accent.disc }]}>
          <Text style={[styles.tierPillText, { color: accent.ink }]}>{tierBadge}</Text>
        </View>
      </View>

      <CategoryGrid
        tiles={tier.categories}
        density="full"
        accent={accent}
        t={t}
        onSelectTile={onPress}
      />
    </View>
  );
};

export const ShopByCategoryScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<CustomerStackParamList, 'ShopByCategory'>>();
  const surface = SURFACE_CREAM;
  /* The active language, read once per render — the whole screen follows it. */
  const t = getTranslation(useAppStore((s) => s.language));
  const onScrollChrome = useAutoHideBar();
  const bottomBarHeight = useBottomBarHeight();

  const scrollRef = useRef<ScrollViewInstance>(null);
  /** Y offset of each tier, measured on layout — no magic numbers. */
  const tierOffsets = useRef<Record<string, number>>({});
  /*
   * Deep-link landing.
   *
   * The home tier pills pass `tier`, and so does an external link
   * (`zaffit://shop?tier=same-day`). Without this the screen always opened on
   * Kwick and scrolled nowhere — the customer tapped "Same Day", arrived, and
   * was shown the other promise with no evidence their choice registered.
   *
   * The scroll happens once, after the tier offsets are measured, because
   * `scrollTo` before first layout is a no-op that looks like a broken link.
   */
  const requestedTier = route.params?.tier === 'same-day' ? 'same-day' : 'kwick';
  const [activeTier, setActiveTier] = useState<string>(requestedTier);

  const jumpToTier = useCallback((id: string) => {
    const y = tierOffsets.current[id];
    if (y === undefined) return;
    setActiveTier(id);
    scrollRef.current?.scrollTo({ y: Math.max(y - 8, 0), animated: true });
  }, []);

  /*
   * One destination for every tile. `CategoryDeepDive` takes a catalogue category
   * name; a tile that maps to several opens the first (the others are reachable
   * from the chips there), and a tile with no catalogue backing falls back to
   * search for its own name so the customer still gets an answer from nearby
   * stores instead of an empty grid.
   */
  const handleSelectCategory = useCallback(
    (item: CategoryTile) => {
      const primary = item.catalogueCategories[0];
      if (primary) {
        navigation.navigate('CategoryDeepDive', { category: primary });
        return;
      }
      navigation.navigate('UniversalSearch', { initialQuery: item.title.replace(/\n/g, ' ') });
    },
    [navigation],
  );

  /*
   * Jump to the requested tier once the sections have measured themselves.
   * `tierOffsets` is a ref written on layout; this effect re-checks after each
   * render until the offset exists, then stops (the guard is the offset itself).
   */
  const landed = useRef(false);
  useEffect(() => {
    if (landed.current) return;
    const y = tierOffsets.current[requestedTier];
    if (y === undefined) return;
    landed.current = true;
    if (requestedTier === 'kwick') return; // already at the top
    scrollRef.current?.scrollTo({ y: Math.max(y - 8, 0), animated: false });
  });

  const notLiveCount = NOT_LIVE_TILE_IDS.size;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: surface.background }]}>
      {/* ── Top bar: back, title, search. Escapable without the dock. ────── */}
      <View style={[styles.topBar, { borderBottomColor: surface.border }]}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel={t.shopBackA11y}
          hitSlop={8}
          style={({ pressed }) => [
            styles.iconBtn,
            { borderColor: surface.border, backgroundColor: surface.surface1 },
            pressed && { opacity: 0.7 },
          ]}
        >
          <Ionicons name="arrow-back" size={19} color={surface.textPrimary} />
        </Pressable>

        <View style={styles.topTitleWrap}>
          <Text style={[styles.topTitle, { color: surface.textPrimary }]} numberOfLines={1}>
            {t.shopTitleLead}
            <Text style={{ color: BRAND_COLORS.goldenYellow }}>{t.shopTitleAccent}</Text>
          </Text>
          <Text style={[styles.topSubtitle, { color: surface.textSecondary }]} numberOfLines={1}>
            {t.shopSubtitle}
          </Text>
        </View>

        <Pressable
          onPress={() => navigation.navigate('UniversalSearch', {})}
          accessibilityRole="button"
          accessibilityLabel={t.shopSearchA11y}
          hitSlop={8}
          style={({ pressed }) => [
            styles.iconBtn,
            { borderColor: surface.border, backgroundColor: surface.surface1 },
            pressed && { opacity: 0.7 },
          ]}
        >
          <Ionicons name="search" size={18} color={surface.textPrimary} />
        </Pressable>
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomBarHeight + 16 }]}
        showsVerticalScrollIndicator={false}
        onScroll={onScrollChrome}
        scrollEventThrottle={16}
      >
        {/* ── Tier jump: the product's real fork, one tap each ───────────── */}
        <View style={styles.tierTabs}>
          {DELIVERY_TIERS.map((tier) => {
            const active = activeTier === tier.id;
            return (
              <Pressable
                key={tier.id}
                onPress={() => jumpToTier(tier.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={translateTemplate('{x0}{x1}, {x2}', language, {
                  x0: t.shopTierJumpA11y,
                  x1: t[tier.id === 'kwick' ? 'tierKwick' : 'tierSameDay'],
                  x2: t[tier.id === 'kwick' ? 'tierKwickBadge' : 'tierSameDayBadge'],
                })}
                style={[
                  styles.tierTab,
                  {
                    backgroundColor: active ? BRAND_COLORS.goldenYellow : surface.surface1,
                    borderColor: active ? BRAND_COLORS.goldenYellow : surface.border,
                  },
                ]}
              >
                {/* Two lines, not one: "Same Day" and "Max 2 Hr" side by side need
                    ~156pt in a 144pt tab at 320dp, so the one-line version ellipsised
                    both halves to "Same … Max …" — a fork the customer cannot read. */}
                <View style={styles.tierTabHead}>
                  <Ionicons
                    name={tier.id === 'kwick' ? 'flash' : 'calendar'}
                    size={13}
                    color={active ? BRAND_FAMILY.onBrand : surface.textSecondary}
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.tierTabText,
                      { color: active ? BRAND_FAMILY.onBrand : surface.textSecondary },
                    ]}
                  >
                    {t[tier.id === 'kwick' ? 'tierKwick' : 'tierSameDay']}
                  </Text>
                </View>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.tierTabBadge,
                    { color: active ? BRAND_FAMILY.onBrand : surface.textMuted },
                  ]}
                >
                  {t[tier.id === 'kwick' ? 'tierKwickBadge' : 'tierSameDayBadge']}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {DELIVERY_TIERS.map((tier) => (
          <TierSection
            key={tier.id}
            tier={tier}
            surface={surface}
            accent={TIER_ACCENTS[tier.id]}
            panel={TIER_PANELS[tier.id]}
            t={t}
            onPress={handleSelectCategory}
            onLayout={(e) => {
              tierOffsets.current[tier.id] = e.nativeEvent.layout.y;
            }}
          />
        ))}

        {/* ── Request-It: the door for what we don't stock ──────────────── */}
        <Pressable
          onPress={() => navigation.navigate('RequestIt')}
          accessibilityRole="button"
          accessibilityLabel={t.shopRequestA11y}
          style={({ pressed }) => [
            styles.requestBanner,
            { backgroundColor: surface.surface1, borderColor: surface.border },
            pressed && { opacity: 0.85 },
          ]}
        >
          <View
            style={[styles.requestBannerIcon, { backgroundColor: BRAND_COLORS.goldenYellowGlow }]}
          >
            <Ionicons name="flash" size={18} color={BRAND_COLORS.goldenYellow} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.requestBannerTitle, { color: surface.textPrimary }]}>
              {t.shopRequestTitle}
            </Text>
            <Text style={[styles.requestBannerSub, { color: surface.textSecondary }]}>
              {t.shopRequestSub}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={surface.textMuted} />
        </Pressable>

        {notLiveCount > 0 ? (
          <View style={styles.noteRow}>
            <Ionicons name="information-circle-outline" size={14} color={surface.textMuted} />
            <Text style={[styles.noteText, { color: surface.textMuted }]}>
              {notLiveCount} {t.shopComingSoonNote}
            </Text>
          </View>
        ) : null}

        {/* ── Browse the whole catalogue ─────────────────────────────────── */}
        <Pressable
          onPress={() => navigation.navigate('CategoryDeepDive', {})}
          accessibilityRole="button"
          accessibilityLabel={t.shopBrowseAllA11y}
          style={({ pressed }) => [
            styles.browseAllBtn,
            { borderColor: BRAND_COLORS.goldenYellow, backgroundColor: surface.surface1 },
            pressed && { opacity: 0.85 },
          ]}
        >
          <Text style={[styles.browseAllText, { color: BRAND_COLORS.goldenYellowPressed }]}>
            {t.shopBrowseAll}
          </Text>
          <Ionicons name="arrow-forward" size={15} color={BRAND_COLORS.goldenYellowPressed} />
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
};

export default ShopByCategoryScreen;

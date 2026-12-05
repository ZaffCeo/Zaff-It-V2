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
import React, { useCallback, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  BRAND_COLORS,
  SEMANTIC_RAMPS,
  SPACING,
  SURFACE_CREAM,
} from '@zaff-it/shared/tokens';
import { useAutoHideBar } from '@/core/navigation/useAutoHideBar';
import { useBottomBarHeight } from '@/core/navigation/useDockHeight';
import type { CustomerStackParamList } from '@/navigation/types';
import {
  DELIVERY_TIERS,
  type CategoryTile,
  type DeliveryTier,
} from '@/features/catalogue/categoryTiles';
import { CategoryGrid } from '@/features/catalogue/components/CategoryGrid';
import { NOT_LIVE_TILE_IDS } from '@/features/catalogue/categoryMeta';
import { styles } from './shopByCategoryStyles';

type Nav = NativeStackNavigationProp<CustomerStackParamList>;

const TierSection: React.FC<{
  tier: DeliveryTier;
  surface: typeof SURFACE_CREAM;
  onPress: (item: CategoryTile) => void;
  onLayout: (e: LayoutChangeEvent) => void;
}> = ({ tier, surface, onPress, onLayout }) => {
  const isKwick = tier.id === 'kwick';
  const pill = isKwick
    ? { bg: SEMANTIC_RAMPS.success.surface, fg: SEMANTIC_RAMPS.success.textOnSurface }
    : { bg: SEMANTIC_RAMPS.warning.surface, fg: SEMANTIC_RAMPS.warning.textOnSurface };

  return (
    <View onLayout={onLayout} style={{ marginTop: isKwick ? 0 : SPACING.lg }}>
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>{tier.title}</Text>
        <View style={[styles.tierPill, { backgroundColor: pill.bg }]}>
          <Text style={[styles.tierPillText, { color: pill.fg }]}>{tier.badge}</Text>
        </View>
      </View>
      <CategoryGrid tiles={tier.categories} density="full" onSelectTile={onPress} />
    </View>
  );
};

export const ShopByCategoryScreen: React.FC = () => {
  const navigation = useNavigation<Nav>();
  const surface = SURFACE_CREAM;
  const onScrollChrome = useAutoHideBar();
  const bottomBarHeight = useBottomBarHeight();

  const scrollRef = useRef<ScrollView>(null);
  /** Y offset of each tier, measured on layout — no magic numbers. */
  const tierOffsets = useRef<Record<string, number>>({});
  const [activeTier, setActiveTier] = useState<string>('kwick');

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
      navigation.navigate('UniversalSearch', { initialQuery: item.title.replace('\n', ' ') });
    },
    [navigation],
  );

  const notLiveCount = NOT_LIVE_TILE_IDS.size;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: surface.background }]}>
      {/* ── Top bar: back, title, search. Escapable without the dock. ────── */}
      <View style={[styles.topBar, { borderBottomColor: surface.border }]}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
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
            Shop by <Text style={{ color: BRAND_COLORS.goldenYellow }}>Category</Text>
          </Text>
          <Text style={[styles.topSubtitle, { color: surface.textSecondary }]} numberOfLines={1}>
            Fast local delivery in Makrana
          </Text>
        </View>

        <Pressable
          onPress={() => navigation.navigate('UniversalSearch', {})}
          accessibilityRole="button"
          accessibilityLabel="Search products"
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
                accessibilityLabel={`Jump to ${tier.title}, ${tier.badge}`}
                style={[
                  styles.tierTab,
                  {
                    backgroundColor: active ? BRAND_COLORS.goldenYellow : surface.surface1,
                    borderColor: active ? BRAND_COLORS.goldenYellow : surface.border,
                  },
                ]}
              >
                <Ionicons
                  name={tier.id === 'kwick' ? 'flash' : 'calendar'}
                  size={13}
                  color={active ? BRAND_COLORS.charcoalBlack : surface.textSecondary}
                />
                <Text
                  style={[
                    styles.tierTabText,
                    { color: active ? BRAND_COLORS.charcoalBlack : surface.textSecondary },
                  ]}
                >
                  {tier.title.replace('Zaff ', '')}
                </Text>
                <Text
                  style={[
                    styles.tierTabBadge,
                    {
                      color: active ? BRAND_COLORS.charcoalBlack : surface.textMuted,
                    },
                  ]}
                >
                  {tier.badge}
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
          accessibilityLabel="Request-It — ask for something we don't stock"
          style={({ pressed }) => [
            styles.requestBanner,
            { backgroundColor: surface.surface1, borderColor: surface.border },
            pressed && { opacity: 0.85 },
          ]}
        >
          <View style={[styles.requestBannerIcon, { backgroundColor: BRAND_COLORS.goldenYellowGlow }]}>
            <Ionicons name="flash" size={18} color={BRAND_COLORS.goldenYellow} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.requestBannerTitle, { color: surface.textPrimary }]}>
              Can&apos;t find it?
            </Text>
            <Text style={[styles.requestBannerSub, { color: surface.textSecondary }]}>
              Tell us what you need — we&apos;ll source it in Makrana.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={surface.textMuted} />
        </Pressable>

        {notLiveCount > 0 ? (
          <View style={styles.noteRow}>
            <Ionicons name="information-circle-outline" size={14} color={surface.textMuted} />
            <Text style={[styles.noteText, { color: surface.textMuted }]}>
              {notLiveCount} categories are coming to Makrana soon. Tap one and Zaffy will search
              nearby stores for you.
            </Text>
          </View>
        ) : null}

        {/* ── Browse the whole catalogue ─────────────────────────────────── */}
        <Pressable
          onPress={() => navigation.navigate('CategoryDeepDive', {})}
          accessibilityRole="button"
          accessibilityLabel="Browse every product"
          style={({ pressed }) => [
            styles.browseAllBtn,
            { borderColor: BRAND_COLORS.goldenYellow, backgroundColor: surface.surface1 },
            pressed && { opacity: 0.85 },
          ]}
        >
          <Text style={[styles.browseAllText, { color: BRAND_COLORS.goldenYellowPressed }]}>
            Browse all products
          </Text>
          <Ionicons name="arrow-forward" size={15} color={BRAND_COLORS.goldenYellowPressed} />
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
};

export default ShopByCategoryScreen;

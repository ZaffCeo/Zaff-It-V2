/**
 * Shop by Category — the two delivery tiers, sixteen categories, one grid.
 *
 * ── WHAT THIS SCREEN IS FOR ────────────────────────────────────────────────
 * Answers "what can Zaff-It bring me, and how fast" in one glance. Tier 1
 * (Kwick, 25–30 min) is what you ran out of; tier 2 (Same Day, max 2 hr) is what
 * you plan for. The split is the product promise, so it is the layout, not a
 * filter chip.
 *
 * ── WHY THE DESIGN'S BOTTOM BAR IS NOT HERE ────────────────────────────────
 * The incoming design shipped its own 5-tab bar with a centred FAB. The app
 * already has exactly one dock (`core/navigation/components/ZaffTabBar`), and it
 * is rendered by the navigator for every customer screen — its Home tab is the
 * same Home this screen was reached from. Drawing a second bar would produce two
 * bars stacked on top of each other and two different "active" tabs. So the
 * screen scrolls above the real dock and reserves its height; the design's
 * *card* language is what we took, not its navigation.
 *
 * ── HONESTY ────────────────────────────────────────────────────────────────
 * Only five catalogue categories exist in the online catalogue today. A tile
 * that maps to none of them still opens search for its own name (so Zaffy can
 * find a nearby store) but the screen says "not live yet" instead of pretending
 * the grid is populated. Nothing here fakes stock.
 */
import React, { useCallback } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BRAND_COLORS, RADII, SEMANTIC_RAMPS, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { useAutoHideBar } from '@/core/navigation/useAutoHideBar';
import { useBottomBarHeight } from '@/core/navigation/components/ZaffTabBar';
import type { CustomerStackParamList } from '@/navigation/types';
import {
  ALL_CATEGORY_TILES,
  DELIVERY_TIERS,
  PASTEL,
  type CategoryTile,
  type DeliveryTier,
} from '@/features/catalogue/categoryTiles';
import { CARD_WIDTH, styles } from './shopByCategoryStyles';

type Nav = NativeStackNavigationProp<CustomerStackParamList>;

/** A tile that no catalogue category backs yet. */
const NOT_LIVE = new Set(
  ALL_CATEGORY_TILES.filter((t) => t.catalogueCategories.length === 0).map((t) => t.id),
);

const CategoryCard: React.FC<{
  item: CategoryTile;
  surface: typeof SURFACE_CREAM;
  onPress: (item: CategoryTile) => void;
}> = ({ item, surface, onPress }) => {
  const live = !NOT_LIVE.has(item.id);

  return (
    <Pressable
      onPress={() => onPress(item)}
      accessibilityRole="button"
      accessibilityLabel={`${item.title.replace('\n', ' ')}${live ? '' : ', not available yet'}`}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: surface.surface1,
          borderColor: surface.border,
          width: CARD_WIDTH,
        },
        pressed && { transform: [{ scale: 0.97 }], opacity: 0.92 },
      ]}
    >
      <View style={styles.cardImageWrap}>
        <View style={[styles.pastelDisc, { backgroundColor: PASTEL[item.backdrop] }]} />
        <Image
          source={item.image}
          style={[styles.cardImage, !live && { opacity: 0.55 }]}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
        />
        {!live ? (
          <View style={[styles.soonBadge, { backgroundColor: surface.surface2 }]}>
            <Ionicons name="time-outline" size={10} color={surface.textMuted} />
          </View>
        ) : null}

        <View
          style={[
            styles.cardIconDisc,
            { backgroundColor: live ? BRAND_COLORS.goldenYellowLight : surface.surface3 },
          ]}
        >
          <Ionicons
            name={item.icon}
            size={9}
            color={live ? BRAND_COLORS.charcoalBlack : surface.textMuted}
          />
        </View>
      </View>

      <View style={styles.cardFooter}>
        <Text style={[styles.cardTitle, { color: surface.textPrimary }]} numberOfLines={2}>
          {item.title}
        </Text>
      </View>
    </Pressable>
  );
};

const TierSection: React.FC<{
  tier: DeliveryTier;
  surface: typeof SURFACE_CREAM;
  onPress: (item: CategoryTile) => void;
}> = ({ tier, surface, onPress }) => {
  const isKwick = tier.id === 'kwick';
  const pill = isKwick
    ? { bg: SEMANTIC_RAMPS.success.surface, fg: SEMANTIC_RAMPS.success.textOnSurface }
    : { bg: SEMANTIC_RAMPS.warning.surface, fg: SEMANTIC_RAMPS.warning.textOnSurface };

  return (
    <View style={{ marginTop: isKwick ? 0 : 18 }}>
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>{tier.title}</Text>
        <View style={[styles.tierPill, { backgroundColor: pill.bg }]}>
          <Text style={[styles.tierPillText, { color: pill.fg }]}>{tier.badge}</Text>
        </View>
      </View>

      <View style={styles.grid}>
        {tier.categories.map((item) => (
          <CategoryCard key={item.id} item={item} surface={surface} onPress={onPress} />
        ))}
      </View>
    </View>
  );
};

export const ShopByCategoryScreen: React.FC = () => {
  const navigation = useNavigation<Nav>();
  const surface = SURFACE_CREAM;
  const onScrollChrome = useAutoHideBar();
  const bottomBarHeight = useBottomBarHeight();

  /*
   * One destination for every tile. `CategoryDeepDive` takes a catalogue
   * category name; a tile that maps to several opens the first one (the others
   * are reachable from the chips there), and a tile with no catalogue backing
   * falls back to search for its own name so the customer still gets an answer
   * from nearby stores instead of an empty grid.
   */
  const handleSelectCategory = useCallback(
    (item: CategoryTile) => {
      const primary = item.catalogueCategories[0];
      if (primary) {
        navigation.navigate('CategoryDeepDive', { category: primary });
        return;
      }
      navigation.navigate('UniversalSearch', {
        initialQuery: item.title.replace('\n', ' '),
      });
    },
    [navigation],
  );

  const notLiveCount = NOT_LIVE.size;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: surface.background }]}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomBarHeight + 16 }]}
        showsVerticalScrollIndicator={false}
        onScroll={onScrollChrome}
        scrollEventThrottle={16}
      >
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <View
              style={[
                styles.tierPill,
                {
                  width: 42,
                  height: 44,
                  borderRadius: 10,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: BRAND_COLORS.goldenYellowLight,
                  borderBottomWidth: 3,
                  borderBottomColor: BRAND_COLORS.goldenYellowPressed,
                },
              ]}
            >
              <Ionicons name="bag-handle" size={19} color={BRAND_COLORS.charcoalBlack} />
            </View>
            <View style={styles.titleWrap}>
              <Text style={[styles.headerTitle, { color: surface.textPrimary }]}>
                Shop by{' '}
                <Text style={[styles.headerTitleAccent, { color: BRAND_COLORS.goldenYellow }]}>
                  Category
                </Text>
              </Text>
              <Text style={[styles.headerSubtitle, { color: surface.textSecondary }]}>
                Fast local delivery in Makrana
              </Text>
            </View>
          </View>

          <Pressable
            onPress={() => navigation.navigate('CategoryDeepDive', {})}
            accessibilityRole="button"
            accessibilityLabel="See every product in the catalogue"
            style={({ pressed }) => [
              {
                flexDirection: 'row',
                alignItems: 'center',
                gap: 2,
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: RADII.full,
                backgroundColor: surface.surface1,
                borderWidth: 1.2,
                borderColor: BRAND_COLORS.goldenYellow,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <Text
              style={{ fontSize: 12, fontWeight: '700', color: BRAND_COLORS.goldenYellowPressed }}
            >
              View All
            </Text>
            <Ionicons name="chevron-forward" size={13} color={BRAND_COLORS.goldenYellowPressed} />
          </Pressable>
        </View>

        {DELIVERY_TIERS.map((tier) => (
          <TierSection key={tier.id} tier={tier} surface={surface} onPress={handleSelectCategory} />
        ))}

        {notLiveCount > 0 ? (
          <View style={styles.noteRow}>
            <Ionicons name="information-circle-outline" size={14} color={surface.textMuted} />
            <Text style={[styles.noteText, { color: surface.textMuted }]}>
              {notLiveCount} categories are coming to Makrana soon. Tap one and Zaffy will search
              nearby stores for you.
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};

export default ShopByCategoryScreen;

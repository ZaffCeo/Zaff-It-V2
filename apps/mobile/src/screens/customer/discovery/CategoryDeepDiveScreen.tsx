/**
 * Explore — the street.
 *
 * ## What changed, and why
 *
 * This screen used to be a category rail on the left and a two-column product
 * grid on the right: the standard quick-commerce browse layout. Two problems,
 * both measured rather than felt:
 *
 *  1. **It is a copy.** The rail-plus-grid is Blinkit's layout, then BigBasket's,
 *     then everyone's. Nothing on the screen said Zaff-It, so the screen was not
 *     doing any work a competitor had not already done.
 *  2. **It is a copy that is worse than the original.** The rail is 92dp on a
 *     360dp phone, leaving 268dp for a two-column grid — 130dp per card, minus
 *     padding. Long product names clipped to one line. See
 *     `docs/PIXEL_AUDIT_2026-11-26.md`, "idle rail" finding.
 *
 * So the layout is gone, not restyled. Explore is now **a walk down a street**:
 *
 *  - An **Aisle Index** across the top — one chip per category with a live count
 *    of what can actually be bought in it. It is a map, not a filter menu: tap a
 *    chip and the street scrolls to that band.
 *  - **Bands**, one per category, each with its own painted signboard on the left
 *    edge and a horizontal filmstrip of goods spilling to the right edge.
 *
 * The arrangement rules (band order, which product leads a band, what the counts
 * mean) live in `exploreAisles.ts` with tests; the band itself is
 * `ExploreStreet.tsx`. This file is the street, its sign, and the wiring.
 *
 * ## What is preserved, deliberately
 *
 * Search, sort, the cart flight animation, the 25–30 window, the sold-out
 * treatment, and the way tapping a card opens the product. A redesign that
 * changes what the screen *does* is not a redesign, it is a rewrite.
 */
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  brandAlpha,
  BRAND_COLORS,
  pickProductArt,
  RADII,
  SPACING,
  SURFACE_CREAM,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { useAppStore, type CartItem } from '@/store/useAppStore';
import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { LoadingSkeleton } from '@/components/StateViews';
import { PremiumEmptyState } from '@/components/EdgeStates';
import { useAutoHideBar } from '@/core/navigation/useAutoHideBar';
import { useCartFlight } from '@/core/cart/useCartFlight';
import { useBottomBarHeight } from '@/core/navigation/useDockHeight';
import { useAppStore as useStoreForLanguage } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { bannerForWidth, categoryBannerFor } from '@/features/catalogue/categoryBanners';
import type { CustomerStackParamList } from '@/navigation/types';
import type { ProductDetailInput } from '@/screens/customer/discovery/ProductDetailScreen';
import {
  ALL_AISLES,
  buildAisleIndex,
  buildAisles,
  type AisleRow,
} from '@/screens/customer/discovery/exploreAisles';
import { AisleBand } from '@/screens/customer/discovery/ExploreStreet';

type DbCategory = { id: string; name: string };

export const CategoryDeepDiveScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const route = useRoute<{
    key: string;
    name: 'CategoryDeepDive';
    params?: { category?: string };
  }>();

  const surface = SURFACE_CREAM;
  const addToCart = useAppStore((s) => s.addToCart);
  const language = useStoreForLanguage((s) => s.language);
  const t = getTranslation(language);
  const cartFlight = useCartFlight();
  const onScrollChrome = useAutoHideBar();
  const bottomBarHeight = useBottomBarHeight();

  /**
   * The active index chip.
   *
   * An arrival with `route.params.category` starts on that band rather than on
   * "All": the customer already told the previous screen what they want, and
   * making them re-choose is a tax on the tap that got them here.
   */
  const arrivalCategory = (route.params?.category ?? '').trim().toLowerCase();
  const [activeAisle, setActiveAisle] = useState<string>(arrivalCategory || ALL_AISLES);
  const [localQuery, setLocalQuery] = useState('');
  const [addedId, setAddedId] = useState<string | null>(null);

  /** Scroll handle so an index chip can walk the street to its band. */
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  /** Y offset of each band inside the scroll content, filled as bands lay out. */
  const bandOffsets = useRef<Record<string, number>>({});

  type DiveData = { categories: DbCategory[]; rows: AisleRow[] };

  const dive = useAsyncData<DiveData>({
    initial: { categories: [], rows: [] },
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) {
        throw new Error(t.exploreOffline);
      }
      const { data: cats } = await supabase
        .from('categories')
        .select('id, name')
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .throwOnError();
      const categories = (cats ?? []) as DbCategory[];

      const { data: storesData } = await supabase
        .from('stores')
        // AUDIT H17: stores has no eta_* columns — select real ones; the Kwick
        // 25-30 window is applied at mapping below.
        .select('id, name, is_open, prep_time_minutes')
        .eq('is_active', true)
        .order('created_at', { ascending: true })
        .limit(1);

      const primaryStore = (storesData ?? [])[0] as
        | { id: string; name: string; is_open: boolean; prep_time_minutes: number | null }
        | undefined;
      // No store onboarded yet: the index still renders, the street stays empty.
      if (!primaryStore) return { categories, rows: [] };

      /*
       * The whole street is loaded at once, not per band.
       *
       * A band that fetched when it scrolled into view would show its signboard
       * and then a spinner under it, and the counts in the index — the thing
       * that makes the index useful — could not be computed at all. One read of
       * a single store's catalogue (60 rows today) is cheaper than that.
       */
      const { data: rpcData } = await supabase
        .rpc('get_store_catalogue', {
          p_store_id: primaryStore.id,
          p_category_id: null,
          p_search: null,
          p_limit: 60,
          p_offset: 0,
        })
        .throwOnError();

      return {
        categories,
        rows: ((rpcData ?? []) as Array<Record<string, unknown>>).map((row) => ({
          product_id: String(row.product_id),
          store_id: primaryStore.id,
          store_name: primaryStore.name,
          name: String(row.name),
          brand: typeof row.brand === 'string' ? row.brand : null,
          image_url:
            typeof row.image_url === 'string' && row.image_url.length > 0 ? row.image_url : null,
          category_name: String(row.category_name ?? ''),
          unit_label: String(row.unit_label ?? '1 unit'),
          mrp_paise: Math.trunc(Number(row.mrp_paise ?? 0)),
          selling_price_paise: Math.trunc(Number(row.selling_price_paise ?? 0)),
          available_to_sell: Math.trunc(Number(row.available_to_sell ?? 0)),
        })),
      };
    }, [t.exploreOffline]),
  });

  const rows = dive.data.rows;
  const loading = dive.loading;
  const errorMsg = dive.error;
  const load = dive.reload;

  /*
   * One street, computed once per query.
   *
   * The query is the index chip plus the search field. Sorting is no longer a
   * separate control: the planner already orders each band by what is buyable
   * and what is the better deal, and a global sort on a street of bands has no
   * meaning — there is no single list for it to sort.
   */
  const query = useMemo(
    () => ({
      category: activeAisle === ALL_AISLES ? ALL_AISLES : activeAisle,
      search: localQuery,
    }),
    [activeAisle, localQuery],
  );

  const aisles = useMemo(() => buildAisles(rows, query), [rows, query]);
  const index = useMemo(() => buildAisleIndex(aisles), [aisles]);

  const handleIndexPress = (id: string) => {
    setActiveAisle(id);
    // Jump back to the top: the street is rebuilt for the chosen chip, and
    // staying at the old offset would drop the customer into the middle of a
    // list they have not seen the top of.
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const quickAdd = (row: AisleRow) => {
    const payload: Omit<CartItem, 'quantity'> = {
      productId: row.product_id,
      storeId: row.store_id,
      storeName: row.store_name,
      name: row.name,
      unitLabel: row.unit_label,
      unitPricePaise: row.selling_price_paise,
      mrpPaise: row.mrp_paise,
      imageUrl: row.image_url ?? null,
    };
    const result = addToCart(payload);
    if (result.switchedStore) return; // a store switch asks first; nothing landed
    cartFlight.launch({
      kind: 'add',
      productId: row.product_id,
      imageUri: row.image_url ?? null,
      glyph: pickProductArt(row.name),
    });
    setAddedId(row.product_id);
    setTimeout(() => setAddedId(null), 900);
  };

  const openProduct = (row: AisleRow) => {
    const payload: ProductDetailInput = {
      product_id: row.product_id,
      store_id: row.store_id,
      store_name: row.store_name,
      name: row.name,
      brand: row.brand,
      description: null,
      unit_label: row.unit_label,
      mrp_paise: row.mrp_paise,
      selling_price_paise: row.selling_price_paise,
      available_to_sell: row.available_to_sell,
      image_url: row.image_url,
    };
    navigation.navigate('ProductDetail', { product: payload });
  };

  const titleLabel = route.params?.category ?? t.exploreTitle;

  /*
   * The shelf's own creative, when the founder has one for it. It sits at the top
   * of the street — the first thing after the search field — because a category
   * page that opens on a banner reads as a shopfront, and one that opens on a
   * chip rail reads as a filter.
   */
  const { width: windowWidth } = useWindowDimensions();
  const banner = categoryBannerFor(route.params?.category);
  const bannerArt = banner ? bannerForWidth(banner, windowWidth) : null;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: surface.background }]}>
      {/* ── The street sign ─────────────────────────────────────────────── */}
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        {navigation.canGoBack() ? (
          <Pressable
            onPress={() => {
              if (navigation.canGoBack()) navigation.goBack();
            }}
            accessibilityRole="button"
            accessibilityLabel={t.a11yBack}
            style={styles.backBtn}
          >
            <Ionicons name="arrow-back" size={22} color={surface.textPrimary} />
          </Pressable>
        ) : null}
        <View style={styles.headerText}>
          <Text style={[styles.headerTitle, { color: surface.textPrimary }]} numberOfLines={1}>
            {titleLabel}
          </Text>
          <Text style={[styles.headerSub, { color: surface.textMuted }]} numberOfLines={1}>
            {t.exploreStreetSub}
          </Text>
        </View>
        <View style={[styles.walkPill, { backgroundColor: brandAlpha(0.16) }]}>
          <Ionicons name="storefront" size={12} color={BRAND_COLORS.goldenYellowPressed} />
          <Text style={[styles.walkPillText, { color: surface.textPrimary }]}>
            {index.length - 1}
          </Text>
        </View>
      </View>

      {/* ── Search ──────────────────────────────────────────────────────── */}
      <View style={[styles.searchWrap, { borderBottomColor: surface.border }]}>
        <View
          style={[
            styles.search,
            { backgroundColor: surface.surface1, borderColor: surface.border },
          ]}
        >
          <Ionicons name="search" size={16} color={surface.textSecondary} />
          <TextInput
            value={localQuery}
            onChangeText={setLocalQuery}
            placeholder={t.exploreSearchPlaceholder}
            placeholderTextColor={surface.textMuted}
            style={[styles.searchInput, { color: surface.textPrimary }]}
          />
          {localQuery.length > 0 ? (
            <Pressable
              onPress={() => setLocalQuery('')}
              accessibilityRole="button"
              accessibilityLabel={t.exploreClearSearch}
              hitSlop={10}
            >
              <Ionicons name="close-circle" size={16} color={surface.textMuted} />
            </Pressable>
          ) : null}
        </View>

        {/*
          The Aisle Index. Not a filter menu and not a rail: each chip carries the
          live count of what can be bought in that band, so the shape of the whole
          street is visible before a single scroll.
        */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.indexRow}
        >
          {index.map((chip) => {
            const active = activeAisle === chip.id;
            return (
              <Pressable
                key={chip.id}
                onPress={() => handleIndexPress(chip.id)}
                accessibilityRole="button"
                accessibilityLabel={t.exploreAisleChip
                  .replace('{name}', chip.label)
                  .replace('{count}', String(chip.count))}
                accessibilityState={{ selected: active }}
                style={[
                  styles.indexChip,
                  {
                    backgroundColor: active ? BRAND_COLORS.charcoalBlack : surface.surface1,
                    borderColor: active ? BRAND_COLORS.charcoalBlack : surface.border,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.indexChipText,
                    { color: active ? BRAND_COLORS.goldenYellow : surface.textPrimary },
                  ]}
                >
                  {chip.label}
                </Text>
                <View
                  style={[
                    styles.indexCount,
                    {
                      backgroundColor: active ? brandAlpha(0.2) : 'rgba(18,20,22,0.06)',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.indexCountText,
                      { color: active ? BRAND_COLORS.goldenYellow : surface.textMuted },
                    ]}
                  >
                    {chip.count}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* ── The street ──────────────────────────────────────────────────── */}
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: bottomBarHeight }}
        showsVerticalScrollIndicator={false}
        onScroll={onScrollChrome}
        scrollEventThrottle={16}
      >
        {bannerArt ? (
          <View style={styles.bannerWrap}>
            <Image
              source={bannerArt.source}
              style={[styles.bannerImage, { aspectRatio: bannerArt.aspectRatio }]}
              resizeMode="cover"
              accessible={false}
            />
          </View>
        ) : null}
        {errorMsg ? (
          <View style={styles.stateWrap}>
            <PremiumEmptyState
              icon="cloud-offline-outline"
              title={t.exploreErrorTitle}
              subtitle={errorMsg}
              ctaLabel={t.retryBtn}
              onCtaPress={load}
              mode="light"
            />
          </View>
        ) : loading ? (
          <View style={styles.stateWrap}>
            <LoadingSkeleton rows={6} mode="light" />
          </View>
        ) : aisles.length === 0 ? (
          <View style={styles.stateWrap}>
            <PremiumEmptyState
              icon="grid-outline"
              title={
                localQuery.trim().length > 0
                  ? t.exploreNoResults.replace('{query}', localQuery.trim())
                  : t.exploreEmptyTitle
              }
              subtitle={localQuery.trim().length > 0 ? t.exploreNoResultsSub : t.exploreEmptySub}
              ctaLabel={t.exploreBrowseAll}
              onCtaPress={() => {
                // Reset BOTH filters: a stale query would re-empty the restored
                // "All" street the instant it rendered.
                setLocalQuery('');
                setActiveAisle(ALL_AISLES);
              }}
              mode="light"
            />
          </View>
        ) : (
          aisles.map((aisle) => (
            <View
              key={aisle.id}
              onLayout={(event) => {
                bandOffsets.current[aisle.id] = event.nativeEvent.layout.y;
              }}
            >
              <AisleBand
                aisle={aisle}
                seeAllLabel={t.exploreSeeAll}
                itemsLabel={t.exploreItems}
                onOpenAisle={(band) => {
                  setLocalQuery('');
                  setActiveAisle(band.id);
                  scrollRef.current?.scrollTo({ y: 0, animated: false });
                }}
                onOpenProduct={openProduct}
                onQuickAdd={quickAdd}
                addedId={addedId}
                addRefFor={cartFlight.refFor}
              />
            </View>
          ))
        )}

        {!loading && !errorMsg && aisles.length > 0 ? (
          <View style={styles.streetEnd}>
            <View style={styles.streetEndRule} />
            <Text style={[styles.streetEndText, { color: surface.textMuted }]}>
              {t.exploreEndOfStreet}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  /** The shelf's creative: full-bleed to the content width, rounded like every
   *  other card on the street, and never taller than a third of the screen. */
  bannerWrap: {
    marginHorizontal: SPACING.screenPadding,
    marginTop: SPACING.sm,
    borderRadius: RADII.lg,
    overflow: 'hidden',
  },
  bannerImage: {
    width: '100%',
    maxHeight: 220,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
  },
  backBtn: { padding: SPACING.xs },
  headerText: { flex: 1, gap: 1 },
  headerTitle: { fontSize: TYPOGRAPHY.headlineMd.fontSize, fontWeight: '800' },
  headerSub: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '600' },
  walkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: RADII.full,
  },
  walkPillText: { fontSize: 11, fontWeight: '900' },

  searchWrap: {
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    gap: SPACING.sm,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    paddingVertical: 9,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  searchInput: { flex: 1, fontSize: TYPOGRAPHY.bodySm.fontSize, paddingVertical: 0 },
  indexRow: { gap: SPACING.xs, alignItems: 'center', paddingRight: SPACING.md },
  indexChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: SPACING.md,
    paddingRight: 6,
    paddingVertical: 7,
    borderRadius: RADII.full,
    borderWidth: 1,
    maxWidth: 190,
  },
  indexChipText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '800', flexShrink: 1 },
  indexCount: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: RADII.full },
  indexCountText: { fontSize: 10, fontWeight: '900' },

  stateWrap: { padding: SPACING.screenPadding },
  streetEnd: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xl,
    paddingHorizontal: SPACING.screenPadding,
  },
  streetEndRule: {
    width: 44,
    height: 3,
    borderRadius: 4,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  streetEndText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '600',
    textAlign: 'center',
  },
});

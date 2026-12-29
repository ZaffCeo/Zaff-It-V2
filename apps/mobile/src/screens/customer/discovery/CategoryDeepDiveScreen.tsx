/**
 * Explore & Category Listing — Screen 2 (ZAFF-IT v2.0).
 *
 * Implements:
 * - Warm cream top header: Back arrow, bold category title, Search toggle icon,
 *   and Mint pill `Veg Only` toggle switch.
 * - Horizontal filter pill bar (`Sort ⌄`, `Price ⌄`, `Offers`, `Nearby`, `Top Rated`)
 *   plus removable active filter chips (`Under ₹250 ×`, `25 Min ×`).
 * - Aisle chips when browsing categories + 2-column v2.0 `ProductCard` grid synced
 *   directly to the shared cart store (`+ Add` morphing into `− qty +` stepper)
 *   with a `"Compare 3 Shops"` micro-badge on the top-left card.
 */
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, Switch, useWindowDimensions, View } from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BRAND_COLORS, pickProductArt, SURFACE_CREAM, TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import { useAppStore, type CartItem } from '@/store/useAppStore';
import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { LoadingSkeleton } from '@/components/StateViews';
import { PremiumEmptyState } from '@/components/EdgeStates';
import { useAutoHideBar } from '@/core/navigation/useAutoHideBar';
import { useCartFlight } from '@/core/cart/useCartFlight';
import { useBottomBarHeight } from '@/core/navigation/useDockHeight';
import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import { useWishlist } from '@/features/catalogue/wishlistStore';
import { bannerForWidth, categoryBannerFor } from '@/features/catalogue/categoryBanners';
import { FALLBACK_PRODUCTS } from '@/features/home/homeData';
import { ProductCard } from '@/features/home/components/ProductCard';
import { DietMark } from '@/features/catalogue/components/DietMark';
import { INK_ON_DARK } from '@/core/navigation/docks/dockTheme';
import { styles } from './categoryDeepDiveStyles';
import type { CustomerStackParamList } from '@/navigation/types';
import type { ProductDetailInput } from '@/screens/customer/discovery/ProductDetailScreen';
import {
  ALL_AISLES,
  buildAisleIndex,
  buildAisles,
  mergeStoreOffers,
  orderAisleItems,
  type AisleRow,
} from '@/screens/customer/discovery/exploreAisles';

type SortMode = 'featured' | 'price_low' | 'discount';
type DiveData = { rows: AisleRow[]; offlineFallback: boolean };

function rowToCatalogueProduct(row: AisleRow): CatalogueProduct {
  return {
    product_id: row.product_id,
    store_id: row.store_id,
    store_name: row.store_name,
    name: row.name,
    category_name: row.category_name,
    mrp_paise: row.mrp_paise,
    selling_price_paise: row.selling_price_paise,
    available_to_sell: row.available_to_sell,
    unit_label: row.unit_label,
    eta_min_minutes: 25,
    eta_max_minutes: 30,
    image_url: row.image_url,
    brand: row.brand,
    dietary: row.dietary ?? null,
  };
}

export const CategoryDeepDiveScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const route = useRoute<{
    key: string;
    name: 'CategoryDeepDive';
    params?: { category?: string };
  }>();

  const surface = SURFACE_CREAM;
  const cartItems = useAppStore((s) => s.cartItems);
  const addToCart = useAppStore((s) => s.addToCart);
  const updateItemQuantity = useAppStore((s) => s.updateItemQuantity);
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const cartFlight = useCartFlight();
  const onScrollChrome = useAutoHideBar();
  const bottomBarHeight = useBottomBarHeight();

  const arrivalCategory = (route.params?.category ?? '').trim().toLowerCase();
  const [activeAisle, setActiveAisle] = useState<string>(arrivalCategory || ALL_AISLES);
  const [localQuery, setLocalQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [vegOnly, setVegOnly] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>('featured');
  const [under250, setUnder250] = useState(false);
  const [fast25, setFast25] = useState(false);
  const [offersOnly, setOffersOnly] = useState(false);
  const [topRatedOnly, setTopRatedOnly] = useState(false);
  const { wishlistIds, toggleWishlist } = useWishlist();

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const fallbackRows = useMemo<AisleRow[]>(
    () =>
      FALLBACK_PRODUCTS.map((p) => ({
        product_id: p.product_id,
        store_id: p.store_id,
        store_name: p.store_name,
        name: p.name,
        brand: p.brand ?? null,
        category_name: p.category_name,
        image_url: p.image_url ?? null,
        unit_label: p.unit_label,
        mrp_paise: p.mrp_paise,
        selling_price_paise: p.selling_price_paise,
        available_to_sell: p.available_to_sell,
        dietary: p.dietary ?? null,
        eta_min_minutes: p.eta_min_minutes,
        eta_max_minutes: p.eta_max_minutes,
        shop_count: 1,
      })),
    [],
  );

  const dive = useAsyncData<DiveData>({
    initial: { rows: [], offlineFallback: false },
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) {
        return { rows: mergeStoreOffers(fallbackRows), offlineFallback: true };
      }

      const { data: storesData } = await supabase
        .from('stores')
        .select('id, name, is_open, prep_time_minutes')
        .eq('is_active', true)
        .order('is_open', { ascending: false })
        .order('created_at', { ascending: true })
        .limit(8);

      const activeStores = (storesData ?? []) as Array<{
        id: string;
        name: string;
        is_open: boolean;
        prep_time_minutes: number | null;
      }>;
      if (activeStores.length === 0) {
        return { rows: mergeStoreOffers(fallbackRows), offlineFallback: true };
      }

      const settled = await Promise.allSettled(
        activeStores.map(async (store) => {
          const { data: rpcData } = await supabase
            .rpc('get_store_catalogue', {
              p_store_id: store.id,
              p_category_id: null,
              p_search: arrivalCategory.length > 0 ? arrivalCategory : null,
              p_limit: 60,
              p_offset: 0,
            })
            .throwOnError();
          const prep = typeof store.prep_time_minutes === 'number' ? store.prep_time_minutes : 10;
          const etaMin = Math.round(prep) + 15;
          const etaMax = etaMin + 5;
          return ((rpcData ?? []) as Array<Record<string, unknown>>).map((row) => ({
            product_id: String(row.product_id),
            store_id: store.id,
            store_name: store.name,
            name: String(row.name),
            brand: typeof row.brand === 'string' ? row.brand : null,
            image_url:
              typeof row.image_url === 'string' && row.image_url.length > 0 ? row.image_url : null,
            category_name: String(row.category_name ?? ''),
            unit_label: String(row.unit_label ?? '1 unit'),
            mrp_paise: Math.trunc(Number(row.mrp_paise ?? 0)),
            selling_price_paise: Math.trunc(Number(row.selling_price_paise ?? 0)),
            available_to_sell: Math.trunc(Number(row.available_to_sell ?? 0)),
            dietary:
              row.dietary === 'veg' || row.dietary === 'non_veg' || row.dietary === 'egg'
                ? row.dietary
                : null,
            eta_min_minutes: etaMin,
            eta_max_minutes: etaMax,
          })) satisfies AisleRow[];
        }),
      );

      const fulfilledRows: AisleRow[] = [];
      let rejectedErr: unknown = null;
      for (const entry of settled) {
        if (entry.status === 'fulfilled') fulfilledRows.push(...entry.value);
        else if (!rejectedErr) rejectedErr = entry.reason;
      }
      if (fulfilledRows.length === 0 && rejectedErr) {
        throw rejectedErr instanceof Error ? rejectedErr : new Error('Failed to load catalogue');
      }

      return {
        offlineFallback: false,
        rows: mergeStoreOffers(fulfilledRows),
      };
    }, [fallbackRows, arrivalCategory]),
  });

  const { rows, offlineFallback } = dive.data;
  const loading = dive.loading;
  const errorMsg = dive.error;
  const load = dive.reload;

  const query = useMemo(
    () => ({
      category: activeAisle === ALL_AISLES ? ALL_AISLES : activeAisle,
      search: localQuery,
    }),
    [activeAisle, localQuery],
  );

  const aisles = useMemo(() => buildAisles(rows, query), [rows, query]);
  const allAisleIndex = useMemo(
    () => buildAisleIndex(buildAisles(rows, { category: ALL_AISLES, search: '' })),
    [rows],
  );

  const filteredProducts = useMemo(() => {
    const base = orderAisleItems(aisles.flatMap((a) => a.items)).filter((row) => {
      if (vegOnly && (row.dietary === 'non_veg' || row.dietary === 'egg')) return false;
      if (under250 && row.selling_price_paise > 25000) return false;
      if (fast25 && (row.eta_min_minutes ?? 25) > 25) return false;
      if (offersOnly && row.mrp_paise <= row.selling_price_paise) return false;
      if (topRatedOnly && row.available_to_sell <= 0) return false;
      return true;
    });

    if (sortMode === 'price_low') {
      return [...base].sort((a, b) => a.selling_price_paise - b.selling_price_paise);
    }
    if (sortMode === 'discount') {
      return [...base].sort((a, b) => {
        const da = a.mrp_paise > 0 ? (a.mrp_paise - a.selling_price_paise) / a.mrp_paise : 0;
        const db = b.mrp_paise > 0 ? (b.mrp_paise - b.selling_price_paise) / b.mrp_paise : 0;
        return db - da;
      });
    }
    if (topRatedOnly) {
      return [...base].sort((a, b) => b.available_to_sell - a.available_to_sell);
    }
    return base;
  }, [aisles, fast25, offersOnly, sortMode, topRatedOnly, under250, vegOnly]);

  const productRows = useMemo(() => {
    const pairs: Array<[CatalogueProduct, CatalogueProduct | null]> = [];
    for (let i = 0; i < filteredProducts.length; i += 2) {
      pairs.push([
        rowToCatalogueProduct(filteredProducts[i]),
        filteredProducts[i + 1] ? rowToCatalogueProduct(filteredProducts[i + 1]) : null,
      ]);
    }
    return pairs;
  }, [filteredProducts]);

  const cartQtyById = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cartItems) map.set(item.productId, item.quantity);
    return map;
  }, [cartItems]);

  const shopCountById = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of filteredProducts) map.set(row.product_id, row.shop_count ?? 1);
    return map;
  }, [filteredProducts]);

  const handleAddProduct = (item: CatalogueProduct) => {
    const payload: Omit<CartItem, 'quantity'> = {
      productId: item.product_id,
      storeId: item.store_id,
      storeName: item.store_name,
      name: item.name,
      unitLabel: item.unit_label,
      unitPricePaise: item.selling_price_paise,
      mrpPaise: item.mrp_paise,
      imageUrl: item.image_url ?? null,
    };
    addToCart(payload);
    cartFlight.launch({
      kind: 'add',
      productId: item.product_id,
      imageUri: item.image_url ?? null,
      glyph: pickProductArt(item.name),
    });
  };

  const openProduct = (item: CatalogueProduct) => {
    const payload: ProductDetailInput = {
      product_id: item.product_id,
      store_id: item.store_id,
      store_name: item.store_name,
      name: item.name,
      brand: item.brand ?? null,
      description: null,
      unit_label: item.unit_label,
      mrp_paise: item.mrp_paise,
      selling_price_paise: item.selling_price_paise,
      available_to_sell: item.available_to_sell,
      image_url: item.image_url ?? null,
      dietary: item.dietary ?? null,
    };
    navigation.navigate('ProductDetail', { productId: payload.product_id, product: payload });
  };

  const cycleSort = () => {
    setSortMode((prev) =>
      prev === 'featured' ? 'price_low' : prev === 'price_low' ? 'discount' : 'featured',
    );
  };

  const sortLabel =
    sortMode === 'price_low'
      ? t.cdSortLowest
      : sortMode === 'discount'
        ? t.cdSortDiscount
        : t.cdSortPill;

  const activeChips: Array<{ id: string; label: string; onRemove: () => void }> = [];
  if (under250) {
    activeChips.push({
      id: 'under250',
      label: t.cdChipUnder250,
      onRemove: () => setUnder250(false),
    });
  }
  if (fast25) {
    activeChips.push({
      id: 'fast25',
      label: t.cdChip25Min,
      onRemove: () => setFast25(false),
    });
  }
  if (offersOnly) {
    activeChips.push({
      id: 'offers',
      label: t.cdOffersPill,
      onRemove: () => setOffersOnly(false),
    });
  }

  const titleLabel = route.params?.category ?? t.exploreTitle;
  const { width: windowWidth } = useWindowDimensions();
  const banner = categoryBannerFor(route.params?.category);
  const bannerArt = banner ? bannerForWidth(banner, windowWidth) : null;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: surface.background }]}>
      {/* ── Top Bar: Back + Bold Title + Search Icon + Veg Only Mint Pill ──── */}
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        <Pressable
          onPress={() => {
            if (navigation.canGoBack()) navigation.goBack();
            else navigation.navigate('CustomerTabs' as never);
          }}
          hitSlop={TOUCH_TARGETS.hitSlopDefault}
          accessibilityRole="button"
          accessibilityLabel={t.a11yBack}
          style={styles.iconAction}
        >
          <Ionicons name="arrow-back" size={22} color={surface.textPrimary} />
        </Pressable>

        <Text style={[styles.headerTitle, { color: surface.textPrimary }]} numberOfLines={1}>
          {titleLabel}
        </Text>

        <Pressable
          onPress={() => setSearchOpen((prev) => !prev)}
          hitSlop={TOUCH_TARGETS.hitSlopDefault}
          accessibilityRole="button"
          accessibilityLabel={t.cdToggleSearchA11y}
          style={[
            styles.iconAction,
            searchOpen ? { backgroundColor: SURFACE_CREAM.heroTop } : undefined,
          ]}
        >
          <Ionicons name="search" size={20} color={surface.textPrimary} />
        </Pressable>

        <View style={styles.vegPill}>
          <DietMark dietary="veg" size={11} />
          <Text style={styles.vegPillText} numberOfLines={1}>
            {t.cdVegOnly}
          </Text>
          <Switch
            value={vegOnly}
            onValueChange={setVegOnly}
            trackColor={{ false: WARM.sandBorder, true: WARM.mintInk }}
            thumbColor={BRAND_COLORS.pureWhite}
            accessibilityLabel={t.cdToggleVegA11y}
          />
        </View>
      </View>

      {/* ── Collapsible Search + Horizontal Filter Pills + Active Chips ────── */}
      <View style={[styles.controlsWrap, { borderBottomColor: surface.border }]}>
        {searchOpen || localQuery.length > 0 ? (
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
              autoFocus={searchOpen}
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
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          <Pressable
            onPress={cycleSort}
            hitSlop={TOUCH_TARGETS.hitSlopDefault}
            accessibilityRole="button"
            accessibilityLabel={sortLabel}
            style={[
              styles.filterPill,
              sortMode !== 'featured' ? styles.filterPillActive : styles.filterPillIdle,
            ]}
          >
            <Text
              style={[
                styles.filterPillText,
                { color: sortMode !== 'featured' ? INK_ON_DARK : surface.textPrimary },
              ]}
            >
              {sortLabel}
            </Text>
            <Ionicons
              name="chevron-down"
              size={14}
              color={sortMode !== 'featured' ? INK_ON_DARK : surface.textSecondary}
            />
          </Pressable>

          <Pressable
            onPress={() => setUnder250((v) => !v)}
            hitSlop={TOUCH_TARGETS.hitSlopDefault}
            accessibilityRole="button"
            accessibilityLabel={t.cdPricePill}
            accessibilityState={{ selected: under250 }}
            style={[styles.filterPill, under250 ? styles.filterPillActive : styles.filterPillIdle]}
          >
            <Text
              style={[
                styles.filterPillText,
                { color: under250 ? INK_ON_DARK : surface.textPrimary },
              ]}
            >
              {t.cdPricePill}
            </Text>
            <Ionicons
              name="chevron-down"
              size={14}
              color={under250 ? INK_ON_DARK : surface.textSecondary}
            />
          </Pressable>

          <Pressable
            onPress={() => setOffersOnly((v) => !v)}
            hitSlop={TOUCH_TARGETS.hitSlopDefault}
            accessibilityRole="button"
            accessibilityLabel={t.cdOffersPill}
            accessibilityState={{ selected: offersOnly }}
            style={[
              styles.filterPill,
              offersOnly ? styles.filterPillActive : styles.filterPillIdle,
            ]}
          >
            <Text
              style={[
                styles.filterPillText,
                { color: offersOnly ? INK_ON_DARK : surface.textPrimary },
              ]}
            >
              {t.cdOffersPill}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setFast25((v) => !v)}
            hitSlop={TOUCH_TARGETS.hitSlopDefault}
            accessibilityRole="button"
            accessibilityLabel={t.cdNearbyPill}
            accessibilityState={{ selected: fast25 }}
            style={[styles.filterPill, fast25 ? styles.filterPillActive : styles.filterPillIdle]}
          >
            <Text
              style={[styles.filterPillText, { color: fast25 ? INK_ON_DARK : surface.textPrimary }]}
            >
              {t.cdNearbyPill}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setTopRatedOnly((v) => !v)}
            hitSlop={TOUCH_TARGETS.hitSlopDefault}
            accessibilityRole="button"
            accessibilityLabel={t.cdTopRatedPill}
            accessibilityState={{ selected: topRatedOnly }}
            style={[
              styles.filterPill,
              topRatedOnly ? styles.filterPillActive : styles.filterPillIdle,
            ]}
          >
            <Text
              style={[
                styles.filterPillText,
                { color: topRatedOnly ? INK_ON_DARK : surface.textPrimary },
              ]}
            >
              {t.cdTopRatedPill}
            </Text>
          </Pressable>
        </ScrollView>

        {activeChips.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.activeChipRow}
          >
            {activeChips.map((chip) => (
              <Pressable
                key={chip.id}
                onPress={chip.onRemove}
                hitSlop={TOUCH_TARGETS.hitSlopDefault}
                accessibilityRole="button"
                accessibilityLabel={t.cdRemoveChipA11y.replace('{label}', chip.label)}
                style={styles.activeChip}
              >
                <Text style={styles.activeChipText}>{chip.label}</Text>
                <Ionicons name="close" size={14} color={surface.textPrimary} />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        {allAisleIndex.length > 2 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.indexRow}
          >
            {allAisleIndex.map((chip) => {
              const active = activeAisle === chip.id;
              return (
                <Pressable
                  key={chip.id}
                  onPress={() => {
                    if (localQuery.length > 0) setLocalQuery('');
                    setActiveAisle(chip.id);
                    scrollRef.current?.scrollTo({ y: 0, animated: false });
                  }}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={t.exploreAisleChip
                    .replace('{name}', chip.label)
                    .replace('{count}', String(chip.count))}
                  accessibilityState={{ selected: active }}
                  style={[styles.indexChip, active ? styles.indexChipActive : styles.indexChipIdle]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.indexChipText,
                      { color: active ? BRAND_COLORS.pureWhite : surface.textPrimary },
                    ]}
                  >
                    {chip.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
      </View>

      {/* ── Main Content: 2-Column Product Grid ───────────────────────────── */}
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.gridScroll, { paddingBottom: bottomBarHeight + 16 }]}
        showsVerticalScrollIndicator={false}
        onScroll={onScrollChrome}
        scrollEventThrottle={16}
      >
        {offlineFallback && !loading ? (
          <View style={styles.offlineBanner}>
            <Ionicons name="cloud-offline-outline" size={15} color={surface.textSecondary} />
            <Text style={[styles.offlineText, { color: surface.textSecondary }]} numberOfLines={1}>
              {t.cdOfflineBanner}
            </Text>
          </View>
        ) : null}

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
        ) : productRows.length === 0 ? (
          <View style={styles.stateWrap}>
            <PremiumEmptyState
              icon="grid-outline"
              title={
                localQuery.trim().length > 0
                  ? t.exploreNoResults.replace('{query}', localQuery.trim())
                  : t.exploreEmptyTitle
              }
              subtitle={localQuery.trim().length > 0 ? t.exploreNoResultsSub : t.exploreEmptySub}
              ctaLabel={t.cdResetFilters}
              onCtaPress={() => {
                setLocalQuery('');
                setActiveAisle(ALL_AISLES);
                setUnder250(false);
                setOffersOnly(false);
                setTopRatedOnly(false);
                setSortMode('featured');
              }}
              mode="light"
            />
          </View>
        ) : (
          <View style={styles.gridWrap}>
            {productRows.map(([left, right]) => {
              const leftQty = cartQtyById.get(left.product_id);
              const rightQty = right ? cartQtyById.get(right.product_id) : undefined;
              const leftShops = shopCountById.get(left.product_id) ?? 1;
              const rightShops = right ? (shopCountById.get(right.product_id) ?? 1) : 1;
              return (
                <View
                  key={`${left.product_id}-${right?.product_id ?? 'solo'}`}
                  style={styles.gridRow}
                >
                  <ProductCard
                    item={left}
                    inCart={leftQty !== undefined ? { quantity: leftQty } : undefined}
                    isWishlisted={Boolean(wishlistIds[left.product_id])}
                    onToggleWishlist={toggleWishlist}
                    onAdd={handleAddProduct}
                    onChangeQuantity={updateItemQuantity}
                    onOpenDetail={openProduct}
                    cartFlight={cartFlight}
                    t={t}
                    surface={surface}
                    compareLabel={
                      leftShops > 1
                        ? translateTemplate(t.cdCompareNShops, language, { n: String(leftShops) })
                        : null
                    }
                  />
                  {right ? (
                    <ProductCard
                      item={right}
                      inCart={rightQty !== undefined ? { quantity: rightQty } : undefined}
                      isWishlisted={Boolean(wishlistIds[right.product_id])}
                      onToggleWishlist={toggleWishlist}
                      onAdd={handleAddProduct}
                      onChangeQuantity={updateItemQuantity}
                      onOpenDetail={openProduct}
                      cartFlight={cartFlight}
                      t={t}
                      surface={surface}
                      compareLabel={
                        rightShops > 1
                          ? translateTemplate(t.cdCompareNShops, language, {
                              n: String(rightShops),
                            })
                          : null
                      }
                    />
                  ) : (
                    <View style={styles.gridSpacer} />
                  )}
                </View>
              );
            })}
          </View>
        )}

        {!loading && !errorMsg && productRows.length > 0 ? (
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

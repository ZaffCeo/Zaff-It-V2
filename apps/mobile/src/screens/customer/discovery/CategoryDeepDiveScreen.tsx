import React, { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image as ExpoImage } from 'expo-image';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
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
import type { CustomerStackParamList } from '@/navigation/types';
import type { ProductDetailInput } from '@/screens/customer/discovery/ProductDetailScreen';
import { formatPaise } from '@zaff-it/shared/money';

type DbCategory = { id: string; name: string };

type CatalogueRow = {
  product_id: string;
  store_id: string;
  store_name: string;
  name: string;
  brand: string | null;
  image_url: string | null;
  category_name: string;
  category_id: string;
  unit_label: string;
  mrp_paise: number;
  selling_price_paise: number;
  available_to_sell: number;
};

type SortMode = 'suggested' | 'price_up' | 'price_down';

export const CategoryDeepDiveScreen: React.FC = () => {
  const navigation =
    useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const route = useRoute<{
    key: string;
    name: 'CategoryDeepDive';
    params?: { category?: string };
  }>();

  // W29 P3: explore is a customer surface → founder-reference cream language
  const surface = SURFACE_CREAM;
  const addToCart = useAppStore((s) => s.addToCart);
  /*
   * The flight. Measured from the button that was pressed (not from the card and
   * not from a fixed point), so the token leaves from the control the user
   * actually touched — which is the whole difference between "the item moved" and
   * "an animation played".
   */
  const cartFlight = useCartFlight();
  /** Bottom bar hides on forward scroll, returns on back-scroll. */
  const onScrollChrome = useAutoHideBar();
  /* The dock floats over the page, so the scroll content must clear it. */
  const bottomBarHeight = useBottomBarHeight();

  const [selected, setSelected] = useState<string>(route.params?.category ?? 'All');

  const [localQuery, setLocalQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('suggested');
  const [addedId, setAddedId] = useState<string | null>(null);

  /**
   * Catalogue + category chips come from three reads that only make sense
   * together, so they load as one payload: chips without rows and rows without
   * chips are both half a screen.
   */
  type DiveData = { categories: DbCategory[]; rows: CatalogueRow[] };

  const dive = useAsyncData<DiveData>({
    initial: { categories: [], rows: [] },
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) {
        throw new Error('Backend unavailable. Please check your internet connection.');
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
        // AUDIT H17: stores has no eta_* columns — select real ones; Kwick
        // 25-30 window is applied at mapping below.
        .select('id, name, is_open, prep_time_minutes')
        .eq('is_active', true)
        .order('created_at', { ascending: true })
        .limit(1);

      const primaryStore = (storesData ?? [])[0] as
        | {
            id: string;
            name: string;
            is_open: boolean;
            prep_time_minutes: number | null;
          }
        | undefined;
      // No store onboarded yet: chips still render, the grid stays empty.
      if (!primaryStore) return { categories, rows: [] };

      const matchedCat = categories.find(
        (c) => c.name.toLowerCase() === (route.params?.category ?? '').toLowerCase(),
      );

      const { data: rpcData } = await supabase
        .rpc('get_store_catalogue', {
          p_store_id: primaryStore.id,
          p_category_id: matchedCat?.id ?? null,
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
          image_url: typeof row.image_url === 'string' && row.image_url.length > 0 ? row.image_url : null,
          category_name: String(row.category_name ?? ''),
          category_id: String(row.category_id ?? ''),
          unit_label: String(row.unit_label ?? '1 unit'),
          mrp_paise: Math.trunc(Number(row.mrp_paise ?? 0)),
          selling_price_paise: Math.trunc(Number(row.selling_price_paise ?? 0)),
          available_to_sell: Math.trunc(Number(row.available_to_sell ?? 0)),
        })),
      };
    }, [route.params?.category]),
  });
  const categories = dive.data.categories;
  const rows = dive.data.rows;
  const loading = dive.loading;
  const errorMsg = dive.error;
  const load = dive.reload;

  const visibleRows = useMemo(() => {
    let list = rows;
    if (selected !== 'All') {
      list = list.filter(
        (r) =>
          r.category_name.toLowerCase().includes(selected.toLowerCase()) ||
          selected.toLowerCase().includes(r.category_name.toLowerCase()),
      );
    }
    const q = localQuery.trim().toLowerCase();
    if (q.length > 0) {
      list = list.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          (r.brand ?? '').toLowerCase().includes(q),
      );
    }
    if (sortMode === 'price_up') list = [...list].sort((a, b) => a.selling_price_paise - b.selling_price_paise);
    if (sortMode === 'price_down') list = [...list].sort((a, b) => b.selling_price_paise - a.selling_price_paise);
    return list;
  }, [rows, selected, localQuery, sortMode]);

  const quickAdd = (row: CatalogueRow) => {
    const payload: Omit<CartItem, 'quantity'> = {
      productId: row.product_id,
      storeId: row.store_id,
      storeName: row.store_name,
      name: row.name,
      unitLabel: row.unit_label,
      unitPricePaise: row.selling_price_paise,
      mrpPaise: row.mrp_paise,
      // Carried through for the pill's thumbnail — see CustomerHomeScreen.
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

  const openProduct = (row: CatalogueRow) => {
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

  const formatPrice = (paise: number) =>
    formatPaise(paise);

  const sortChips: Array<{ id: SortMode; label: string }> = [
    { id: 'suggested', label: '✨ Suggested' },
    { id: 'price_up', label: '₹ Price ↑' },
    { id: 'price_down', label: '₹ Price ↓' },
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: surface.background }]}>
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        {navigation.canGoBack() ? (
          <Pressable
            onPress={() => {
              if (navigation.canGoBack()) navigation.goBack();
            }}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={styles.backBtn}
          >
            <Ionicons name="arrow-back" size={22} color={surface.textPrimary} />
          </Pressable>
        ) : null}
        <Text style={[styles.headerTitle, { color: surface.textPrimary }]}>
          {route.params?.category ?? 'Explore'}
        </Text>
      </View>

      <View style={[styles.filterBar, { borderBottomColor: surface.border }]}>
        <View
          style={[styles.miniSearch, { backgroundColor: surface.surface1, borderColor: surface.border }]}
        >
          <Ionicons name="search" size={15} color={surface.textSecondary} />
          <TextInput
            value={localQuery}
            onChangeText={setLocalQuery}
            placeholder="Search this list…"
            placeholderTextColor={surface.textMuted}
            style={[styles.miniSearchInput, { color: surface.textPrimary }]}
          />
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sortRow}
        >
          {sortChips.map((chip) => {
            const active = sortMode === chip.id;
            return (
              <Pressable
                key={chip.id}
                onPress={() => setSortMode(chip.id)}
                style={[
                  styles.sortChip,
                  {
                    backgroundColor: active ? BRAND_COLORS.goldenYellow : surface.surface1,
                    borderColor: active ? BRAND_COLORS.goldenYellow : surface.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.sortChipText,
                    { color: active ? BRAND_COLORS.charcoalBlack : surface.textPrimary },
                  ]}
                >
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Stitch layout: left category rail + right listing */}
      <View style={styles.contentRow}>
        <View style={[styles.catRail, { borderRightColor: surface.border }]}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.catRailContent}>
            {['All', ...categories.map((c) => c.name)].map((name) => {
              const active = selected === name;
              return (
                <Pressable
                  key={name}
                  onPress={() => setSelected(active ? 'All' : name)}
                  accessibilityRole="button"
                  accessibilityLabel={`Category ${name}`}
                  style={[
                    styles.catRailItem,
                    {
                      backgroundColor: active ? BRAND_COLORS.goldenYellow : 'transparent',
                      borderColor: active ? BRAND_COLORS.goldenYellow : surface.border,
                    },
                  ]}
                >
                  <Text
                    numberOfLines={2}
                    style={[
                      styles.catRailText,
                      { color: active ? BRAND_COLORS.charcoalBlack : surface.textPrimary },
                    ]}
                  >
                    {name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
        <View style={styles.listCol}>
        {errorMsg ? (
        <PremiumEmptyState
          icon="cloud-offline-outline"
          title="Could not load the catalogue"
          subtitle={errorMsg}
          ctaLabel="Try again"
          onCtaPress={load}
          mode="light"
        />
      ) : null}

      <ScrollView
        contentContainerStyle={[styles.gridWrap, { paddingBottom: bottomBarHeight }]}
        showsVerticalScrollIndicator={false}
        onScroll={onScrollChrome}
        scrollEventThrottle={16}
      >
        {loading ? (
          <LoadingSkeleton rows={6} mode="light" />
        ) : visibleRows.length === 0 ? (
          <PremiumEmptyState
            icon="grid-outline"
            title={localQuery.trim().length > 0 ? `"${localQuery.trim()}" returned no results` : 'Nothing in this category yet'}
            subtitle={
              localQuery.trim().length > 0
                ? 'Try different keywords or browse another category.'
                : 'Makrana merchants will add items soon. Browse another category until then.'
            }
            ctaLabel="Browse categories"
            onCtaPress={() => {
              // reset BOTH filters: a stale localQuery would instantly
              // re-filter the restored "All" view back to empty (CR r1)
              setLocalQuery('');
              setSelected('All');
            }}
            mode="light"
          />
        ) : (
          <View style={styles.grid}>
            {visibleRows.map((row) => {
              const off =
                row.mrp_paise > row.selling_price_paise
                  ? Math.round(((row.mrp_paise - row.selling_price_paise) / row.mrp_paise) * 100)
                  : 0;
              const justAdded = addedId === row.product_id;
              return (
                <View
                  key={`${row.product_id}-${row.store_id}`}
                  style={[styles.card, { backgroundColor: surface.surface1, borderColor: surface.border }]}
                >
                  <Pressable onPress={() => openProduct(row)}>
                    <ExpoImage
                      source={
                        row.image_url
                          ? { uri: row.image_url }
                          : { uri: pickProductArt(row.name) }
                      }
                      style={[
                        styles.cardImage,
                        row.available_to_sell <= 0 ? { opacity: 0.45 } : null,
                      ]}
                      contentFit="contain"
                      transition={120}
                      recyclingKey={row.product_id}
                    />
                    {off > 0 && (
                      <View style={styles.offPill}>
                        <Text style={styles.offText}>{off}% OFF</Text>
                      </View>
                    )}
                    {row.available_to_sell > 0 && row.available_to_sell <= 3 && (
                      <View style={styles.lowStockPill}>
                        <Text style={styles.lowStockText}>
                          Only {row.available_to_sell} left
                        </Text>
                      </View>
                    )}
                    {row.available_to_sell <= 0 && (
                      <View style={styles.oosOverlay}>
                        <Text style={styles.oosText}>Stock khatam</Text>
                      </View>
                    )}
                  </Pressable>
                  <Pressable
                    onPress={() => openProduct(row)}
                    style={styles.cardBody}
                  >
                    <Text numberOfLines={2} style={[styles.cardName, { color: surface.textPrimary }]}>
                      {row.name}
                    </Text>
                    <Text style={[styles.cardUnit, { color: surface.textSecondary }]}>
                      {row.unit_label}
                    </Text>
                    <View style={styles.metaChips}>
                      <Pressable
                        onPress={() =>
                          navigation.navigate('StoreDetail', {
                            storeId: row.store_id,
                            storeName: row.store_name,
                          })
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`Browse ${row.store_name}`}
                        style={styles.metaStoreBtn}
                      >
                        <Text style={[styles.metaStore, { color: surface.textMuted }]} numberOfLines={1}>
                          🏪 {row.store_name}
                        </Text>
                      </Pressable>
                      <View style={styles.etaChip}>
                        <Ionicons name="time-outline" size={10} color={BRAND_COLORS.electricGreen} />
                        <Text style={styles.etaText}>25–30 min</Text>
                      </View>
                    </View>
                    <View style={styles.priceRow}>
                      <Text style={[styles.cardPrice, { color: surface.textPrimary }]}>
                        {formatPrice(row.selling_price_paise)}
                      </Text>
                      {off > 0 && (
                        <Text style={[styles.cardMrp, { color: surface.textMuted }]}>
                          {formatPrice(row.mrp_paise)}
                        </Text>
                      )}
                    </View>
                  </Pressable>
                  <Pressable
                    ref={cartFlight.refFor(row.product_id)}
                    onPress={() => quickAdd(row)}
                    disabled={row.available_to_sell <= 0}
                    accessibilityRole="button"
                    accessibilityLabel={`Add ${row.name} to basket`}
                    style={[
                      styles.addBtn,
                      {
                        backgroundColor:
                          row.available_to_sell <= 0
                            ? surface.border
                            : justAdded
                              ? BRAND_COLORS.electricGreen
                              : BRAND_COLORS.goldenYellow,
                      },
                    ]}
                  >
                    <Ionicons
                      name={justAdded ? 'checkmark' : 'add'}
                      size={18}
                      color={BRAND_COLORS.charcoalBlack}
                    />
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
  },
  backBtn: { padding: SPACING.xs },
  headerTitle: { fontSize: TYPOGRAPHY.headlineMd.fontSize, fontWeight: '800' },
  filterBar: {
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    gap: SPACING.sm,
  },
  miniSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  miniSearchInput: { flex: 1, fontSize: TYPOGRAPHY.bodySm.fontSize, paddingVertical: 0 },
  sortRow: { gap: SPACING.xs, alignItems: 'center' },
  sortChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  sortChipText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '700' },
  contentRow: {
    flex: 1,
    flexDirection: 'row',
  },
  catRail: {
    width: 92,
    borderRightWidth: 1,
    backgroundColor: '#FBF8F1',
  },
  catRailContent: {
    padding: SPACING.sm,
    gap: SPACING.xs,
  },
  catRailItem: {
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: 8,
    paddingVertical: 9,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catRailText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '800',
    textAlign: 'center',
  },
  listCol: { flex: 1 },
  catChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  catChipText: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '700' },
  gridWrap: { padding: SPACING.screenPadding, paddingBottom: SPACING.xxl },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    justifyContent: 'space-between',
  },
  card: {
    width: '48.5%',
    borderRadius: RADII.lg,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: SPACING.xs,
  },
  cardImage: { width: '100%', height: 108, backgroundColor: BRAND_COLORS.pureWhite },
  offPill: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  offText: { fontSize: 10, fontWeight: '800', color: BRAND_COLORS.charcoalBlack },
  lowStockPill: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    backgroundColor: 'rgba(217,119,6,0.92)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  lowStockText: { fontSize: 10, fontWeight: '800', color: BRAND_COLORS.pureWhite },
  oosOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(18,20,22,0.72)',
    paddingVertical: 6,
    alignItems: 'center',
  },
  oosText: { fontSize: 10, fontWeight: '800', color: BRAND_COLORS.pureWhite, letterSpacing: 0.4 },
  metaChips: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  metaStoreBtn: { flexShrink: 1 },
  metaStore: { fontSize: TYPOGRAPHY.captionMin.fontSize, flex: 1 },
  etaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: 'rgba(12,131,31,0.10)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  etaText: { fontSize: 9, fontWeight: '800', color: BRAND_COLORS.electricGreen },
  cardBody: { padding: SPACING.sm, gap: 2 },
  cardName: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '700', lineHeight: 17 },
  cardUnit: { fontSize: TYPOGRAPHY.captionMin.fontSize },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardPrice: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '800' },
  cardMrp: { fontSize: TYPOGRAPHY.captionMin.fontSize, textDecorationLine: 'line-through' },
  addBtn: {
    marginHorizontal: SPACING.sm,
    marginBottom: SPACING.sm,
    paddingVertical: 8,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

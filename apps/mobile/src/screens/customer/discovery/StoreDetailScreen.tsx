/**
 * Store Detail — shop selection surface (Wave 29 P3).
 *
 * Lets the customer browse a dukan's full catalog: cream hero with honest
 * Open/Closed status (real stores.is_open), founder ETA window, real minimum
 * order, and the store's live catalog (get_store_catalogue RPC) with quick
 * add. Entry points: PDP "Available from Local Shops" (store name / See all),
 * CategoryDeepDive store attribution, UniversalSearch store attribution.
 *
 * Honesty: only real fields — Open/Closed from the store row, % OFF from real
 * mrp/price math, low-stock/OOS from live inventory. Cross-store adds use the
 * web-safe confirm Modal (Alert.alert no-op on react-native-web).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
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
  SURFACE_CREAM as D,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

import { useAppStore, type CartItem } from '@/store/useAppStore';
import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { LoadingSkeleton } from '@/components/StateViews';
import { PremiumEmptyState } from '@/components/EdgeStates';
import type { CustomerStackParamList } from '@/navigation/types';
import { formatPaise } from '@zaff-it/shared/money';

type CatalogueRow = {
  product_id: string;
  name: string;
  brand: string | null;
  image_url: string | null;
  category_name: string;
  unit_label: string;
  mrp_paise: number;
  selling_price_paise: number;
  available_to_sell: number;
};

type StoreMeta = {
  id: string;
  name: string;
  city: string | null;
  is_open: boolean;
  min_order_paise: number | null;
};

type SortMode = 'suggested' | 'price_up' | 'price_down';

const formatPrice = (paise: number) =>
  formatPaise(paise);

export const StoreDetailScreen: React.FC = () => {
  const navigation =
    useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const route = useRoute<{
    key: string;
    name: 'StoreDetail';
    params?: { storeId?: string; storeName?: string };
  }>();
  const storeId = route.params?.storeId ?? '';
  const storeNameParam = route.params?.storeName ?? 'Dukan';

  const addToCart = useAppStore((s) => s.addToCart);
  const replaceCartWithItem = useAppStore((s) => s.replaceCartWithItem);
  const cartStoreName = useAppStore((s) => s.cartStoreName);

  const [store, setStore] = useState<StoreMeta | null>(null);
  const [rows, setRows] = useState<CatalogueRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [localQuery, setLocalQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('suggested');
  const [addedId, setAddedId] = useState<string | null>(null);
  // cross-store add confirm (web-safe Modal)
  const [replaceConfirm, setReplaceConfirm] = useState<{
    payload: Omit<CartItem, 'quantity'>;
  } | null>(null);
  // request identity: a superseded fetch never writes stale rows
  const fetchSeqRef = useRef(0);

  const load = useCallback(async () => {
    if (!storeId || !isSupabaseConfigured()) {
      setErrorMsg('Could not load store details. Please check your internet connection.');
      setLoading(false);
      return;
    }
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setErrorMsg(null);
    try {
      const { data: storeRows, error: storeErr } = await supabase
        .from('stores')
        .select('id, name, city, is_open, min_order_paise')
        .eq('id', storeId)
        .limit(1);
      if (seq !== fetchSeqRef.current) return;
      const storeRow = (storeRows ?? [])[0] as StoreMeta | undefined;
      if (storeErr) {
        setErrorMsg(storeErr.message);
        return;
      }
      if (!storeRow) {
        setErrorMsg('This store is not available right now.');
        return;
      }
      setStore(storeRow);

      const { data: rpcData, error: rpcErr } = await supabase.rpc(
        'get_store_catalogue',
        {
          p_store_id: storeId,
          p_category_id: null,
          p_search: null,
          p_limit: 60,
          p_offset: 0,
        },
      );
      if (seq !== fetchSeqRef.current) return;
      if (rpcErr) {
        setErrorMsg(rpcErr.message);
        return;
      }
      setRows(
        ((rpcData ?? []) as Array<Record<string, unknown>>).map((row) => ({
          product_id: String(row.product_id),
          name: String(row.name),
          brand: typeof row.brand === 'string' ? row.brand : null,
          image_url:
            typeof row.image_url === 'string' && row.image_url.length > 0
              ? row.image_url
              : null,
          category_name: String(row.category_name ?? ''),
          unit_label: String(row.unit_label ?? '1 unit'),
          mrp_paise: Math.trunc(Number(row.mrp_paise ?? 0)),
          selling_price_paise: Math.trunc(Number(row.selling_price_paise ?? 0)),
          available_to_sell: Math.trunc(Number(row.available_to_sell ?? 0)),
        })),
      );
    } catch {
      if (seq === fetchSeqRef.current) {
        setErrorMsg('Could not load. Please retry.');
      }
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, [storeId]);

  useEffect(() => {
    load();
  }, [load]);

  const visibleRows = useMemo(() => {
    let list = rows;
    const q = localQuery.trim().toLowerCase();
    if (q.length > 0) {
      list = list.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          (r.brand ?? '').toLowerCase().includes(q),
      );
    }
    if (sortMode === 'price_up')
      list = [...list].sort((a, b) => a.selling_price_paise - b.selling_price_paise);
    if (sortMode === 'price_down')
      list = [...list].sort((a, b) => b.selling_price_paise - a.selling_price_paise);
    return list;
  }, [rows, localQuery, sortMode]);

  const quickAdd = (row: CatalogueRow) => {
    if (row.available_to_sell <= 0) return;
    const payload: Omit<CartItem, 'quantity'> = {
      productId: row.product_id,
      storeId,
      storeName: store?.name ?? storeNameParam,
      name: row.name,
      unitLabel: row.unit_label,
      unitPricePaise: row.selling_price_paise,
      mrpPaise: row.mrp_paise,
      imageUrl: row.image_url,
    };
    const result = addToCart(payload);
    if (result.switchedStore) {
      // addToCart is side-effect-free on a store switch — confirm, then replace
      setReplaceConfirm({ payload });
      return;
    }
    setAddedId(row.product_id);
    setTimeout(() => setAddedId(null), 900);
  };

  const openProduct = (row: CatalogueRow) => {
    navigation.navigate('ProductDetail', {
      product: {
        product_id: row.product_id,
        store_id: storeId,
        store_name: store?.name ?? storeNameParam,
        name: row.name,
        brand: row.brand,
        description: null,
        unit_label: row.unit_label,
        mrp_paise: row.mrp_paise,
        selling_price_paise: row.selling_price_paise,
        available_to_sell: row.available_to_sell,
        image_url: row.image_url,
      },
    });
  };

  const sortChips: Array<{ id: SortMode; label: string }> = [
    { id: 'suggested', label: '✨ Suggested' },
    { id: 'price_up', label: '₹ Price ↑' },
    { id: 'price_down', label: '₹ Price ↓' },
  ];

  const displayName = store?.name ?? storeNameParam;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: D.background }]}>
      {/* header — back button ALWAYS renders (founder rule) */}
      <View style={[styles.header, { borderBottomColor: D.border }]}>
        <Pressable
          onPress={() => {
            if (navigation.canGoBack()) navigation.goBack();
            else navigation.navigate('CustomerTabs' as never);
          }}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={22} color={D.textPrimary} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: D.textPrimary }]} numberOfLines={1}>
          {displayName}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {/* store hero card */}
        <View style={[styles.heroCard, { backgroundColor: D.surface1, borderColor: D.border }]}>
          <View style={styles.heroIcon}>
            <Ionicons name="storefront" size={22} color={D.onPrimary} />
          </View>
          <View style={styles.heroInfo}>
            <Text style={[styles.heroName, { color: D.textPrimary }]} numberOfLines={1}>
              {displayName}
            </Text>
            <View style={styles.heroMeta}>
              <Ionicons name="location-outline" size={12} color={D.faint} />
              <Text style={[styles.heroMetaText, { color: D.textMuted }]}>
                {store?.city ?? 'Makrana'}
              </Text>
              <View
                style={[
                  styles.openChip,
                  {
                    backgroundColor: store?.is_open
                      ? D.greenChipBg
                      : D.surface2,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.openChipText,
                    { color: store?.is_open ? D.greenChipText : D.stockGreyText },
                  ]}
                >
                  {store ? (store.is_open ? 'Open' : 'Closed') : '—'}
                </Text>
              </View>
            </View>
          </View>
          <View style={styles.heroChips}>
            <View style={[styles.etaChip, { backgroundColor: D.creamDeep }]}>
              <Ionicons name="time-outline" size={12} color={BRAND_COLORS.electricGreen} />
              <Text style={[styles.etaText, { color: D.textPrimary }]}>25–30 min</Text>
            </View>
            {store?.min_order_paise && store.min_order_paise > 0 ? (
              <View style={[styles.etaChip, { backgroundColor: D.creamDeep }]}>
                <Ionicons name="bag-outline" size={12} color={D.selectText} />
                <Text style={[styles.etaText, { color: D.textPrimary }]}>
                  Min {formatPrice(store.min_order_paise)}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* search + sort */}
        <View style={styles.filterBar}>
          <View style={[styles.miniSearch, { backgroundColor: D.surface1, borderColor: D.border }]}>
            <Ionicons name="search" size={15} color={D.textMuted} />
            <TextInput
              value={localQuery}
              onChangeText={setLocalQuery}
              placeholder="Search this store…"
              placeholderTextColor={D.faint}
              style={[styles.miniSearchInput, { color: D.textPrimary }]}
            />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sortRow}>
            {sortChips.map((chip) => {
              const active = sortMode === chip.id;
              return (
                <Pressable
                  key={chip.id}
                  onPress={() => setSortMode(chip.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Sort ${chip.label}`}
                  style={[
                    styles.sortChip,
                    {
                      backgroundColor: active ? BRAND_COLORS.goldenYellow : D.surface1,
                      borderColor: active ? BRAND_COLORS.goldenYellow : D.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.sortChipText,
                      { color: active ? D.onPrimary : D.textPrimary },
                    ]}
                  >
                    {chip.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {loading ? (
          <LoadingSkeleton rows={4} mode="light" />
        ) : errorMsg && rows.length === 0 ? (
          <PremiumEmptyState
            icon="storefront-outline"
            title="Could not load the store"
            subtitle={errorMsg}
            ctaLabel="Try again"
            onCtaPress={load}
            mode="light"
          />
        ) : visibleRows.length === 0 ? (
          <PremiumEmptyState
            icon="grid-outline"
            title={
              localQuery.trim().length > 0
                ? `"${localQuery.trim()}" returned no results`
                : 'This store has no items yet'
            }
            subtitle={
              localQuery.trim().length > 0
                ? 'Try different keywords.'
                : 'The store will add items soon.'
            }
            ctaLabel={localQuery.trim().length > 0 ? 'Clear search' : 'Back Jayein'}
            onCtaPress={() => {
              if (localQuery.trim().length > 0) setLocalQuery('');
              else if (navigation.canGoBack()) navigation.goBack();
            }}
            mode="light"
          />
        ) : (
          <View style={styles.grid}>
            {visibleRows.map((row) => {
              const off =
                row.mrp_paise > row.selling_price_paise
                  ? Math.round(
                      ((row.mrp_paise - row.selling_price_paise) * 100) / row.mrp_paise,
                    )
                  : 0;
              const justAdded = addedId === row.product_id;
              const oos = row.available_to_sell <= 0;
              return (
                <View
                  key={row.product_id}
                  style={[styles.card, { backgroundColor: D.surface1, borderColor: D.border }]}
                >
                  <Pressable onPress={() => openProduct(row)}>
                    <ExpoImage
                      source={
                        row.image_url
                          ? { uri: row.image_url }
                          : { uri: pickProductArt(row.name) }
                      }
                      style={[styles.cardImage, oos ? { opacity: 0.45 } : null]}
                      contentFit="cover"
                      transition={120}
                      recyclingKey={row.product_id}
                    />
                    {off > 0 && (
                      <View style={styles.offPill}>
                        <Text style={styles.offText}>{off}% OFF</Text>
                      </View>
                    )}
                    {!oos && row.available_to_sell <= 3 && (
                      <View style={styles.lowStockPill}>
                        <Text style={styles.lowStockText}>
                          Sirf {row.available_to_sell} bache
                        </Text>
                      </View>
                    )}
                    {oos && (
                      <View style={styles.oosOverlay}>
                        <Text style={styles.oosText}>Stock khatam</Text>
                      </View>
                    )}
                  </Pressable>
                  <Pressable onPress={() => openProduct(row)} style={styles.cardBody}>
                    <Text numberOfLines={2} style={[styles.cardName, { color: D.textPrimary }]}>
                      {row.name}
                    </Text>
                    <Text style={[styles.cardUnit, { color: D.textSecondary }]}>
                      {row.unit_label}
                    </Text>
                    <View style={styles.priceRow}>
                      <Text style={[styles.cardPrice, { color: D.textPrimary }]}>
                        {formatPrice(row.selling_price_paise)}
                      </Text>
                      {off > 0 && (
                        <Text style={[styles.cardMrp, { color: D.faint }]}>
                          {formatPrice(row.mrp_paise)}
                        </Text>
                      )}
                    </View>
                  </Pressable>
                  <Pressable
                    onPress={() => quickAdd(row)}
                    disabled={oos}
                    accessibilityRole="button"
                    accessibilityLabel={`Add ${row.name} to basket`}
                    style={[
                      styles.addBtn,
                      {
                        backgroundColor: justAdded
                          ? BRAND_COLORS.electricGreen
                          : BRAND_COLORS.goldenYellow,
                      },
                      oos && { opacity: 0.35 },
                    ]}
                  >
                    <Ionicons
                      name={justAdded ? 'checkmark' : 'add'}
                      size={16}
                      color={justAdded ? BRAND_COLORS.pureWhite : D.onPrimary}
                    />
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* cross-store confirm — web-safe Modal */}
      <Modal
        visible={replaceConfirm !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setReplaceConfirm(null)}
      >
        <Pressable style={styles.modalScrim} onPress={() => setReplaceConfirm(null)}>
          <Pressable
            style={[styles.modalCard, { backgroundColor: D.surface1, borderColor: D.border }]}
            onPress={() => undefined}
          >
            <Text style={[styles.modalTitle, { color: D.textPrimary }]}>
              Items from another store
            </Text>
            <Text style={[styles.modalBody, { color: D.textMuted }]}>
              {`Your cart has items from ${cartStoreName ?? 'another store'}. Replace them with items from this store (${displayName})?`}
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel replace"
                onPress={() => setReplaceConfirm(null)}
                style={[styles.modalCancel, { borderColor: D.border }]}
              >
                <Text style={{ color: D.textPrimary, fontWeight: '700', fontSize: TYPOGRAPHY.bodySm.fontSize }}>
                  Cancel
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Replace basket with this store's items"
                onPress={() => {
                  const confirmed = replaceConfirm;
                  setReplaceConfirm(null);
                  if (confirmed) {
                    replaceCartWithItem(confirmed.payload);
                    setAddedId(confirmed.payload.productId);
                    setTimeout(() => setAddedId(null), 900);
                  }
                }}
                style={styles.modalReplace}
              >
                <Text style={{ color: D.onPrimary, fontWeight: '800', fontSize: TYPOGRAPHY.bodySm.fontSize }}>
                  Replace
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
  },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, fontSize: TYPOGRAPHY.titleMd.fontSize, fontWeight: '900' },
  body: { padding: SPACING.lg, paddingBottom: SPACING.xxl },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 12,
    marginBottom: SPACING.md,
  },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroInfo: { flex: 1, gap: 4 },
  heroName: { fontSize: TYPOGRAPHY.titleMd.fontSize, fontWeight: '900' },
  heroMeta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  heroMetaText: { fontSize: TYPOGRAPHY.captionMin.fontSize },
  openChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.full,
    marginLeft: 4,
  },
  openChipText: { fontSize: 10, fontWeight: '800' },
  heroChips: { alignItems: 'flex-end', gap: 6 },
  etaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: RADII.full,
  },
  etaText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '800' },
  filterBar: { marginBottom: SPACING.md, gap: SPACING.sm },
  miniSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    height: 44,
  },
  miniSearchInput: { flex: 1, fontSize: TYPOGRAPHY.bodySm.fontSize },
  sortRow: { gap: SPACING.sm },
  sortChip: {
    borderWidth: 1,
    borderRadius: RADII.full,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  sortChipText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '800' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    justifyContent: 'space-between',
  },
  card: {
    width: '48.5%',
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingBottom: SPACING.sm,
    marginBottom: 2,
    overflow: 'hidden',
  },
  cardImage: {
    width: '100%',
    aspectRatio: 1.05,
    borderTopLeftRadius: RADII.md,
    borderTopRightRadius: RADII.md,
    backgroundColor: D.cream,
  },
  offPill: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: D.offChipBg,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  offText: { fontSize: 9, fontWeight: '900', color: D.offChipText },
  lowStockPill: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    backgroundColor: 'rgba(255,255,255,0.94)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  lowStockText: { fontSize: 9, fontWeight: '800', color: D.amberChipText },
  oosOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.72)',
  },
  oosText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '900', color: D.dangerText },
  cardBody: { paddingHorizontal: SPACING.sm, paddingTop: SPACING.xs, gap: 2 },
  cardName: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '800', lineHeight: 17 },
  cardUnit: { fontSize: TYPOGRAPHY.captionMin.fontSize },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  cardPrice: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '900' },
  cardMrp: { fontSize: TYPOGRAPHY.captionMin.fontSize, textDecorationLine: 'line-through' },
  addBtn: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 30,
    height: 30,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalScrim: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
    backgroundColor: D.overlayScrim,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  modalTitle: { fontSize: TYPOGRAPHY.titleMd.fontSize, fontWeight: '800' },
  modalBody: { fontSize: TYPOGRAPHY.bodyMd.fontSize, lineHeight: 21 },
  modalActions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.sm },
  modalCancel: {
    flex: 1,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  modalReplace: {
    flex: 1,
    borderRadius: RADII.md,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
});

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
import { FlatList, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image as ExpoImage } from 'expo-image';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  BRAND_COLORS,
  pickProductArt,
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
  /*
   * Who owns this shop. Present so the screen can recognise the shopkeeper's
   * *own* store.
   *
   * A merchant shopping has his own store in the catalogue like any other, and
   * adding from it would put his own goods in his basket — an order delivered to
   * himself, which the cart's single-store rule would happily accept because
   * nothing in it knows the buyer also sells. The block below is the cheapest
   * place to stop that: it is the only screen that can add from a specific
   * store.
   */
  merchant_id: string | null;
};

type SortMode = 'suggested' | 'price_up' | 'price_down';

const formatPrice = (paise: number) => formatPaise(paise);

export const StoreDetailScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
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
  const [isOwnStore, setIsOwnStore] = useState(false);
  const myUserId = useAppStore((s) => s.userId);
  const [rows, setRows] = useState<CatalogueRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [localQuery, setLocalQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('suggested');
  const [addedId, setAddedId] = useState<string | null>(null);
  /**
   * The "Added ✓" flash timer, held so it can be cleared.
   *
   * Both call sites scheduled `setTimeout(() => setAddedId(null), 900)` and never kept
   * the handle: leave the store within that 900ms and the callback runs against an
   * unmounted tree. React 18 no longer warns about it, which is worse — the timer keeps
   * the screen's closure alive for a second after the customer has moved on, and on a
   * slow phone that is a dropped frame on the *next* screen.
   */
  const addedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashAdded = useCallback((productId: string) => {
    setAddedId(productId);
    if (addedTimerRef.current !== null) clearTimeout(addedTimerRef.current);
    addedTimerRef.current = setTimeout(() => {
      addedTimerRef.current = null;
      setAddedId(null);
    }, 900);
  }, []);
  useEffect(
    () => () => {
      if (addedTimerRef.current !== null) clearTimeout(addedTimerRef.current);
    },
    [],
  );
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
        .select('id, name, city, is_open, min_order_paise, merchant_id')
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

      /*
       * Is this my own shop?
       *
       * Asked of the database rather than inferred: the screen only needs to
       * know whether `merchants.owner_user_id` is the signed-in person, and that
       * row is already readable (RLS limits `merchants` to the owner). Asking
       * the same question client-side from a store id would duplicate a rule
       * that lives in a policy.
       */
      if (myUserId && storeRow.merchant_id) {
        const { data: ownRows } = await supabase
          .from('merchants')
          .select('id')
          .eq('id', storeRow.merchant_id)
          .eq('owner_user_id', myUserId)
          .limit(1);
        if (seq !== fetchSeqRef.current) return;
        setIsOwnStore((ownRows ?? []).length > 0);
      } else {
        setIsOwnStore(false);
      }

      const { data: rpcData, error: rpcErr } = await supabase.rpc('get_store_catalogue', {
        p_store_id: storeId,
        p_category_id: null,
        p_search: null,
        p_limit: 60,
        p_offset: 0,
      });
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
            typeof row.image_url === 'string' && row.image_url.length > 0 ? row.image_url : null,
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
    /*
     * `myUserId` is a real dependency: the own-store check runs inside this
     * callback, so a sign-in or account switch while the screen is open must
     * re-load with the new identity. Leaving it out would keep the previous
     * user's answer — and a merchant could keep adding from his own shop.
     */
  }, [storeId, myUserId]);

  useEffect(() => {
    load();
  }, [load]);

  const visibleRows = useMemo(() => {
    let list = rows;
    const q = localQuery.trim().toLowerCase();
    if (q.length > 0) {
      list = list.filter(
        (r) => r.name.toLowerCase().includes(q) || (r.brand ?? '').toLowerCase().includes(q),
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
    /*
     * No adding from your own shop.
     *
     * A merchant browsing the catalogue sees his own store like any other, and
     * nothing in the cart knows the buyer also sells. Left alone this produces an
     * order delivered to the person who packed it. Blocked here as well as on the
     * button, because the button is an affordance and this is the rule — a deep
     * link or a stale render must not be able to skip it.
     */
    if (isOwnStore) return;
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
    flashAdded(row.product_id);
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

  /*
   * One product card, as a list item.
   *
   * This used to be `.map()` inside the screen's ScrollView, which mounts all
   * 60 cards of a full catalogue the moment the store opens — including the six
   * off-screen rows of images. The list below virtualises; this function is the
   * same JSX that was in the map, unchanged.
   */
  const renderCard = (row: CatalogueRow) => {
    const off =
      row.mrp_paise > row.selling_price_paise
        ? Math.round(((row.mrp_paise - row.selling_price_paise) * 100) / row.mrp_paise)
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
            source={row.image_url ? { uri: row.image_url } : { uri: pickProductArt(row.name) }}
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
              <Text style={styles.lowStockText}>Sirf {row.available_to_sell} bache</Text>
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
          <Text style={[styles.cardUnit, { color: D.textSecondary }]}>{row.unit_label}</Text>
          <View style={styles.priceRow}>
            <Text style={[styles.cardPrice, { color: D.textPrimary }]}>
              {formatPrice(row.selling_price_paise)}
            </Text>
            {off > 0 && (
              <Text style={[styles.cardMrp, { color: D.faint }]}>{formatPrice(row.mrp_paise)}</Text>
            )}
          </View>
        </Pressable>
        <Pressable
          onPress={() => quickAdd(row)}
          disabled={oos || isOwnStore}
          accessibilityRole="button"
          accessibilityLabel={
            isOwnStore ? 'Your own store — add disabled' : `Add ${row.name} to basket`
          }
          style={[
            styles.addBtn,
            {
              backgroundColor: justAdded ? BRAND_COLORS.electricGreen : BRAND_COLORS.goldenYellow,
            },
            (oos || isOwnStore) && { opacity: 0.35 },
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
  };

  /*
   * Two cards per row, chunked here rather than with `numColumns`.
   *
   * FlashList v2 dropped `columnWrapperStyle` (it sizes items itself), so
   * `numColumns` would give us a grid with no way to keep the 48.5% / gap
   * spacing the design uses. Chunking is the one shape that renders identically
   * on both list implementations, and the card style is percentage-width so a
   * single leftover card in the last row still sits left.
   */
  const rowPairs = useMemo(() => {
    const out: CatalogueRow[][] = [];
    for (let i = 0; i < visibleRows.length; i += 2) out.push(visibleRows.slice(i, i + 2));
    return out;
  }, [visibleRows]);

  const sortChips: Array<{ id: SortMode; label: string }> = [
    { id: 'suggested', label: '✨ Suggested' },
    { id: 'price_up', label: '₹ Price ↑' },
    { id: 'price_down', label: '₹ Price ↓' },
  ];

  const displayName = store?.name ?? storeNameParam;

  /*
   * The above-the-fold content, handed to the list as a header.
   *
   * A list owns the scroll viewport, so anything above the catalogue has to
   * travel inside it — that is what `ListHeaderComponent` is for. This is the
   * same JSX that used to sit above the `.map()`; it moved, it did not change.
   */
  const listHeader = (
    <>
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
                  backgroundColor: store?.is_open ? D.greenChipBg : D.surface2,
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

      {/*
      Your own shop. Says why adding is disabled instead of leaving a row of
      dim buttons to be interpreted — the alternative reading is "the app is
      broken", which is what a shopkeeper will conclude at 8am.
    */}
      {isOwnStore ? (
        <View
          style={[styles.ownStoreNote, { backgroundColor: D.creamDeep, borderColor: D.border }]}
        >
          <Ionicons name="storefront" size={14} color={BRAND_COLORS.electricGreen} />
          <Text style={[styles.ownStoreNoteText, { color: D.textPrimary }]}>
            This is your store. Order from another shop — manage this one from the Business tab.
          </Text>
        </View>
      ) : null}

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
                  style={[styles.sortChipText, { color: active ? D.onPrimary : D.textPrimary }]}
                >
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </>
  );

  /*
   * Loading, failed and genuinely-empty are not list items — they are what the
   * list has *instead of* items, which is why this is a `ListEmptyComponent`.
   */
  const emptyState = loading ? (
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
        localQuery.trim().length > 0 ? 'Try different keywords.' : 'The store will add items soon.'
      }
      ctaLabel={localQuery.trim().length > 0 ? 'Clear search' : 'Back Jayein'}
      onCtaPress={() => {
        if (localQuery.trim().length > 0) setLocalQuery('');
        else if (navigation.canGoBack()) navigation.goBack();
      }}
      mode="light"
    />
  ) : null;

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

      {/*
        The catalogue is a list, not a ScrollView.

        A full store returns up to 60 products (`get_store_catalogue`, p_limit
        60). Rendered with `.map()` inside a ScrollView that is 60 cards mounted
        at once — 60 `expo-image` decoders and 120 Pressables before the customer
        has scrolled past the third row. On the ₹8,000 Android phones this app is
        built for that is the difference between a scroll and a slideshow.

        FlashList on native, FlatList on web (react-native-web has no native
        FlashList), which is the same split `CustomerHomeScreen` already uses.
        Both take the same props here, so there is one shape to reason about.

        Rows are chunked into pairs by `rowPairs` above rather than using
        `numColumns`: FlashList v2 removed `columnWrapperStyle`, and without it
        there is no way to keep the 48.5%-per-card + gap spacing this design
        relies on.
      */}
      {Platform.OS === 'web' ? (
        <FlatList
          data={rowPairs}
          keyExtractor={(pair) => pair[0]?.product_id ?? 'row'}
          renderItem={({ item }) => <View style={styles.grid}>{item.map(renderCard)}</View>}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={emptyState ?? undefined}
          contentContainerStyle={styles.body}
          showsVerticalScrollIndicator={false}
        />
      ) : (
        <FlashList
          data={rowPairs}
          keyExtractor={(pair) => pair[0]?.product_id ?? 'row'}
          renderItem={({ item }) => <View style={styles.grid}>{item.map(renderCard)}</View>}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={emptyState ?? undefined}
          contentContainerStyle={styles.body}
          showsVerticalScrollIndicator={false}
        />
      )}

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
                <Text
                  style={{
                    color: D.textPrimary,
                    fontWeight: '700',
                    fontSize: TYPOGRAPHY.bodySm.fontSize,
                  }}
                >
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
                    flashAdded(confirmed.payload.productId);
                  }
                }}
                style={styles.modalReplace}
              >
                <Text
                  style={{
                    color: D.onPrimary,
                    fontWeight: '800',
                    fontSize: TYPOGRAPHY.bodySm.fontSize,
                  }}
                >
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
import { styles } from './storeDetailStyles';

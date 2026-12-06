import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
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
import { useAppStore } from '@/store/useAppStore';
import type { CartItem } from '@/store/useAppStore';

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: unknown) => void) | null;
  onresult: ((e: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
};
import { supabase, isSupabaseConfigured } from '@/services/supabase';
import { ErrorRetryBanner, LoadingSkeleton } from '@/components/StateViews';
import { NoResultsState } from '@/components/EdgeStates';
import type { CustomerStackParamList } from '@/navigation/RootNavigator';
import type { ProductDetailInput } from '@/screens/customer/ProductDetailScreen';
import AsyncStorage from '@react-native-async-storage/async-storage';

const RECENTS_KEY = 'zaff_search_recents_v1';

type SearchRow = {
  product_id: string;
  store_id: string;
  store_name: string;
  name: string;
  brand: string | null;
  image_url: string | null;
  category_name: string;
  unit_label: string;
  mrp_paise: number;
  selling_price_paise: number;
  available_to_sell: number;
};

type SponsoredRow = {
  campaign_id: string;
  headline: string;
  store_id: string;
  store_name: string;
  product_id: string;
  product_name: string;
  unit_label: string;
  mrp_paise: number;
  selling_price_paise: number;
  available_to_sell: number;
};

/**
 * Display-only intent hints (subset). The authoritative synonym dictionary
 * lives server-side (public.search_synonyms) and powers actual matching;
 * this map just explains to the user what their Hindi/Hinglish query matched.
 */
const INTENT_HINTS: Record<string, string> = {
  doodh: 'Milk', dudh: 'Milk', 'दूध': 'Milk',
  makkhan: 'Butter', 'मक्खन': 'Butter',
  aata: 'Atta', 'आटा': 'Atta',
  chawal: 'Rice', 'चावल': 'Rice', chaawal: 'Rice',
  namak: 'Salt', 'नमक': 'Salt',
  tel: 'Oil', 'तेल': 'Oil',
  biskut: 'Biscuit', 'बिस्कुट': 'Biscuit',
  aalu: 'Potato', aloo: 'Potato', 'आलू': 'Potato',
  pyaaz: 'Onion', pyaz: 'Onion', 'प्याज़': 'Onion',
  tamatar: 'Tomato', 'टमाटर': 'Tomato',
};

const SUGGESTED_PROMPTS = [
  { id: 'milk', label: '🥛 Doodh / Milk', query: 'milk' },
  { id: 'atta', label: '🌾 Atta', query: 'atta' },
  { id: 'butter', label: '🧈 Butter', query: 'butter' },
  { id: 'rice', label: '🍚 Chawal / Rice', query: 'rice' },
  { id: 'salt', label: '🧂 Namak / Salt', query: 'salt' },
  { id: 'oil', label: '🛢️ Tel / Oil', query: 'oil' },
];

export const UniversalSearchScreen: React.FC = () => {
  const navigation =
    useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const route = useRoute<{
    key: string;
    name: 'UniversalSearch';
    params?: { initialQuery?: string; initialStoreId?: string };
  }>();

  // W29 P4: search is a customer surface → founder-reference cream language
  const surface = SURFACE_CREAM;
  // W27 quick-add from result cards (single-store basket enforced in store)
  const addToCart = useAppStore((s) => s.addToCart);
  const replaceCartWithItem = useAppStore((s) => s.replaceCartWithItem);
  const cartItems = useAppStore((s) => s.cartItems);
  const cartStoreName = useAppStore((s) => s.cartStoreName);
  const inCartQty = (productId: string, storeId: string) =>
    cartItems
      .filter((i) => i.productId === productId && i.storeId === storeId)
      .reduce((sum, i) => sum + i.quantity, 0);

  const [query, setQuery] = useState(route.params?.initialQuery ?? '');
  // Shop suggestion deep-link: scope results to that store's products (the
  // search_products WHERE clause never matches store NAMES, only p_store_id).
  // W27: also settable in-screen via the store filter chips.
  const [storeScope, setStoreScope] = useState<string | null>(
    route.params?.initialStoreId ?? null,
  );
  // W27 client-side result sort: relevance = server order (best match first)
  const [sortMode, setSortMode] = useState<'relevance' | 'price_up' | 'price_down' | 'discount'>(
    'relevance',
  );
  const [voiceListening, setVoiceListening] = useState(false);
  const [rows, setRows] = useState<SearchRow[]>([]);
  const [sponsored, setSponsored] = useState<SponsoredRow[]>([]);
  // Per-session viewer salt: dedups repeated impressions/clicks server-side per 10-min bucket.
  const viewerSalt = React.useRef(`vs-${Math.random().toString(36).slice(2, 10)}`).current;
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recents, setRecents] = useState<string[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // race guard (CR r1): only the LATEST runSearch may commit state — a slow
  // stale response (older query / old scope) can never overwrite fresh ones
  const searchSeqRef = useRef(0);
  // cross-platform replace-cart confirm (CR r1): Alert.alert is a no-op on
  // react-native-web, so the decision dialog is a real Modal
  const [replaceConfirm, setReplaceConfirm] = useState<{
    payload: Omit<CartItem, 'quantity'>;
    storeName: string;
  } | null>(null);
  const inputRef = useRef<TextInput | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(RECENTS_KEY)
      .then((raw) => {
        if (raw) setRecents(JSON.parse(raw) as string[]);
      })
      .catch(() => undefined);
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 350);
    return () => {
      clearTimeout(focusTimer);
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  // Deep-link search: home submit / voice flow arrive with initialQuery —
  // results must show immediately, not an idle screen. Store-scoped deep-link
  // (shop suggestion) may arrive with NO query — an empty p_query matches every
  // row of the scoped store. Keyed on the params object (NOT mount-only) so
  // navigating here again with a new query actually runs the new search.
  const deepLinkParams = route.params;
  useEffect(() => {
    const initial = deepLinkParams?.initialQuery?.trim() ?? '';
    const storeId = deepLinkParams?.initialStoreId ?? null;
    if (initial.length === 0 && storeId === null) return;
    if (storeId !== null) setStoreScope(storeId);
    setQuery(deepLinkParams?.initialQuery ?? '');
    void runSearchRef.current?.(initial, storeId);
  }, [deepLinkParams]);

  const rememberRecent = useCallback((q: string) => {
    const trimmed = q.trim();
    if (trimmed.length < 2) return;
    setRecents((prev) => {
      const next = [trimmed, ...prev.filter((r) => r !== trimmed)].slice(0, 8);
      AsyncStorage.setItem(RECENTS_KEY, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  }, []);

  // Voice typing (web SpeechRecognition) — bolo aur search ho jayega
  const startVoice = (onText: (t: string) => void) => {
    const W = globalThis as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SR = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!SR) {
      setErrorMsg('Voice typing is not available in this browser — try Chrome.');
      return;
    }
    if (voiceListening) return;
    const rec = new SR();
    rec.lang = 'hi-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onstart = () => setVoiceListening(true);
    rec.onend = () => setVoiceListening(false);
    rec.onerror = () => setVoiceListening(false);
    rec.onresult = (e) => {
      const text = String(e.results?.[0]?.[0]?.transcript ?? '').trim();
      if (text) onText(text);
    };
    rec.start();
  };

  const runSearchRef = useRef<((q: string, scopeOverride?: string | null) => Promise<void>) | null>(null);
  const runSearch = useCallback(async (q: string, scopeOverride?: string | null) => {
    const seq = ++searchSeqRef.current;
    // effective scope for THIS run (explicit override wins over state)
    const effectiveScope = scopeOverride !== undefined ? scopeOverride : storeScope;
    const stale = () => seq !== searchSeqRef.current;
    if (!isSupabaseConfigured()) {
      if (stale()) return;
      setErrorMsg('Search needs the Zaff-It backend. Check your connection.');
      setRows([]);
      return;
    }
    if (stale()) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const { data, error } = await supabase.rpc('search_products', {
        p_query: q.trim().length > 0 ? q.trim() : null,
        p_store_id: effectiveScope,
        p_category_id: null,
        p_limit: 40,
      });
      if (stale()) return;
      if (error) {
        setErrorMsg(error.message);
        setRows([]);
        return;
      }
      setRows(
        ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
          product_id: String(row.product_id),
          store_id: String(row.store_id),
          store_name: String(row.store_name ?? ''),
          name: String(row.name),
          brand: typeof row.brand === 'string' ? row.brand : null,
          image_url: typeof row.image_url === 'string' && row.image_url.length > 0 ? row.image_url : null,
          category_name: String(row.category_name ?? ''),
          unit_label: String(row.unit_label ?? '1 unit'),
          mrp_paise: Math.trunc(Number(row.mrp_paise ?? 0)),
          selling_price_paise: Math.trunc(Number(row.selling_price_paise ?? 0)),
          available_to_sell: Math.trunc(Number(row.available_to_sell ?? 0)),
        })),
      );

      // W4c Zaff Ads: admin-approved sponsored placements (always labelled).
      try {
        const { data: adRows } = await supabase.rpc('get_sponsored_search', {
          p_query: q.trim(),
        });
        if (stale()) return;
        const adList = ((adRows ?? []) as unknown) as SponsoredRow[];
        // Store-scoped search: only THIS run's effective store's sponsored
        // cards, filtered BEFORE the impression loop (unshown ads must not
        // be counted) — uses the run's effective scope, not a stale closure
        const scopedAds = effectiveScope
          ? adList.filter((ad) => ad.store_id === effectiveScope)
          : adList;
        setSponsored(Array.isArray(scopedAds) ? scopedAds : []);
        for (const ad of scopedAds) {
          void supabase.rpc('record_ad_event', {
            p_campaign_id: ad.campaign_id,
            p_event_type: 'impression',
            p_viewer_key: viewerSalt,
          });
        }
      } catch {
        setSponsored([]);
      }
    } catch {
      if (stale()) return;
      setErrorMsg('Something went wrong. Please try again.');
      setRows([]);
    } finally {
      if (!stale()) setLoading(false);
    }
  }, [storeScope]);

  runSearchRef.current = runSearch;

  // W27 store-filter switch: scope -> refetch (empty query = whole store).
  // A pending debounced keystroke would fire runSearch with the OLD scope
  // closure after the switch — clear it (CR r1)
  const switchStoreScope = (storeId: string | null) => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    setStoreScope(storeId);
    void runSearchRef.current?.(query, storeId);
  };

  const onChangeQuery = (text: string) => {
    setQuery(text);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => runSearch(text), 300);
  };

  const openProduct = (row: SearchRow) => {
    rememberRecent(query);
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

  const openSponsored = (ad: SponsoredRow) => {
    void supabase.rpc('record_ad_event', {
      p_campaign_id: ad.campaign_id,
      p_event_type: 'click',
      p_viewer_key: viewerSalt,
    });
    rememberRecent(query);
    const payload: ProductDetailInput = {
      product_id: ad.product_id,
      store_id: ad.store_id,
      store_name: ad.store_name,
      name: ad.product_name,
      brand: null,
      description: null,
      unit_label: ad.unit_label,
      mrp_paise: ad.mrp_paise,
      selling_price_paise: ad.selling_price_paise,
      available_to_sell: ad.available_to_sell,
      image_url: null,
    };
    navigation.navigate('ProductDetail', { product: payload });
  };

  const formatPrice = (paise: number) =>
    `₹${(paise / 100).toFixed(paise % 100 === 0 ? 0 : 2)}`;

  const quickAddRow = (row: SearchRow) => {
    if (row.available_to_sell <= 0) return;
    const payload = {
      productId: row.product_id,
      storeId: row.store_id,
      storeName: row.store_name,
      name: row.name,
      unitLabel: row.unit_label,
      unitPricePaise: row.selling_price_paise,
      mrpPaise: row.mrp_paise,
      imageUrl: row.image_url,
    };
    const { switchedStore } = addToCart(payload);
    if (switchedStore) {
      // Alert.alert is a no-op on react-native-web (CR r1) — the replace
      // decision uses a real cross-platform Modal instead
      setReplaceConfirm({ payload, storeName: row.store_name });
    }
  };

  const sortedRows = useMemo(() => {
    if (sortMode === 'relevance') return rows;
    const list = [...rows];
    if (sortMode === 'price_up') list.sort((a, b) => a.selling_price_paise - b.selling_price_paise);
    if (sortMode === 'price_down') list.sort((a, b) => b.selling_price_paise - a.selling_price_paise);
    if (sortMode === 'discount')
      list.sort(
        (a, b) =>
          (b.mrp_paise > b.selling_price_paise
            ? (b.mrp_paise - b.selling_price_paise) / b.mrp_paise
            : 0) -
          (a.mrp_paise > a.selling_price_paise
            ? (a.mrp_paise - a.selling_price_paise) / a.mrp_paise
            : 0),
      );
    return list;
  }, [rows, sortMode]);

  // unique stores present in the results (W27 store filter row)
  const storeChips = useMemo(() => {
    const map = new Map<string, { id: string; name: string; count: number }>();
    for (const r of rows) {
      const entry = map.get(r.store_id);
      if (entry) entry.count += 1;
      else map.set(r.store_id, { id: r.store_id, name: r.store_name, count: 1 });
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [rows]);

  const intentHintLabel = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/);
    for (const w of words) {
      const canon = INTENT_HINTS[w];
      if (canon) return `"${w}" = ${canon}`;
    }
    return null;
  }, [query]);
  const intentHint = intentHintLabel !== null && rows.length > 0;

  const showIdleState = query.trim().length === 0 && rows.length === 0 && !loading;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: surface.background }]}>
      {/* Search header */}
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={22} color={surface.textPrimary} />
        </Pressable>
        <View
          style={[
            styles.searchField,
            { backgroundColor: surface.surface1, borderColor: surface.border },
          ]}
        >
          <Ionicons name="search" size={18} color={BRAND_COLORS.goldenYellow} />
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={onChangeQuery}
            onSubmitEditing={() => rememberRecent(query)}
            autoFocus
            selectionColor={BRAND_COLORS.goldenYellow}
            placeholder="Need it? Zaff-It. Search anything..."
            placeholderTextColor={BRAND_COLORS.goldenYellow}
            returnKeyType="search"
            style={[styles.searchInput, { color: BRAND_COLORS.goldenYellow }]}
          />
          {query.length > 0 && (
            <Pressable
              onPress={() => {
                setQuery('');
                setRows([]);
                runSearch('');
              }}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <Ionicons name="close-circle" size={18} color={BRAND_COLORS.goldenYellow} />
            </Pressable>
          )}
          <Pressable
            onPress={() =>
              startVoice((t) => {
                setQuery(t);
                runSearch(t);
              })
            }
            accessibilityRole="button"
            accessibilityLabel="Voice search"
            style={{ paddingHorizontal: 2 }}
          >
            <Ionicons
              name="mic-outline"
              size={18}
              color={BRAND_COLORS.goldenYellow}
            />
          </Pressable>
        </View>
      </View>

      {errorMsg ? (
        <ErrorRetryBanner
          message={errorMsg}
          retryLabel="Retry"
          onRetry={() => runSearch(query)}
          mode="light"
        />
      ) : null}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {loading ? (
          <LoadingSkeleton rows={5} mode="light" />
        ) : showIdleState ? (
          <>
            {recents.length > 0 && (
              <View style={styles.sectionBlock}>
                <View style={styles.sectionRow}>
                  <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
                    Recent searches
                  </Text>
                  <Pressable
                    onPress={() => {
                      setRecents([]);
                      AsyncStorage.removeItem(RECENTS_KEY).catch(() => undefined);
                    }}
                  >
                    <Text style={[styles.clearText, { color: BRAND_COLORS.goldenYellow }]}>
                      Clear
                    </Text>
                  </Pressable>
                </View>
                <View style={styles.chipWrap}>
                  {recents.map((r) => (
                    <Pressable
                      key={r}
                      onPress={() => {
                        setQuery(r);
                        runSearch(r);
                      }}
                      style={[styles.chip, { backgroundColor: surface.surface1, borderColor: surface.border }]}
                    >
                      <Ionicons name="time-outline" size={14} color={surface.textSecondary} />
                      <Text style={[styles.chipText, { color: surface.textPrimary }]}>{r}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}

            <View style={styles.sectionBlock}>
              <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
                What would you like today?
              </Text>
              <View style={styles.chipWrap}>
                {SUGGESTED_PROMPTS.map((p) => (
                  <Pressable
                    key={p.id}
                    onPress={() => {
                      setQuery(p.query);
                      runSearch(p.query);
                    }}
                    style={[styles.chip, { backgroundColor: surface.surface1, borderColor: surface.border }]}
                  >
                    <Text style={[styles.chipText, { color: surface.textPrimary }]}>{p.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.mascotBlock}>
              <Image
                source={require('../../../assets/zaffy-mascot-v2.png')}
                style={styles.mascotImage}
                resizeMode="contain"
              />
              <Text style={[styles.mascotTitle, { color: surface.textPrimary }]}>
                Main Zaffy hoon!
              </Text>
              <Text style={[styles.mascotSub, { color: surface.textSecondary }]}>
                Type karo — milk, atta, doodh, sab mil jayega.{'\n'}
                Galat spelling bhi chal jayegi 😉
              </Text>
            </View>
          </>
        ) : rows.length === 0 ? (
          <NoResultsState
            query={query}
            prompts={SUGGESTED_PROMPTS}
            onPrompt={(q) => {
              setQuery(q);
              runSearch(q);
            }}
            onExplore={() => navigation.navigate('CategoryDeepDive')}
            mode="light"
          />
        ) : (
          <>
            {intentHint ? (
              <View style={[styles.intentChip, { backgroundColor: 'rgba(255,199,3,0.12)', borderColor: 'rgba(255,199,3,0.35)' }]}>
                <Ionicons name="swap-horizontal" size={13} color={BRAND_COLORS.goldenYellow} />
                <Text style={[styles.intentChipText, { color: surface.textPrimary }]}>
                  {intentHintLabel}
                </Text>
              </View>
            ) : null}
            {sponsored.length > 0
              ? sponsored.map((ad) => (
                  <Pressable
                    key={`ad-${ad.campaign_id}`}
                    onPress={() => openSponsored(ad)}
                    style={[
                      styles.resultCard,
                      {
                        backgroundColor: 'rgba(255,199,3,0.10)',
                        borderColor: 'rgba(255,199,3,0.45)',
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Sponsored: ${ad.headline}`}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <View
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 12,
                          backgroundColor: BRAND_COLORS.goldenYellow,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Ionicons name="megaphone" size={18} color={BRAND_COLORS.charcoalBlack} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={{ fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '900', color: surface.textPrimary }}>
                          {ad.headline}
                        </Text>
                        <Text numberOfLines={1} style={{ fontSize: TYPOGRAPHY.bodySm.fontSize, color: surface.textMuted, marginTop: 1 }}>
                          {ad.product_name} · {ad.store_name}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={{ fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '900', color: surface.textPrimary }}>
                          {formatPrice(ad.selling_price_paise)}
                        </Text>
                        <View
                          style={{
                            marginTop: 3,
                            paddingHorizontal: 6,
                            paddingVertical: 2,
                            borderRadius: 999,
                            backgroundColor: BRAND_COLORS.goldenYellow,
                          }}
                        >
                          <Text style={{ fontSize: 9, fontWeight: '900', color: BRAND_COLORS.charcoalBlack }}>
                            SPONSORED
                          </Text>
                        </View>
                      </View>
                    </View>
                  </Pressable>
                ))
              : null}
            <View style={styles.filterRow}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterScroll}
              >
                {([
                  { id: 'relevance', label: '✨ Best Match' },
                  { id: 'price_up', label: '₹ Price ↑' },
                  { id: 'price_down', label: '₹ Price ↓' },
                  { id: 'discount', label: '🏷️ Best OFF' },
                ] as Array<{ id: typeof sortMode; label: string }>).map((chip) => {
                  const active = sortMode === chip.id;
                  return (
                    <Pressable
                      key={chip.id}
                      onPress={() => setSortMode(chip.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Sort ${chip.label}`}
                      style={[
                        styles.filterChip,
                        {
                          backgroundColor: active ? BRAND_COLORS.goldenYellow : surface.surface1,
                          borderColor: active ? BRAND_COLORS.goldenYellow : surface.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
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
            {storeChips.length > 1 || storeScope !== null ? (
              <View style={styles.filterRow}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.filterScroll}
                >
                  <Pressable
                    onPress={() => switchStoreScope(null)}
                    accessibilityRole="button"
                    accessibilityLabel="All stores"
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor: storeScope === null ? BRAND_COLORS.goldenYellow : surface.surface1,
                        borderColor: storeScope === null ? BRAND_COLORS.goldenYellow : surface.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        { color: storeScope === null ? BRAND_COLORS.charcoalBlack : surface.textPrimary },
                      ]}
                    >
                      🏪 Sab dukaney
                    </Text>
                  </Pressable>
                  {storeChips.map((st) => {
                    const active = storeScope === st.id;
                    return (
                      <Pressable
                        key={st.id}
                        onPress={() => switchStoreScope(st.id)}
                        accessibilityRole="button"
                        accessibilityLabel={`Filter store ${st.name}`}
                        style={[
                          styles.filterChip,
                          {
                            backgroundColor: active ? BRAND_COLORS.goldenYellow : surface.surface1,
                            borderColor: active ? BRAND_COLORS.goldenYellow : surface.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.filterChipText,
                            { color: active ? BRAND_COLORS.charcoalBlack : surface.textPrimary },
                          ]}
                        >
                          {st.name} ({st.count})
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}
            <Text style={[styles.resultCount, { color: surface.textSecondary }]}>
              {rows.length} result{rows.length === 1 ? '' : 's'}
              {storeScope ? ' · in this store' : ' · searched all stores'}
            </Text>
            {sortedRows.map((row) => {
              const off = row.mrp_paise > row.selling_price_paise
                ? Math.round(((row.mrp_paise - row.selling_price_paise) / row.mrp_paise) * 100)
                : 0;
              return (
                <Pressable
                  key={`${row.product_id}-${row.store_id}`}
                  onPress={() => openProduct(row)}
                  style={({ pressed }) => [
                    styles.resultCard,
                    {
                      backgroundColor: surface.surface1,
                      borderColor: surface.border,
                      opacity: pressed ? 0.92 : 1,
                    },
                  ]}
                >
                  <ExpoImage
                    source={
                      row.image_url
                        ? { uri: row.image_url }
                        : { uri: pickProductArt(row.name) }
                    }
                    style={styles.resultImage}
                    contentFit="cover"
                    transition={120}
                    recyclingKey={row.product_id}
                  />
                  <View style={styles.resultBody}>
                    <Text numberOfLines={2} style={[styles.resultName, { color: surface.textPrimary }]}>
                      {row.name}
                    </Text>
                    <Pressable
                      onPress={() =>
                        navigation.navigate('StoreDetail', {
                          storeId: row.store_id,
                          storeName: row.store_name,
                        })
                      }
                      accessibilityRole="button"
                      accessibilityLabel={`Browse ${row.store_name}`}
                      style={styles.storeTap}
                    >
                      <Text numberOfLines={1} style={[styles.resultStore, { color: surface.textSecondary }]}>
                        🏪 {row.store_name}
                        {row.category_name ? ` · ${row.category_name}` : ''}
                      </Text>
                    </Pressable>
                    <View style={styles.priceRow}>
                      <Text style={[styles.resultPrice, { color: surface.textPrimary }]}>
                        {formatPrice(row.selling_price_paise)}
                      </Text>
                      {off > 0 && (
                        <>
                          <Text style={[styles.resultMrp, { color: surface.textMuted }]}>
                            {formatPrice(row.mrp_paise)}
                          </Text>
                          <View style={styles.offPill}>
                            <Text style={styles.offText}>{off}% OFF</Text>
                          </View>
                        </>
                      )}
                    </View>
                    <View style={styles.metaRow}>
                      <View
                        style={[
                          styles.stockPill,
                          {
                            backgroundColor:
                              row.available_to_sell > 0
                                ? 'rgba(12,131,31,0.12)'
                                : 'rgba(220,38,38,0.12)',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.stockPillText,
                            {
                              color:
                                row.available_to_sell > 0
                                  ? BRAND_COLORS.electricGreen
                                  : STATUS_RED,
                            },
                          ]}
                        >
                          {row.available_to_sell > 0
                            ? `In stock · ${row.unit_label}`
                            : 'Out of stock'}
                        </Text>
                      </View>
                      {row.available_to_sell > 0 ? (
                        <Pressable
                          onPress={() => quickAddRow(row)}
                          accessibilityRole="button"
                          accessibilityLabel={`Add ${row.name} to basket`}
                          style={({ pressed }) => [
                            styles.quickAddBtn,
                            { opacity: pressed ? 0.85 : 1 },
                          ]}
                        >
                          {inCartQty(row.product_id, row.store_id) > 0 ? (
                            <Text style={styles.quickAddQty}>
                              {inCartQty(row.product_id, row.store_id)}
                            </Text>
                          ) : null}
                          <Ionicons
                            name="add"
                            size={16}
                            color={BRAND_COLORS.charcoalBlack}
                          />
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </>
        )}
      </ScrollView>

      {/* Cross-platform replace-cart confirm (CR r1): Alert.alert is a
          no-op on react-native-web — this Modal completes the flow everywhere */}
      <Modal
        visible={replaceConfirm !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setReplaceConfirm(null)}
      >
        <Pressable
          style={[styles.modalScrim, { backgroundColor: surface.overlayScrim }]}
          onPress={() => setReplaceConfirm(null)}
        >
          <Pressable
            style={[styles.modalCard, { backgroundColor: surface.surface1, borderColor: surface.border }]}
            onPress={() => undefined}
          >
            <Text style={[styles.modalTitle, { color: surface.textPrimary }]}>
              Items from another store
            </Text>
            <Text style={[styles.modalBody, { color: surface.textSecondary }]}>
              {`Your cart has items from ${cartStoreName ?? 'another store'}. Replace them with items from this store (${replaceConfirm?.storeName ?? ''})?`}
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel replace"
                onPress={() => setReplaceConfirm(null)}
                style={[styles.modalCancel, { borderColor: surface.border }]}
              >
                <Text style={{ color: surface.textPrimary, fontWeight: '700' }}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Replace cart with this store's items"
                onPress={() => {
                  const confirmed = replaceConfirm;
                  setReplaceConfirm(null);
                  if (confirmed) replaceCartWithItem(confirmed.payload);
                }}
                style={styles.modalReplace}
              >
                <Text style={{ color: BRAND_COLORS.charcoalBlack, fontWeight: '800' }}>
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

const STATUS_RED = '#EF4444';

const styles = StyleSheet.create({
  safe: { flex: 1 },
  filterRow: { marginBottom: SPACING.xs },
  filterScroll: { gap: SPACING.xs, alignItems: 'center', paddingVertical: 2 },
  filterChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  filterChipText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '700' },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  stockPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.full,
  },
  stockPillText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '700' },
  quickAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.md,
    minWidth: 44,
    justifyContent: 'center',
  },
  quickAddQty: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.charcoalBlack,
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
  searchField: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.pureWhite, // white bar, golden border, yellow text
    borderWidth: 2,
    borderColor: BRAND_COLORS.goldenYellow,
  },
  searchInput: { flex: 1, fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '700', paddingVertical: 0 },
  scrollContent: { padding: SPACING.screenPadding, paddingBottom: SPACING.xxl },
  sectionBlock: { marginBottom: SPACING.lg },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: TYPOGRAPHY.titleMd.fontSize, fontWeight: '700', marginBottom: SPACING.sm },
  clearText: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '600' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  chipText: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '600' },
  mascotBlock: { alignItems: 'center', paddingVertical: SPACING.xl },
  mascotImage: { width: 120, height: 110 },
  mascotTitle: { fontSize: TYPOGRAPHY.headlineMd.fontSize, fontWeight: '800', marginTop: SPACING.sm },
  mascotSub: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    textAlign: 'center',
    marginTop: SPACING.xs,
    lineHeight: 18,
  },
  intentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
    marginBottom: SPACING.xs,
  },
  intentChipText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '700' },
  resultCount: { fontSize: TYPOGRAPHY.bodySm.fontSize, marginBottom: SPACING.sm },
  resultCard: {
    flexDirection: 'row',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    marginBottom: SPACING.sm,
  },
  resultImage: { width: 72, height: 72, borderRadius: RADII.md, backgroundColor: 'rgba(0,0,0,0.06)' },
  resultBody: { flex: 1, gap: 3 },
  resultName: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '700', lineHeight: 19 },
  storeTap: { flexShrink: 1, alignSelf: 'flex-start' },
  resultStore: { fontSize: TYPOGRAPHY.captionMin.fontSize },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, marginTop: 2 },
  resultPrice: { fontSize: TYPOGRAPHY.titleMd.fontSize, fontWeight: '800' },
  resultMrp: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    textDecorationLine: 'line-through',
  },
  offPill: {
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  offText: { fontSize: 10, fontWeight: '800', color: BRAND_COLORS.charcoalBlack },
  stockText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '600' },
  modalScrim: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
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

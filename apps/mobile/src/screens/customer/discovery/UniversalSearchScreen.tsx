import { trackSearch } from '@/core/analytics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { translateTemplate } from '@/i18n/phrases';
import { ActivityIndicator, Image, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BRAND_COLORS, RADII, SURFACE_CREAM, TYPOGRAPHY, brandAlpha } from '@zaff-it/shared/tokens';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { getSpeechRecognition } from '@/core/voice/speechRecognition';
import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { ErrorRetryBanner, LoadingSkeleton } from '@/components/StateViews';
import { NoResultsState } from '@/components/EdgeStates';
import { WebCatalogueRail } from '@/features/search/components/WebCatalogueRail';
import { useWebCatalogue } from '@/features/search/hooks/useWebCatalogue';
import type { CustomerStackParamList } from '@/navigation/types';
import { resolveInitialQuery } from '@/core/navigation/deepLinkPaths';
import type { ProductDetailInput } from '@/screens/customer/discovery/ProductDetailScreen';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { styles } from './searchStyles';
import { SearchResultCard } from './SearchResultCard';
import { SearchFilterBar } from './SearchFilterBar';
import {
  INTENT_HINTS,
  SEARCH_PAGE_SIZE,
  SUGGESTED_PROMPTS,
  dietParam,
  mapSearchRow as mapRow,
  type SearchDietFilter,
  type SearchRow,
  type SearchSortMode,
  type SponsoredRow,
} from './searchData';
import { formatPaise } from '@zaff-it/shared/money';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';

const RECENTS_KEY = 'zaff_search_recents_v1';

export const UniversalSearchScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const route = useRoute<{
    key: string;
    name: 'UniversalSearch';
    params?: { initialQuery?: string; initialStoreId?: string };
  }>();

  // W29 P4: search is a customer surface → founder-reference cream language
  const surface = SURFACE_CREAM;
  const t = getTranslation(useAppStore((st) => st.language));
  // W27 quick-add from result cards (single-store basket enforced in store)
  const addToCart = useAppStore((s) => s.addToCart);
  const cartItems = useAppStore((s) => s.cartItems);
  const inCartQty = (productId: string, storeId: string) =>
    cartItems
      .filter((i) => i.productId === productId && i.storeId === storeId)
      .reduce((sum, i) => sum + i.quantity, 0);

  const [query, setQuery] = useState(resolveInitialQuery(route.params as Record<string, unknown>));
  // Shop suggestion deep-link: scope results to that store's products (the
  // search_products WHERE clause never matches store NAMES, only p_store_id).
  // W27: also settable in-screen via the store filter chips.
  const [storeScope, setStoreScope] = useState<string | null>(route.params?.initialStoreId ?? null);
  // W27 client-side result sort: relevance = server order (best match first)
  const [sortMode, setSortMode] = useState<SearchSortMode>('relevance');
  /*
   * The diet filter is the one filter that cannot be applied to the rows we hold:
   * a page is 40 rows, and filtering those would answer "veg of the first forty"
   * while the header still said the true total. It goes to the server, like the
   * sort does, so the count and the list agree.
   */
  const [dietFilter, setDietFilter] = useState<SearchDietFilter>('all');
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceHint, setVoiceHint] = useState<string | null>(null);
  const [rows, setRows] = useState<SearchRow[]>([]);
  /*
   * A2 — paging past the 40-row cap (migration 088).
   *
   * `totalCount` is the server's pre-pagination match count, which is what lets
   * the screen say "showing 40 of 312" instead of implying it found 40 things.
   * The old behaviour was worse than a silent cap: it printed "40 results" as if
   * that were the answer.
   */
  const [totalCount, setTotalCount] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [sponsored, setSponsored] = useState<SponsoredRow[]>([]);
  // Per-session viewer salt (impressions dedup per 10-min bucket): lazy state, not
  // a ref — Math.random() inside a render body is impure.
  const [viewerSalt] = useState(() => `vs-${Math.random().toString(36).slice(2, 10)}`);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recents, setRecents] = useState<string[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // race guard (CR r1): only the LATEST runSearch may commit state — a slow
  // stale response (older query / old scope) can never overwrite fresh ones
  const searchSeqRef = useRef(0);
  const inputRef = useRef<TextInput | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(RECENTS_KEY)
      .then((raw) => {
        if (raw) setRecents(JSON.parse(raw) as string[]);
      })
      .catch(() => undefined);
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 350);
    // Deep-link search: home submit / voice flow arrive with initialQuery —
    // results must show immediately, not an idle screen.
    // Store-scoped deep-link (shop suggestion) may arrive with NO query —
    // an empty p_query matches every row of the scoped store.
    if (query.trim() || route.params?.initialStoreId) {
      void runSearchRef.current?.(query.trim());
    }
    return () => {
      clearTimeout(focusTimer);
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // Deliberate: the deep-link query is read ONCE on mount. Re-running on
    // `route.params` would re-search every time the screen re-renders with the
    // same params and fight whatever the user has typed since.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    const SR = getSpeechRecognition();
    if (!SR) {
      // Native (and browsers without SpeechRecognition): the phone keyboard's own
      // mic does the voice typing — open the keyboard and say so.
      setVoiceHint(t.voiceKeyboardHint);
      inputRef.current?.focus();
      return;
    }
    if (voiceListening) return;
    setVoiceHint(null);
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

  const runSearchRef = useRef<((q: string, scopeOverride?: string | null) => Promise<void>) | null>(
    null,
  );
  const runSearch = useCallback(
    async (q: string, scopeOverride?: string | null) => {
      const seq = ++searchSeqRef.current;
      // effective scope for THIS run (explicit override wins over state)
      const effectiveScope = scopeOverride !== undefined ? scopeOverride : storeScope;
      const stale = () => seq !== searchSeqRef.current;
      if (!isSupabaseConfigured()) {
        if (stale()) return;
        setErrorMsg(OFFLINE_MESSAGE);
        setRows([]);
        setTotalCount(0);
        return;
      }
      if (stale()) return;
      setLoading(true);
      setErrorMsg(null);
      try {
        const { data, error } = await withTimeout(
          supabase.rpc('search_products', {
            p_query: q.trim().length > 0 ? q.trim() : null,
            p_store_id: effectiveScope,
            p_category_id: null,
            p_limit: SEARCH_PAGE_SIZE,
            p_offset: 0,
            /*
             * A2 — the sort is the SERVER's now. Sorting the first page client-side
             * answered "cheapest of what I happened to receive", which on a broad
             * query is not the cheapest product. 'relevance' is null on purpose:
             * the RPC's default order is the ranked one, and passing the word would
             * imply the client knows better.
             */
            p_sort: sortMode === 'relevance' ? null : sortMode,
            p_diet: dietParam(dietFilter),
          }),
        ).catch(() => ({ data: null, error: new Error('timeout') }));
        if (stale()) return;
        if (error) {
          setErrorMsg(error.message);
          setRows([]);
          setTotalCount(0);
          return;
        }
        const mapped = ((data ?? []) as Array<Record<string, unknown>>).map(mapRow);
        // total_count is identical on every row of a page (window function); an
        // empty page has none, which correctly reads as "no matches".
        const total = Math.trunc(
          Number((data as Array<Record<string, unknown>> | null)?.[0]?.total_count ?? 0),
        );
        setRows(mapped);
        setTotalCount(total);
        // Fires `search` and, when nothing matched, `search_no_results`: a query with
        // no results is the catalogue research this business would otherwise never get.
        trackSearch(q, total);

        // W4c Zaff Ads: admin-approved sponsored placements (always labelled).
        try {
          const { data: adRows } = await withTimeout(
            supabase.rpc('get_sponsored_search', {
              p_query: q.trim(),
            }),
          ).catch(() => ({ data: null }));
          if (stale()) return;
          const adList = (adRows ?? []) as unknown as SponsoredRow[];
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
        setTotalCount(0);
      } finally {
        if (!stale()) setLoading(false);
      }
      // `sortMode` re-runs the query because the sort is the server's now (A2).
    },
    [storeScope, sortMode, dietFilter, viewerSalt],
  );

  // Latest-ref synced in an effect: render-body ref writes break compiler memoisation.
  useEffect(() => {
    runSearchRef.current = runSearch;
  }, [runSearch]);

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

  /**
   * A2 — append the next page.
   *
   * Deliberately a *separate* function from `runSearch`, for three reasons:
   *
   *  1. It must not clear `rows` — the customer is looking at them.
   *  2. It must not re-run the sponsored-impression loop, or every page-two
   *     scroll would count a new impression for the same ad.
   *  3. It must not bump `searchSeqRef` in a way that makes the in-flight first
   *     page think it is stale, so it takes its own guard: a page-two request is
   *     discarded if the query, scope or sort changed underneath it.
   */
  const pageGuardRef = useRef({
    q: '',
    scope: null as string | null,
    sort: 'relevance',
    diet: 'all' as SearchDietFilter,
  });
  const canLoadMore = rows.length > 0 && rows.length < totalCount && !loading && !loadingMore;
  const loadMore = useCallback(async () => {
    if (loading || loadingMore || rows.length === 0 || rows.length >= totalCount) return;
    const q = query.trim();
    pageGuardRef.current = { q, scope: storeScope, sort: sortMode, diet: dietFilter };
    const guard = pageGuardRef.current;
    setLoadingMore(true);
    try {
      const { data, error } = await withTimeout(
        supabase.rpc('search_products', {
          p_query: q.length > 0 ? q : null,
          p_store_id: storeScope,
          p_category_id: null,
          p_limit: SEARCH_PAGE_SIZE,
          p_offset: rows.length,
          p_sort: sortMode === 'relevance' ? null : sortMode,
          p_diet: dietParam(dietFilter),
        }),
      ).catch(() => ({ data: null, error: new Error('timeout') }));
      // The query/scope/sort must still be the ones this page was requested for.
      const same =
        guard.q === pageGuardRef.current.q &&
        guard.scope === pageGuardRef.current.scope &&
        guard.sort === pageGuardRef.current.sort &&
        guard.diet === pageGuardRef.current.diet;
      if (!same) return;
      if (error) {
        setErrorMsg(error.message);
        return;
      }
      const next = ((data ?? []) as Array<Record<string, unknown>>).map(mapRow);
      /*
       * De-duplicate on (product, store): the ORDER BY ends in product_id, but a
       * row can move between pages if stock changes mid-scroll. A duplicate key
       * is a React warning and a double-rendered card, and both are cheap to
       * avoid here.
       */
      setRows((prev) => {
        const seen = new Set(prev.map((r) => `${r.product_id}:${r.store_id}`));
        return [...prev, ...next.filter((r) => !seen.has(`${r.product_id}:${r.store_id}`))];
      });
      const total = Math.trunc(
        Number((data as Array<Record<string, unknown>> | null)?.[0]?.total_count ?? totalCount),
      );
      setTotalCount(total);
    } catch {
      setErrorMsg('Could not load more results. Please try again.');
    } finally {
      setLoadingMore(false);
    }
  }, [loading, loadingMore, rows, totalCount, query, storeScope, sortMode, dietFilter]);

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
    navigation.navigate('ProductDetail', { productId: payload.product_id, product: payload });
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
    navigation.navigate('ProductDetail', { productId: payload.product_id, product: payload });
  };

  const formatPrice = (paise: number) => formatPaise(paise);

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
    addToCart(payload);
  };

  /*
   * A2 — there is no `sortedRows` any more.
   *
   * The four sort chips used to re-order the page the client happened to hold.
   * That is not a sort of the results, it is a sort of the first 40 of them, and
   * the two only agree by luck. `p_sort` moved it to the server, where the ORDER
   * BY sees every matching row before the LIMIT. The rows come back in the order
   * they must be rendered, so rendering `rows` directly is now correct.
   */
  const visibleRows = rows;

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
  /*
   * A miss is worth a second question: does the internet know this thing? Only
   * asked when our own catalogue answered nothing, never for the idle state, and
   * never rendered as a product — see `WebCatalogueRail`.
   */
  const missState = !loading && rows.length === 0 && query.trim().length >= 3;
  const webCatalogue = useWebCatalogue(query, missState);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: surface.background }]}>
      {/* Search header */}
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        <Pressable
          onPress={() => {
            if (navigation.canGoBack()) navigation.goBack();
            else navigation.navigate('CustomerTabs' as never);
          }}
          accessibilityRole="button"
          accessibilityLabel={t.a11yBack}
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={22} color={surface.textPrimary} />
        </Pressable>
        <View style={styles.searchField}>
          <Ionicons name="search" size={18} color={surface.textSecondary} />
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={onChangeQuery}
            onSubmitEditing={() => rememberRecent(query)}
            autoFocus
            selectionColor={BRAND_COLORS.goldInkDeep}
            placeholder={t.searchNeedIt}
            placeholderTextColor={surface.textMuted}
            returnKeyType="search"
            style={[styles.searchInput, { color: surface.textPrimary }]}
            accessibilityLabel={t.searchNeedIt}
          />
          {query.length > 0 && (
            <Pressable
              hitSlop={10}
              onPress={() => {
                setQuery('');
                setRows([]);
                runSearch('');
              }}
              accessibilityRole="button"
              accessibilityLabel={t.exploreClearSearch}
            >
              <Ionicons name="close-circle" size={18} color={surface.textMuted} />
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
            accessibilityLabel={t.searchVoiceA11y}
            style={{ paddingHorizontal: 2 }}
          >
            <Ionicons name="mic-outline" size={18} color={BRAND_COLORS.goldenYellow} />
          </Pressable>
        </View>
      </View>

      {voiceHint ? (
        <Text style={[styles.voiceHint, { color: surface.textMuted }]}>{voiceHint}</Text>
      ) : null}

      {errorMsg ? (
        <ErrorRetryBanner
          message={errorMsg}
          retryLabel={t.retryBtn}
          onRetry={() => runSearch(query)}
          mode="light"
        />
      ) : null}

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {loading ? (
          <LoadingSkeleton rows={5} mode="light" />
        ) : showIdleState ? (
          <>
            {recents.length > 0 && (
              <View style={styles.sectionBlock}>
                <View style={styles.sectionRow}>
                  <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
                    {t.searchRecent}
                  </Text>
                  <Pressable
                    hitSlop={10}
                    onPress={() => {
                      setRecents([]);
                      AsyncStorage.removeItem(RECENTS_KEY).catch(() => undefined);
                    }}
                    accessibilityRole="button"
                    /* "Clear" alone is ambiguous out of context: the query, the results, or
                       the history? */
                    accessibilityLabel={t.a11yClearRecents}
                  >
                    <Text style={[styles.clearText, { color: BRAND_COLORS.goldInkDeep }]}>
                      {t.searchClearHistory}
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
                      accessibilityRole="button"
                      accessibilityLabel={t.a11ySearchAgain.replace('{q}', r)}
                      style={[
                        styles.chip,
                        { backgroundColor: surface.surface1, borderColor: surface.border },
                      ]}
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
                {t.searchPrompt}
              </Text>
              <View style={styles.chipWrap}>
                {SUGGESTED_PROMPTS.map((p) => (
                  <Pressable
                    key={p.id}
                    onPress={() => {
                      setQuery(p.query);
                      runSearch(p.query);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={p.query}
                    style={[
                      styles.chip,
                      { backgroundColor: surface.surface1, borderColor: surface.border },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: surface.textPrimary }]}>{p.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.mascotBlock}>
              <Image
                source={require('../../../../assets/zaffy-mascot-v2.webp')}
                style={styles.mascotImage}
                resizeMode="contain"
              />
              <Text style={[styles.mascotTitle, { color: surface.textPrimary }]}>
                {t.zaffyChatGreeting}
              </Text>
              <Text style={[styles.mascotSub, { color: surface.textSecondary }]}>
                Type karo — milk, atta, doodh, sab mil jayega.{'\n'}
                Galat spelling bhi chal jayegi.
              </Text>
            </View>
          </>
        ) : rows.length === 0 ? (
          <>
            <WebCatalogueRail
              items={webCatalogue.items}
              checking={webCatalogue.checking}
              heading={t.searchWebHeading}
              actionLabel={t.searchWebRequest}
              onRequest={(name) => navigation.navigate('RequestIt', { initialRequest: name })}
              surface={surface}
            />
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
          </>
        ) : (
          <>
            {intentHint ? (
              <View
                style={[
                  styles.intentChip,
                  { backgroundColor: brandAlpha(0.12), borderColor: brandAlpha(0.35) },
                ]}
              >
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
                        backgroundColor: brandAlpha(0.1),
                        borderColor: brandAlpha(0.45),
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={translateTemplate('Sponsored: {x0}', language, {
                      x0: ad.headline,
                    })}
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
                        <Text
                          numberOfLines={1}
                          style={{
                            fontSize: TYPOGRAPHY.bodyMd.fontSize,
                            fontWeight: '900',
                            color: surface.textPrimary,
                          }}
                        >
                          {ad.headline}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={{
                            fontSize: TYPOGRAPHY.bodySm.fontSize,
                            color: surface.textMuted,
                            marginTop: 1,
                          }}
                        >
                          {ad.product_name} · {ad.store_name}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text
                          style={{
                            fontSize: TYPOGRAPHY.bodySm.fontSize,
                            fontWeight: '900',
                            color: surface.textPrimary,
                          }}
                        >
                          {formatPrice(ad.selling_price_paise)}
                        </Text>
                        <View
                          style={{
                            marginTop: 3,
                            paddingHorizontal: 6,
                            paddingVertical: 2,
                            borderRadius: RADII.full,
                            backgroundColor: BRAND_COLORS.goldenYellow,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 11,
                              fontWeight: '900',
                              color: BRAND_COLORS.charcoalBlack,
                            }}
                          >
                            SPONSORED
                          </Text>
                        </View>
                      </View>
                    </View>
                  </Pressable>
                ))
              : null}
            <SearchFilterBar
              surface={surface}
              sortMode={sortMode}
              onSortChange={setSortMode}
              dietFilter={dietFilter}
              onDietFilterChange={setDietFilter}
              storeChips={storeChips}
              storeScope={storeScope}
              onStoreScopeChange={switchStoreScope}
            />
            {/*
              A2 — the old line said "{rows.length} results" no matter how many
              matched, so a page-capped 40 looked like a complete answer. It now
              reports what is on screen against what exists.
            */}
            <Text style={[styles.resultCount, { color: surface.textSecondary }]}>
              {totalCount > rows.length
                ? `Showing ${rows.length} of ${totalCount} results`
                : `${totalCount} result${totalCount === 1 ? '' : 's'}`}
              {storeScope ? ' · in this store' : ' · searched all stores'}
            </Text>
            {visibleRows.map((row) => (
              <SearchResultCard
                key={`${row.product_id}-${row.store_id}`}
                row={row}
                surface={surface}
                inCartQty={inCartQty(row.product_id, row.store_id)}
                onOpen={() => openProduct(row)}
                onOpenStore={() =>
                  navigation.navigate('StoreDetail', {
                    storeId: row.store_id,
                    storeName: row.store_name,
                  })
                }
                onQuickAdd={() => quickAddRow(row)}
              />
            ))}
            {/*
              A2 — paging. A button rather than onEndReached auto-fetch: this is a
              ScrollView with a filter strip and sponsored cards above the list,
              its own scroll events are already doing work, and an accidental
              auto-page while scrolling past results is a query the customer did
              not ask for. One tap, one page, and it says how many are left.
            */}
            {canLoadMore ? (
              <Pressable
                onPress={() => void loadMore()}
                disabled={loadingMore}
                accessibilityState={{ disabled: loadingMore, busy: loadingMore }}
                accessibilityRole="button"
                accessibilityLabel={translateTemplate(
                  'Load more results, {x0} remaining',
                  language,
                  { x0: totalCount - rows.length },
                )}
                style={({ pressed }) => [
                  styles.loadMore,
                  {
                    borderColor: surface.border,
                    backgroundColor: surface.surface1,
                    opacity: pressed || loadingMore ? 0.85 : 1,
                  },
                ]}
              >
                {loadingMore ? (
                  <ActivityIndicator size="small" color={BRAND_COLORS.charcoalBlack} />
                ) : (
                  <Text style={[styles.loadMoreText, { color: surface.textPrimary }]}>
                    {t.searchShowMore.replace('{n}', String(totalCount - rows.length))}
                  </Text>
                )}
              </Pressable>
            ) : rows.length > 0 && totalCount > SEARCH_PAGE_SIZE ? (
              <Text style={[styles.endOfResults, { color: surface.textSecondary }]}>
                {t.searchAllResultsShown.replace('{n}', String(totalCount))}
              </Text>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

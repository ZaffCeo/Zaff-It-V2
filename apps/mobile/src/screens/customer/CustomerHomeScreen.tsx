import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CustomerStackParamList } from '@/navigation/types';
import { LinearGradient } from 'expo-linear-gradient';
import {
  BRAND_COLORS,
  BRAND_GRADIENTS,
  STATUS_COLORS,
  SURFACE_CREAM,
  pickProductArt,
} from '@zaff-it/shared/tokens';
import {
  computeLocalCartTotalsPaise,
  formatPaise,
  isUuid,
  useAppStore,
  type CartItem,
} from '@/store/useAppStore';
import { getTranslation } from '@/i18n/translations';
import { registerPushToken } from '@/integrations/notifications/push';
import { ensureFreshSession, isSupabaseConfigured, supabase, SUPABASE_FUNCTIONS_URL } from '@/core/api/supabase';
import {
  EmptyState,
  PrimaryButton,
} from '@/components/StateViews';
import { WELCOME_OFFERS } from '@/components/welcomeOffersConfig';
import {
  TOP_CATEGORIES,
  FALLBACK_STORES,
  FALLBACK_PRODUCTS,
  PROMO_SLIDES,
  type CatalogueProduct,
  type StoreInfo,
  type SponsoredStoreAd,
  type AdBanner,
} from '@/features/home/homeData';
/*
 * Grid chunking and the Ask Zaffy placement rule live in a pure module so they
 * can be unit-tested without React. This screen only consumes them.
 */
import { buildHomeRows, filterCatalogue, type HomeRow } from '@/features/home/homeRows';
import {
  loadCatalogue as loadCatalogueFromClient,
  wasAborted,
} from '@/features/home/catalogueLoader';
import { shouldShowEmptyShelf } from '@/features/home/shelfState';
import { styles } from '@/features/home/homeStyles';
import { HomeHeader } from '@/features/home/components/HomeHeader';
import { useParchi } from '@/features/home/hooks/useParchi';
import { GridRow, ThemedRow, BannerRow } from '@/features/home/components/HomeRows';
import type { SearchItem } from '@/components/SearchBar';
import { useCartFlight } from '@/core/navigation/useCartFlight';
import { useAutoHideBar } from '@/core/navigation/useAutoHideBar';
import { useBottomBarHeight } from '@/core/navigation/components/ZaffTabBar';
import type { CustomerTabParamList } from '@/navigation/types';


export const CustomerHomeScreen: React.FC = () => {
  const navigation =
    useNavigation<BottomTabNavigationProp<CustomerTabParamList> & NativeStackNavigationProp<CustomerStackParamList>>();
  const language = useAppStore((s) => s.language);
  const userId = useAppStore((s) => s.userId);

  const zone = useAppStore((s) => s.zone);
  const selectedAddressLabel = useAppStore((s) => s.selectedAddressLabel);
  const setPromoCode = useAppStore((s) => s.setPromoCode);
  const parchiRequestTick = useAppStore((s) => s.parchiRequestTick);
  const setParchiRequestTick = useAppStore((s) => s.setParchiRequestTick);
  const cartItems = useAppStore((s) => s.cartItems);
  const addToCart = useAppStore((s) => s.addToCart);
  const replaceCartWithItem = useAppStore((s) => s.replaceCartWithItem);
  const updateItemQuantity = useAppStore((s) => s.updateItemQuantity);
  const t = getTranslation(language);
  // W29 P4: customer home is a cream surface (founder reference language)
  const surface = SURFACE_CREAM;

  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  // ZaffCoin balance: live from wallet_ledger when a real session exists;
  // demo builds keep the established 425 display value.
  // Stitch home additions: launch coupon, Parchi/WhatsApp list matcher,
  // nearby stores, and a lightweight toast.
  const [homeToast, setHomeToast] = useState<string | null>(null);
  // AUDIT H5: derived from the store's promoCode — a cleared coupon can never
  // still show APPLIED (the old local flag survived external clears).
  const [cartPreviewOpen, setCartPreviewOpen] = useState(false);
  // Parchi lives in its own hook — see features/home/hooks/useParchi.ts.
  const [nearbyStores, setNearbyStores] = useState<StoreInfo[]>(FALLBACK_STORES);
  // W4c/Zaff Ads Phase 1: admin-approved, paid-or-free sponsored placements (always labelled).
  const [sponsoredStores, setSponsoredStores] = useState<SponsoredStoreAd[]>([]);
  const [adBanners, setAdBanners] = useState<AdBanner[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [promoIndex, setPromoIndex] = useState(0);
  /**
   * Which welcome offer the customer has picked, if any.
   *
   * This is local selection state only: picking an offer sets `promoCode` and
   * nothing else. Eligibility, minimums, the discount itself and duplicate
   * redemption are all decided by `cart-preview` / `checkout-create-order`.
   */
  const [selectedWelcomeCode, setSelectedWelcomeCode] = useState<string | null>(null);
  /**
   * First-order eligibility, as far as the *UI* is concerned.
   *
   * The welcome slider is marketing: showing it to a customer who has already
   * ordered wastes the top of the home screen and, worse, advertises a discount
   * they cannot get. So we ask the only question needed to decide visibility —
   * does this customer have any order at all?
   *
   * This is a presentation gate, not an authorization one. A customer who is
   * eligible here still gets their promo re-validated by `cart-preview` and
   * `checkout-create-order`; a customer who is hidden here simply does not see
   * the banner. Getting this wrong in the "show" direction costs a banner;
   * getting it wrong in the "hide" direction costs a sale, so the default while
   * loading is `hidden` and it resolves to visible only on a confirmed zero.
   *
   * Guests (no session) count as eligible: they cannot have ordered yet, and
   * the CTA path leads through sign-in where the server check runs anyway.
   */
  const [isFirstTimeCustomer, setIsFirstTimeCustomer] = useState(false);
  useEffect(() => {
    let cancelled = false;
    if (!isSupabaseConfigured()) {
      setIsFirstTimeCustomer(false);
      return;
    }
    if (!isUuid(userId)) {
      // Guest — cannot have a prior order.
      setIsFirstTimeCustomer(true);
      return;
    }
    const check = async () => {
      const { count, error } = await supabase
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .eq('customer_id', userId)
        .limit(1);
      if (cancelled) return;
      if (error) {
        // Fail closed: do not advertise a first-order discount we cannot verify.
        setIsFirstTimeCustomer(false);
        return;
      }
      setIsFirstTimeCustomer((count ?? 0) === 0);
    };
    void check();
    return () => {
      cancelled = true;
    };
  }, [userId]);
  const [products, setProducts] = useState<CatalogueProduct[]>(FALLBACK_PRODUCTS);

  // W33 Phase 1: "Your Usuals" — past orders ke snapshot se repeat rail.
  // Sirf ranked ids yahan; product ka naam/price aaj ke live catalogue se
  // aata hai, isliye purani price kabhi nahi dikhti.
  const [regularProductIds, setRegularProductIds] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    if (!isSupabaseConfigured() || !isUuid(userId)) {
      setRegularProductIds([]);
      return;
    }
    const loadRegulars = async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('id, created_at, order_items ( product_id, qty )')
        .eq('customer_id', userId)
        .order('created_at', { ascending: false })
        .limit(12);
      if (cancelled || error || !Array.isArray(data)) {
        if (!cancelled) setRegularProductIds([]);
        return;
      }
      // Recency-weighted tally — naya order purane se zyada weight rakhta hai.
      const score = new Map<string, number>();
      (data as Array<{ order_items?: Array<{ product_id?: unknown; qty?: unknown }> | null }>).forEach(
        (row, idx) => {
          const weight = data.length - idx;
          (row.order_items ?? []).forEach((item) => {
            if (typeof item.product_id !== 'string') return;
            const qty = Math.max(1, Math.trunc(Number(item.qty ?? 1)));
            score.set(
              item.product_id,
              (score.get(item.product_id) ?? 0) + weight * qty,
            );
          });
        },
      );
      const ranked = Array.from(score.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([productId]) => productId);
      if (!cancelled) setRegularProductIds(ranked);
    };
    void loadRegulars();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Ids ko live catalogue se match karo — discontinued/out-of-stock items
  // chupchaap chhod diye jaate hain, koi placeholder nahi.
  const regularProducts = useMemo<CatalogueProduct[]>(() => {
    if (regularProductIds.length === 0) return [];
    const byId = new Map(products.map((p) => [p.product_id, p]));
    return regularProductIds
      .map((productId) => byId.get(productId))
      .filter(
        (p): p is CatalogueProduct => p !== undefined && p.available_to_sell > 0,
      )
      .slice(0, 8);
  }, [regularProductIds, products]);

  // SearchBar dataset (founder design, Wave 16): live catalogue + stores +
  // categories feed the synonym-aware local suggestion engine.
  const searchBarItems = useMemo<SearchItem[]>(() => {
    const items: SearchItem[] = [];
    products.forEach((p) =>
      items.push({
        id: p.product_id,
        title: p.name,
        subtitle: p.store_name,
        type: 'product',
        keywords: [p.category_name, p.unit_label],
        isAvailable: p.available_to_sell > 0,
      }),
    );
    nearbyStores.forEach((st) =>
      items.push({
        id: st.id,
        title: st.name,
        subtitle: st.city,
        type: 'shop',
        isAvailable: st.is_open,
      }),
    );
    TOP_CATEGORIES.forEach((c) =>
      items.push({
        id: c.id,
        title: c.label,
        subtitle: c.sub,
        type: 'category',
        keywords: [c.id, c.sub],
      }),
    );
    return items;
  }, [products, nearbyStores]);

  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [wishlistIds, setWishlistIds] = useState<Record<string, boolean>>({});
  const [pendingSwitchItem, setPendingSwitchItem] = useState<Omit<
    CartItem,
    'quantity'
  > | null>(null);

  // Ask Zaffy AI modal state
  const [zaffyOpen, setZaffyOpen] = useState(false);
  const [zaffyPrompt, setZaffyPrompt] = useState('');
  const [zaffyReply, setZaffyReply] = useState<string | null>(null);
  const [zaffyLoading, setZaffyLoading] = useState(false);

  /*
   * Catalogue load.
   *
   * The fetch, the coercion and the failure branches live in
   * `features/home/catalogueLoader.ts`, where they are tested without a renderer.
   * This callback only maps a result to state.
   *
   * Three defects this shape fixes (each pinned by home-catalogue.test.ts):
   *  - a live store with no stock used to fall back to invented products
   *  - an RPC failure set the banner but left the previous rows on screen
   *  - a superseded load could overwrite a newer one (language switch)
   */
  const loadSeqRef = React.useRef(0);
  const loadCatalogue = useCallback(async () => {
    // Only the newest load may write. Every await inside the loader checks this.
    const seq = ++loadSeqRef.current;
    const isCancelled = () => seq !== loadSeqRef.current;

    if (!isSupabaseConfigured()) {
      setProducts(FALLBACK_PRODUCTS);
      setErrorMsg(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      const result = await loadCatalogueFromClient(supabase, { isCancelled });
      if (wasAborted(result)) return;

      switch (result.kind) {
        case 'ready':
          setProducts(result.products);
          break;
        case 'empty':
          // Honest empty shelf: no invented products, no error banner. The
          // list renders its own empty state.
          setProducts([]);
          break;
        case 'error':
          // No stale rows under an error banner — the grid must not look fine.
          setProducts([]);
          setErrorMsg(result.message);
          break;
        case 'unconfigured':
          setProducts(FALLBACK_PRODUCTS);
          break;
      }
    } catch {
      if (isCancelled()) return;
      setProducts([]);
      setErrorMsg(t.errorGeneric);
    } finally {
      if (!isCancelled()) setLoading(false);
    }
  }, [t.errorGeneric]);

  // W24: header bell retired — unread count no longer fetched here.
  // W26 #10: push token registration — post-login surface, fire-and-forget
  useEffect(() => {
    void registerPushToken();
  }, []);

  // Zaff Ads Phase 1: serving for AUTHENTICATED users only. RPCs are granted
  // to `authenticated` (anon gets 401 by design), so we gate on a real
  // session, re-fetch on auth state change, and record impressions so the
  // revenue/metrics path is exercised end-to-end.
  const adViewerSalt = React.useRef(`vs-${Math.random().toString(36).slice(2, 10)}`).current;
  const fetchZaffAds = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    const { data: sess } = await supabase.auth.getSession();
    if (!sess?.session?.user?.id) {
      setSponsoredStores([]);
      setAdBanners([]);
      return;
    }
    try {
      const [stRes, bnRes] = await Promise.all([
        supabase.rpc('get_sponsored_stores'),
        supabase.rpc('get_home_banner_ads'),
      ]);
      const stores = (!stRes.error && Array.isArray(stRes.data) ? (stRes.data as SponsoredStoreAd[]) : []);
      const banners = (!bnRes.error && Array.isArray(bnRes.data) ? (bnRes.data as AdBanner[]) : []);
      setSponsoredStores(stores);
      setAdBanners(banners);
      // Record impressions (server-side dedup per 10-min bucket) for the revenue path.
      for (const ad of stores) {
        void supabase.rpc('record_ad_event', {
          p_campaign_id: ad.campaign_id,
          p_event_type: 'impression',
          p_viewer_key: adViewerSalt,
        });
      }
      for (const b of banners) {
        void supabase.rpc('record_ad_event', {
          p_campaign_id: b.campaign_id,
          p_event_type: 'impression',
          p_viewer_key: adViewerSalt,
        });
      }
    } catch {
      // ads are optional — organic experience stays untouched
    }
  }, []);
  useEffect(() => {
    void fetchZaffAds();
    if (!isSupabaseConfigured()) return;
    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      void fetchZaffAds();
    });
    return () => {
      sub?.subscription?.unsubscribe?.();
    };
  }, [fetchZaffAds]);

  useEffect(() => {
    // Real nearby stores (Stores near you). Falls back to the
    // seeded Makrana pilot stores when the backend isn't wired.
    if (!isSupabaseConfigured()) return;
    void (async () => {
      try {
        const { data } = await supabase
          .from('stores')
          .select('id, name, address_line1, city, is_open, prep_time_minutes, min_order_paise')
          .eq('is_active', true)
          .order('name')
          .limit(6);
        if (data && data.length > 0) setNearbyStores(data as StoreInfo[]);
      } catch {
        // keep fallback stores
      }
    })();
  }, []);

  useEffect(() => {
    if (!homeToast) return;
    const id = setTimeout(() => setHomeToast(null), 3200);
    return () => clearTimeout(id);
  }, [homeToast]);

  // Wallet "Upload list" mission jumps here and opens the list modal.
  useEffect(() => {
    const id = setInterval(
      () => setPromoIndex((i) => (i + 1) % PROMO_SLIDES.length),
      4200,
    );
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    loadCatalogue();
  }, [loadCatalogue]);

  /*
   * Is the customer looking at a filtered view? Decides which empty state to
   * show: "nothing in stock" (no stock at all) versus "no matches" (the
   * filter found nothing). Undefined filter props mean "no filter".
   */
  const hasActiveFilter = selectedCategory !== 'All' || searchQuery.trim() !== '';

  /* Category chip + search box, loose in both directions (see homeRows.ts). */
  const filteredProducts = useMemo(
    () => filterCatalogue(products, selectedCategory, searchQuery),
    [products, selectedCategory, searchQuery],
  );

  /*
   * Chunk into grid rows and place the Ask Zaffy CTA.
   *
   * The rule — and the reason it is a *minimum* depth rather than an exact row —
   * lives in `homeRows.ts`, next to the tests that pin it. Production serves a
   * six-item catalogue, and the first version of this rule required eight
   * products, so the banner never rendered where it mattered.
   */
  const homeRows = useMemo<HomeRow[]>(() => buildHomeRows(filteredProducts), [filteredProducts]);

  /* Fly-to-cart wiring. The ref is registered per product so a token leaves from
   * the card that was tapped, not from the first card in the grid.
   */
  const cartFlight = useCartFlight();

  /*
   * Bottom bar auto-hide. One handler, handed to whichever list this platform
   * renders (FlatList on web, FlashList on native) — both accept the same
   * `onScroll` signature, so no branching is needed at the call site.
   */
  const onScrollChrome = useAutoHideBar();
  /*
   * The dock floats over the list now, so the list has to end *below* it or the
   * last row sits under the dock and the space under that row looks empty.
   */
  const bottomBarHeight = useBottomBarHeight();

  const handleAddItem = (item: CatalogueProduct) => {
    const payload: Omit<CartItem, 'quantity'> = {
      productId: item.product_id,
      storeId: item.store_id,
      storeName: item.store_name,
      name: item.name,
      unitLabel: item.unit_label,
      unitPricePaise: item.selling_price_paise,
      mrpPaise: item.mrp_paise,
      /*
       * Carried into the basket so the pill's thumbnail can show the real product
       * instead of the emoji fallback. Every other add path already sends it;
       * home and category were the two that dropped it, which is why the same
       * product looked like a photo on Explore and a banana emoji at home.
       */
      imageUrl: item.image_url ?? null,
    };
    const res = addToCart(payload);
    if (res.switchedStore) {
      setPendingSwitchItem(payload);
    } else {
      /*
       * Only fly when the item actually landed in the basket. A store switch
       * opens a confirm sheet instead, and animating into the cart at that point
       * would promise something the user has not agreed to yet.
       */
      cartFlight.launch({
        kind: 'add',
        productId: item.product_id,
        glyph: pickProductArt(item.name),
      });
    }
  };

  const toggleWishlist = (productId: string) => {
    setWishlistIds((prev) => ({
      ...prev,
      [productId]: !prev[productId],
    }));
  };


  /*
   * Parchi: photo → OCR, pasted list → catalogue matches, matches → cart.
   * All of it lives in the hook; these aliases keep the JSX below readable.
   */
  const {
    open: parchiOpen,
    setOpen: setParchiOpen,
    close: closeParchi,
    text: parchiText,
    setText: setParchiText,
    tab: parchiTab,
    setTab: setParchiTab,
    note: parchiNote,
    setNote: setParchiNote,
    parsing: parchiParsing,
    matches: parchiMatches,
    ocrBusy,
    voiceListening,
    pickAndOcr,
    parse: parseParchiList,
    bumpQty: bumpParchiQty,
    addMatchesToCart: addParchiMatchesToCart,
    startVoice,
  } = useParchi({ t, products, addToCart, toast: setHomeToast });

  useEffect(() => {
    if (parchiRequestTick > 0) {
      setParchiRequestTick(0);
      setParchiOpen(true);
    }
  }, [parchiRequestTick, setParchiRequestTick, setParchiOpen]);



  const openZaffyWithPrompt = (presetPrompt: string) => {
    // Zaffy v14: full chat screen (history, tools, confirmations) replaces the inline modal.
    navigation.navigate('ZaffyChat', { initialQuery: presetPrompt || undefined });
  };

  const handleAskZaffy = async () => {
    const trimmed = zaffyPrompt.trim();
    if (trimmed.length === 0) return;

    if (!isSupabaseConfigured()) {
      setZaffyReply(
        t.homeZaffyDemoReply,
      );
      return;
    }

    setZaffyLoading(true);
    try {
      // Guarantee a fresh bearer: refresh proactively when the stored access
      // token is expired or about to expire (root-cause fix for the reported
      // "Invalid or expired Supabase JWT" error on Zaffy).
      const fresh = await ensureFreshSession();
      const response = await fetch(`${SUPABASE_FUNCTIONS_URL}/zaffy-ai-assistant`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${fresh.token}`,
        },
        body: JSON.stringify({
          query: trimmed,
          // Backend zod enum: 'en-IN' | 'hi' | 'hinglish'. (Earlier code sent
          // 'hi-IN', which the backend rejected with 400 for Hindi users.)
          locale: language === 'hi' ? 'hi' : language === 'hi-Latn' ? 'hinglish' : 'en-IN',
          ...(products[0]?.store_id ? { store_id: products[0].store_id } : {}),
        }),
      });
      const json = (await response.json()) as { reply?: string; error?: { message?: string } };

      if (response.status === 401) {
        // One explicit refresh + retry; if it still 401s, the session is dead —
        // guide re-login instead of showing a raw token error.
        if (fresh.mode === 'user') {
          try {
            const { data: refreshed } = await supabase.auth.refreshSession();
            const retryToken = refreshed.session?.access_token;
            if (retryToken) {
              const retry = await fetch(`${SUPABASE_FUNCTIONS_URL}/zaffy-ai-assistant`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${retryToken}`,
                },
                body: JSON.stringify({
                  query: trimmed,
                  locale: language === 'hi' ? 'hi' : language === 'hi-Latn' ? 'hinglish' : 'en-IN',
                  ...(products[0]?.store_id ? { store_id: products[0].store_id } : {}),
                }),
              });
              if (retry.ok) {
                const retryJson = (await retry.json()) as { reply?: string };
                if (retryJson.reply) {
                  setZaffyReply(retryJson.reply);
                  return;
                }
              }
            }
          } catch {
            // fall through to re-auth guidance
          }
          setZaffyReply(
            t.homeZaffySessionExpired,
          );
          return;
        }
        setZaffyReply(json.reply ?? json.error?.message ?? t.errorGeneric);
        return;
      }

      setZaffyReply(json.reply ?? json.error?.message ?? t.errorGeneric);
    } catch {
      setZaffyReply(t.errorGeneric);
    } finally {
      setZaffyLoading(false);
    }
  };

  const totals = computeLocalCartTotalsPaise(cartItems, zone);
  const totalCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);
  const freeDeliveryThresholdPaise = Math.trunc(zone.freeDeliveryThresholdPaise);
  const remainingForFreePaise = Math.max(0, freeDeliveryThresholdPaise - totals.subtotalPaise);

  /**
   * One place that decides whether the welcome slider appears.
   *
   * Requires all three: a configured backend (otherwise eligibility is unknown
   * and the marketing claim is unverifiable), a confirmed first-time customer,
   * and at least one offer configured.
   */
  const showWelcomeOffers =
    isSupabaseConfigured() && isFirstTimeCustomer && WELCOME_OFFERS.length > 0;

  /** Select handler: sets the code locally, never computes a discount. */
  const handleWelcomeSelect = useCallback(
    (code: string) => {
      setSelectedWelcomeCode(code);
      setPromoCode(code);
      setHomeToast(`${code} selected — discount is applied at checkout`);
    },
    [setPromoCode, setHomeToast],
  );


  /**
   * One row of the home list.
   *
   * A `pair` is a normal grid row: two cards with `flex: 1`, so the row fills
   * the content width and a lone last card keeps its half. A `banner` row is
   * the full-width Ask Zaffy CTA — it is the reason the grid is chunked into
   * rows instead of using `numColumns`.
   */
  /*
   * One row of the home feed.
   *
   * Row *shapes* live in `features/home/components/HomeRows.tsx`. What stays here
   * is the wiring — which cart line a product has, which handler fires.
   */
  const cartLine = (productId: string) => cartItems.find((c) => c.productId === productId);

  const renderHomeRow = ({ item }: { item: HomeRow }) => {
    if (item.kind === 'banner') {
      return <BannerRow onPress={() => openZaffyWithPrompt('Mujhe ye chahiye')} />;
    }
    return (
      <GridRow
        items={item.items}
        cartLine={cartLine}
        wishlistIds={wishlistIds}
        onToggleWishlist={toggleWishlist}
        onAdd={handleAddItem}
        onChangeQuantity={updateItemQuantity}
        cartFlight={cartFlight}
        t={t}
        surface={surface}
      />
    );
  };

  const renderThemedRow = (
    title: string,
    icon: keyof typeof Ionicons.glyphMap,
    items: CatalogueProduct[],
    badge?: string,
  ) => (
    <ThemedRow
      title={title}
      icon={icon}
      items={items}
      badge={badge}
      cartLine={cartLine}
      onAdd={handleAddItem}
      onChangeQuantity={updateItemQuantity}
      onOpenDetail={(item) => navigation.navigate('ProductDetail', { product: item })}
      // Still untranslated here on purpose: this commit is a pure move. The
      // string becomes a dictionary key in the next one.
      emptyLabel={t.homeEmptySection}
      surface={surface}
    />
  );

  // Header is its own component now (features/home/components/HomeHeader).
  const renderListHeader = () => (
    <HomeHeader
      navigation={navigation}
      t={t}
      surface={surface}
      zone={zone}
      selectedAddressLabel={selectedAddressLabel}
      products={products}
      searchBarItems={searchBarItems}
      searchQuery={searchQuery}
      setSearchQuery={setSearchQuery}
      setSelectedCategory={setSelectedCategory}
      setHomeToast={setHomeToast}
      openZaffyWithPrompt={openZaffyWithPrompt}
      handleWelcomeSelect={handleWelcomeSelect}
      renderThemedRow={renderThemedRow}
      totals={totals}
      showWelcomeOffers={showWelcomeOffers}
      loading={loading}
      errorMsg={errorMsg}
      loadCatalogue={loadCatalogue}
      selectedCategory={selectedCategory}
      selectedWelcomeCode={selectedWelcomeCode}
      regularProducts={regularProducts}
      nearbyStores={nearbyStores}
      sponsoredStores={sponsoredStores}
      adBanners={adBanners}
      adViewerSalt={adViewerSalt}
      promoIndex={promoIndex}
      formatPaise={formatPaise}
      startVoice={startVoice}
      setParchiTab={setParchiTab}
      setParchiOpen={setParchiOpen}
    />
  );
  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: surface.canvasLowest }]}
      edges={['top', 'left', 'right']}
    >
      {Platform.OS === 'web' ? (
        <FlatList
          data={loading ? [] : homeRows}
          keyExtractor={(item) => item.key}
          renderItem={renderHomeRow}
          onScroll={onScrollChrome}
          scrollEventThrottle={16}
          ListHeaderComponent={renderListHeader()}
          ListEmptyComponent={
            // One message per event: the banner owns failures, the card owns
            // a genuinely empty shelf.
            shouldShowEmptyShelf({ loading, errorMsg }) ? (
              <View style={styles.emptyPad}>
                {/*
                 * The home grid, not the cart. This used to render the cart's
                 * empty copy ("Your cart is empty") on a screen that has no
                 * cart, whenever the catalogue came back empty.
                 */}
                <EmptyState
                  icon={
                    hasActiveFilter ? 'search-outline' : 'storefront-outline'
                  }
                  title={hasActiveFilter ? t.noResultsTitle : t.emptyCatalogueTitle}
                  subtitle={hasActiveFilter ? t.noResultsSubtitle : t.emptyCatalogueSubtitle}
                  ctaLabel={hasActiveFilter ? undefined : t.emptyCatalogueCta}
                  onCtaPress={hasActiveFilter ? undefined : loadCatalogue}
                  mode="light"
                />
              </View>
            ) : null
          }
          contentContainerStyle={[styles.listContent, { paddingBottom: bottomBarHeight }]}
          showsVerticalScrollIndicator={false}
        />
      ) : (
        <FlashList
          data={loading ? [] : homeRows}
          keyExtractor={(item) => item.key}
          renderItem={renderHomeRow}
          onScroll={onScrollChrome}
          scrollEventThrottle={16}
          ListHeaderComponent={renderListHeader()}
          ListEmptyComponent={
            // One message per event: the banner owns failures, the card owns
            // a genuinely empty shelf.
            shouldShowEmptyShelf({ loading, errorMsg }) ? (
              <View style={styles.emptyPad}>
                {/*
                 * The home grid, not the cart. This used to render the cart's
                 * empty copy ("Your cart is empty") on a screen that has no
                 * cart, whenever the catalogue came back empty.
                 */}
                <EmptyState
                  icon={
                    hasActiveFilter ? 'search-outline' : 'storefront-outline'
                  }
                  title={hasActiveFilter ? t.noResultsTitle : t.emptyCatalogueTitle}
                  subtitle={hasActiveFilter ? t.noResultsSubtitle : t.emptyCatalogueSubtitle}
                  ctaLabel={hasActiveFilter ? undefined : t.emptyCatalogueCta}
                  onCtaPress={hasActiveFilter ? undefined : loadCatalogue}
                  mode="light"
                />
              </View>
            ) : null
          }
          contentContainerStyle={[styles.listContent, { paddingBottom: bottomBarHeight }]}
          showsVerticalScrollIndicator={false}
        />
      )}

      

      {/*
        Cart preview — a fast look, not the cart.

        Tapping the compact pill used to jump straight to the CartTab, which is a
        full page navigation for what is usually a glance ("what did I add? what
        is it costing me?"). This sheet answers those two questions in place and
        leaves the real cart one tap away at the bottom.
      */}
      <Modal
        visible={cartPreviewOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setCartPreviewOpen(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setCartPreviewOpen(false)}
          accessibilityRole="button"
          accessibilityLabel="Close cart preview"
        >
          <Pressable
            style={[styles.modalSheet, { backgroundColor: surface.canvasLowest }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.modalGrabber} />

            <View style={styles.cartPreviewHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cartPreviewTitle, { color: surface.textPrimary }]}>
                  {totalCount} {t.itemsInCart}
                </Text>
                <Text style={[styles.cartPreviewSubtitle, { color: surface.textMuted }]}>
                  {remainingForFreePaise > 0
                    ? `${formatPaise(remainingForFreePaise)} more for FREE delivery`
                    : 'FREE delivery unlocked'}
                </Text>
              </View>
              <Text style={[styles.cartPreviewTotal, { color: surface.textPrimary }]}>
                {formatPaise(totals.grandTotalPaise)}
              </Text>
            </View>

            <ScrollView style={styles.cartPreviewList} showsVerticalScrollIndicator={false}>
              {cartItems.map((item) => (
                <View
                  key={`${item.storeId}:${item.productId}`}
                  style={[styles.cartPreviewRow, { borderBottomColor: surface.border }]}
                >
                  <View style={[styles.cartPreviewThumb, { backgroundColor: surface.surface2 }]}>
                    {item.imageUrl ? (
                      <Image
                        source={{ uri: item.imageUrl }}
                        style={styles.cartPreviewThumbImg}
                        resizeMode="cover"
                      />
                    ) : (
                      <Ionicons name="cube-outline" size={18} color={surface.textMuted} />
                    )}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={[styles.cartPreviewItemName, { color: surface.textPrimary }]}
                      numberOfLines={1}
                    >
                      {item.name}
                    </Text>
                    <Text style={[styles.cartPreviewItemMeta, { color: surface.textMuted }]} numberOfLines={1}>
                      {item.unitLabel} · {formatPaise(item.unitPricePaise)}
                    </Text>
                  </View>
                  <Text style={[styles.cartPreviewQty, { color: surface.textPrimary }]}>
                    ×{item.quantity}
                  </Text>
                  <Text style={[styles.cartPreviewLineTotal, { color: surface.textPrimary }]}>
                    {formatPaise(item.unitPricePaise * item.quantity)}
                  </Text>
                </View>
              ))}
            </ScrollView>

            <Pressable
              onPress={() => {
                setCartPreviewOpen(false);
                navigation.navigate('CartTab');
              }}
              accessibilityRole="button"
              accessibilityLabel={t.viewCartBtn}
              style={({ pressed }) => [
                styles.cartPreviewCta,
                { opacity: pressed ? 0.92 : 1 },
              ]}
            >
              <LinearGradient
                colors={BRAND_GRADIENTS.gold}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.cartPreviewCtaGradient}
              >
                <Text style={styles.cartPreviewCtaText}>{t.viewCartBtn}</Text>
                <Ionicons name="arrow-forward" size={18} color={BRAND_COLORS.charcoalBlack} />
              </LinearGradient>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Home toast — real action feedback */}
      {homeToast ? (
        <View style={styles.homeToastWrap} pointerEvents="none">
          <View style={styles.homeToastPill}>
            <Ionicons
              name="checkmark-circle"
              size={16}
              color={BRAND_COLORS.electricGreen}
            />
            <Text style={styles.homeToastText} numberOfLines={2}>
              {homeToast}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Parchi / WhatsApp list modal — paste list, match catalogue, add to basket */}
      <Modal visible={parchiOpen} transparent animationType="slide" onRequestClose={closeParchi}>
        <Pressable
          style={styles.modalOverlay}
          onPress={closeParchi}
          accessibilityRole="button"
          accessibilityLabel="Close list"
        >
          <Pressable
            style={[styles.modalSheet, { backgroundColor: surface.canvasLowest }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.modalGrabber} />

            <View style={styles.parchiModalHeader}>
              <View style={[styles.parchiModalIcon, { backgroundColor: 'rgba(22,163,74,0.16)' }]}>
                <Ionicons name="receipt-outline" size={22} color="#16A34A" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, { color: surface.textPrimary }]}>
                  {t.homePhotoOrList}
                </Text>
                <Text style={[styles.modalSubtitle, { color: surface.textMuted }]}>
                  {t.homeParchiInputHint}
                </Text>
              </View>
            </View>

            {/* Mode tabs — Text / Photo OCR */}
            <View style={styles.parchiTabsRow}>
              <Pressable
                onPress={() => setParchiTab('text')}
                accessibilityRole="button"
                accessibilityState={{ selected: parchiTab === 'text' }}
                style={[
                  styles.parchiTabChip,
                  {
                    backgroundColor: parchiTab === 'text' ? BRAND_COLORS.charcoalBlack : surface.surface2,
                    borderColor: surface.border,
                  },
                ]}
              >
                <Ionicons
                  name="chatbubble-ellipses-outline"
                  size={14}
                  color={parchiTab === 'text' ? BRAND_COLORS.goldenYellow : surface.textSecondary}
                />
                <Text
                  style={[
                    styles.parchiTabText,
                    { color: parchiTab === 'text' ? BRAND_COLORS.goldenYellow : surface.textPrimary },
                  ]}
                >
                  {t.homeParchiTabText}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setParchiTab('photo')}
                accessibilityRole="button"
                accessibilityState={{ selected: parchiTab === 'photo' }}
                style={[
                  styles.parchiTabChip,
                  {
                    backgroundColor: parchiTab === 'photo' ? BRAND_COLORS.charcoalBlack : surface.surface2,
                    borderColor: surface.border,
                  },
                ]}
              >
                <Ionicons
                  name="camera-outline"
                  size={14}
                  color={parchiTab === 'photo' ? BRAND_COLORS.goldenYellow : surface.textSecondary}
                />
                <Text
                  style={[
                    styles.parchiTabText,
                    { color: parchiTab === 'photo' ? BRAND_COLORS.goldenYellow : surface.textPrimary },
                  ]}
                >
                  {t.homeParchiTabPhoto}
                </Text>
              </Pressable>
            </View>

            {parchiTab === 'photo' ? (
              <View style={[styles.parchiPhotoBox, { backgroundColor: surface.surface1, borderColor: surface.border }]}>
                <Ionicons name="scan-outline" size={26} color="#16A34A" />
                <Text style={[styles.parchiPhotoTitle, { color: surface.textPrimary }]}>
                  {t.homeParchiIntro}
                </Text>
                <Text style={[styles.parchiPhotoSub, { color: surface.textMuted }]}>
                  {t.homeParchiOcrNote}
                </Text>
                <View style={styles.parchiPhotoBtnRow}>
                  <Pressable
                    onPress={() => void pickAndOcr(true)}
                    disabled={ocrBusy}
                    style={[styles.parchiPhotoBtn, { backgroundColor: '#16A34A', opacity: ocrBusy ? 0.5 : 1 }]}
                    accessibilityRole="button"
                    accessibilityLabel="Scan a list with the camera"
                  >
                    <Ionicons name="camera-outline" size={15} color={BRAND_COLORS.pureWhite} />
                    <Text style={[styles.parchiPhotoBtnText, { color: BRAND_COLORS.pureWhite }]}>Camera</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void pickAndOcr(false)}
                    disabled={ocrBusy}
                    style={[styles.parchiPhotoBtn, { backgroundColor: surface.surface3, opacity: ocrBusy ? 0.5 : 1 }]}
                    accessibilityRole="button"
                    accessibilityLabel="Choose a list from your gallery"
                  >
                    <Ionicons name="images-outline" size={15} color={surface.textPrimary} />
                    <Text style={[styles.parchiPhotoBtnText, { color: surface.textPrimary }]}>Gallery</Text>
                  </Pressable>
                </View>
                {ocrBusy && (
                  <View style={styles.ocrBusyRow}>
                    <Text style={[styles.ocrBusyText, { color: surface.textSecondary }]}>
                      Reading your list…
                    </Text>
                  </View>
                )}
              </View>
            ) : (
              <View>
                <TextInput
              value={parchiText}
              onChangeText={setParchiText}
              multiline
              numberOfLines={5}
              placeholder={'e.g.\nDoodh 2 litre\nAtta 5kg\nParle-G\nNamak'}
              placeholderTextColor={surface.textMuted}
              style={[
                styles.parchiInput,
                { backgroundColor: surface.surface1, borderColor: surface.border, color: surface.textPrimary },
              ]}
              />
                <Pressable
                  onPress={() =>
                    startVoice(
                      (heard) => setParchiText(parchiText ? `${parchiText}\n${heard}` : heard),
                      (message) => setParchiNote(message),
                    )
                  }
                  accessibilityRole="button"
                  accessibilityLabel="Speak your list"
                  style={[styles.parchiVoiceBtn, { backgroundColor: surface.surface2, borderColor: surface.border }]}
                >
                  <Ionicons
                    name="mic-outline"
                    size={15}
                    color={voiceListening ? '#16A34A' : surface.textSecondary}
                  />
                  <Text style={[styles.parchiVoiceText, { color: surface.textSecondary }]}>
                    {voiceListening ? 'Listening… speak now' : 'Speak your list (mic)'}
                  </Text>
                </Pressable>
              </View>
            )}

            {parchiNote ? (
              <View style={styles.parchiNoteBox}>
                <Ionicons name="information-circle" size={15} color={BRAND_COLORS.goldenYellowPressed} />
                <Text style={[styles.parchiNoteText, { color: surface.textSecondary }]}>{parchiNote}</Text>
              </View>
            ) : null}

            {parchiMatches.length > 0 ? (
              <ScrollView style={styles.parchiResults} showsVerticalScrollIndicator={false}>
                {parchiMatches.map((m, idx) => (
                  <View
                    key={`${m.query}-${idx}`}
                    style={[styles.parchiResultRow, { backgroundColor: surface.surface1, borderColor: surface.border }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.parchiQueryText, { color: surface.textMuted }]} numberOfLines={1}>
                        {m.query}
                      </Text>
                      {m.row ? (
                        <>
                          <Text style={[styles.parchiMatchName, { color: surface.textPrimary }]} numberOfLines={1}>
                            {m.row.name}
                          </Text>
                          <Text style={[styles.parchiMatchPrice, { color: surface.textMuted }]}>
                            {formatPaise(m.row.selling_price_paise)} · {m.row.store_name}
                          </Text>
                        </>
                      ) : (
                        <Text style={[styles.parchiNoMatch, { color: STATUS_COLORS.error }]}>
                          {t.homeNoMatches}
                        </Text>
                      )}
                    </View>
                    {m.row ? (
                      <View style={[styles.rowCardStepper, { backgroundColor: BRAND_COLORS.goldenYellow }]}>
                        <Pressable
                          onPress={() => bumpParchiQty(idx, -1)}
                          accessibilityRole="button"
                          accessibilityLabel={`Reduce ${m.query}`}
                          style={styles.rowCardStepBtn}
                        >
                          <Ionicons name="remove" size={13} color={BRAND_COLORS.charcoalBlack} />
                        </Pressable>
                        <Text style={styles.rowCardStepQty}>{m.qty}</Text>
                        <Pressable
                          onPress={() => bumpParchiQty(idx, 1)}
                          accessibilityRole="button"
                          accessibilityLabel={`Add ${m.query}`}
                          style={styles.rowCardStepBtn}
                        >
                          <Ionicons name="add" size={13} color={BRAND_COLORS.charcoalBlack} />
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                ))}
              </ScrollView>
            ) : null}

            <View style={styles.parchiFooter}>
              <Pressable
                onPress={() => void parseParchiList()}
                disabled={parchiParsing}
                accessibilityRole="button"
                accessibilityLabel="Match list"
                style={({ pressed }) => [
                  styles.parchiParseBtn,
                  { opacity: parchiParsing || parchiText.trim().length === 0 ? 0.6 : pressed ? 0.9 : 1 },
                ]}
              >
                <Text style={styles.parchiParseText}>
                  {parchiParsing ? 'Matching…' : 'Match list'}
                </Text>
              </Pressable>
              <Pressable
                onPress={addParchiMatchesToCart}
                disabled={!parchiMatches.some((m) => m.row !== null && m.qty > 0)}
                accessibilityRole="button"
                accessibilityLabel="Add matched items to basket"
                style={({ pressed }) => [
                  styles.parchiAddAllBtn,
                  {
                    opacity: parchiMatches.some((m) => m.row !== null && m.qty > 0)
                      ? pressed ? 0.9 : 1
                      : 0.5,
                  },
                ]}
              >
                <Ionicons name="bag-add-outline" size={15} color={BRAND_COLORS.charcoalBlack} />
                <Text style={styles.parchiAddAllText}>
                  Add {parchiMatches.reduce((n, m) => (m.row && m.qty > 0 ? n + m.qty : n), 0)} items
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Single-store switch modal */}
      <Modal
        visible={pendingSwitchItem !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingSwitchItem(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: surface.textPrimary }]}>
              {t.homeReplaceBasketTitle}
            </Text>
            <Text style={[styles.modalBody, { color: surface.textMuted }]}>
              {t.homeSingleStoreNote}
              {t.homeReplaceBasketBody.replace(
                '{store}',
                pendingSwitchItem?.storeName ?? t.homeThisStore,
              )}
            </Text>
            <View style={styles.modalActions}>
              <PrimaryButton
                label={t.homeReplaceBasketCancel}
                variant="outline"
                onPress={() => setPendingSwitchItem(null)}
                mode="light"
                style={styles.modalBtn}
              />
              <PrimaryButton
                label={t.homeReplaceBasketConfirm}
                onPress={() => {
                  if (pendingSwitchItem !== null) {
                    replaceCartWithItem(pendingSwitchItem);
                  }
                  setPendingSwitchItem(null);
                }}
                mode="light"
                style={styles.modalBtn}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Ask Zaffy AI Modal */}
      <Modal
        visible={zaffyOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setZaffyOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <View style={styles.zaffyModalHeader}>
              <Text style={[styles.modalTitle, { color: surface.textPrimary }]}>
                {t.askZaffyTitle}
              </Text>
              <Pressable
                onPress={() => setZaffyOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={styles.closeBtn}
              >
                <Ionicons name="close" size={22} color={surface.textPrimary} />
              </Pressable>
            </View>

            <TextInput
              value={zaffyPrompt}
              onChangeText={setZaffyPrompt}
              placeholder="Ask about atta, milk prices, or order status..."
              placeholderTextColor={surface.textMuted}
              multiline
              style={[
                styles.zaffyInput,
                {
                  backgroundColor: surface.surface2,
                  borderColor: surface.borderStrong,
                  color: surface.textPrimary,
                },
              ]}
            />

            {zaffyReply !== null ? (
              <View
                style={[
                  styles.zaffyReplyBox,
                  { backgroundColor: surface.surface2 },
                ]}
              >
                <Text style={[styles.zaffyReplyText, { color: surface.textPrimary }]}>
                  {zaffyReply}
                </Text>
              </View>
            ) : null}

            <PrimaryButton
              label={t.askZaffyTitle}
              onPress={handleAskZaffy}
              loading={zaffyLoading}
              mode="light"
              icon="sparkles"
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

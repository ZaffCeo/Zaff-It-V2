import { trackAddToCart, trackProductView } from '../../../core/analytics/index.ts';
import { log } from '../../../core/logging/logger.ts';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenBackChip } from '@/components/Chrome';
import { FlashList } from '@shopify/flash-list';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CustomerStackParamList } from '@/navigation/types';
import { BRAND_COLORS, SURFACE_CREAM, pickProductArt } from '@zaff-it/shared/tokens';
import { deliveryGoal } from '@zaff-it/shared/pricing/deliveryGoal';
import { useOpenPlacement } from '@/features/home/hooks/useOpenPlacement';
import { useZaffyPrompt } from '@/features/home/hooks/useZaffyPrompt';
import {
  computeLocalCartTotalsPaise,
  formatPaise,
  isUuid,
  useAppStore,
  type CartItem,
} from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { registerPushToken } from '@/integrations/notifications/push';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { WELCOME_OFFERS, useWelcomeSelect } from '@/components/welcomeOffersConfig';
import { shouldShowWelcomeOffers } from '@/features/home/logic/welcomeVisibility';
import {
  FALLBACK_STORES,
  FALLBACK_PRODUCTS,
  type CatalogueProduct,
} from '@/features/home/homeData';
import { buildFreshRail } from '@/features/fresh/freshRail';
import { useCatalogueDiet } from '@/features/home/useCatalogueDiet';
import { useHomeRails } from '@/features/home/hooks/useHomeRails';
import { useHomeShelves } from '@/features/home/hooks/useHomeShelves';
import { feedAfterShelves } from '@/features/home/homeShelves';
import { HomeEmptyShelf } from '@/features/home/components/HomeEmptyShelf';
import { buildSearchSuggestions } from '@/features/home/searchSuggestions';
/*
 * Grid chunking and the Ask Zaffy placement rule live in a pure module so they
 * can be unit-tested without React. This screen only consumes them.
 */
import { filterCatalogue } from '@/features/home/homeRows';
import type { FeedSlot } from '@/features/home/feedPlan';
import { FeedLoadingMore } from '@/features/home/components/FeedSlots';
import { useHomeFeedPlan } from '@/features/home/hooks/useHomeFeedPlan';
import { useCataloguePaging } from '@/features/home/hooks/useCataloguePaging';
import { useZaffAds } from '@/features/home/hooks/useZaffAds';
import { FeedSlotView } from '@/features/home/components/FeedSlotView';
import {
  HOME_PAGE_SIZE,
  loadCatalogue as loadCatalogueFromClient,
  wasAborted,
} from '@/features/home/catalogueLoader';
import { shouldShowEmptyShelf } from '@/features/home/shelfState';
import { styles } from '@/features/home/homeStyles';
import { CartPreviewSheet } from './CartPreviewSheet';
import { ParchiSheet } from './ParchiSheet';
import { HomeHeader } from '@/features/home/components/HomeHeader';
import { BackToTopButton } from '@/features/home/components/BackToTopButton';
import { HomeToast } from '@/features/home/components/HomeToast';
import { NATIVE_LIST_TUNING, WEB_LIST_TUNING } from '@/features/home/homeListTuning';
import { useListScrollToTop } from '@/core/motion/useListScrollToTop';
import { useScrollActivity } from '@/core/motion/useScrollActivity';
import { useParchi } from '@/features/home/hooks/useParchi';
import { ThemedRow } from '@/features/home/components/HomeRows';
import type { SearchItem } from '@/components/SearchBar';
import { useCartFlight } from '@/core/cart/useCartFlight';
import { useAutoHideBar } from '@/core/navigation/useAutoHideBar';
import { useBottomBarHeight } from '@/core/navigation/useDockHeight';
import type { CustomerTabParamList } from '@/navigation/types';

export const CustomerHomeScreen: React.FC = () => {
  const navigation = useNavigation<
    BottomTabNavigationProp<CustomerTabParamList> &
      NativeStackNavigationProp<CustomerStackParamList>
  >();
  const language = useAppStore((s) => s.language);
  const userId = useAppStore((s) => s.userId);

  const zone = useAppStore((s) => s.zone);
  const selectedAddressLabel = useAppStore((s) => s.selectedAddressLabel);
  const setPromoCode = useAppStore((s) => s.setPromoCode);
  const parchiRequestTick = useAppStore((s) => s.parchiRequestTick);
  const setParchiRequestTick = useAppStore((s) => s.setParchiRequestTick);
  const cartItems = useAppStore((s) => s.cartItems);
  const addToCart = useAppStore((s) => s.addToCart);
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
  // W4c/Zaff Ads Phase 1: admin-approved, paid-or-free sponsored placements (always labelled).
  const [searchQuery, setSearchQuery] = useState<string>('');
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
      /* Bounded: the first-order banner waits on this, and a host that never
         answers used to leave it undecided rather than deciding "show nothing". */
      const { count, error } = await withTimeout(
        supabase
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .eq('customer_id', userId)
          .limit(1),
      ).catch(() => ({ count: null, error: new Error('timeout') }));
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
      const { data, error } = await withTimeout(
        supabase
          .from('orders')
          .select('id, created_at, order_items ( product_id, qty )')
          .eq('customer_id', userId)
          .order('created_at', { ascending: false })
          .limit(12),
      ).catch(() => ({ data: null, error: new Error('timeout') }));
      if (cancelled || error || !Array.isArray(data)) {
        if (!cancelled) setRegularProductIds([]);
        return;
      }
      // Recency-weighted tally — naya order purane se zyada weight rakhta hai.
      const score = new Map<string, number>();
      (
        data as Array<{ order_items?: Array<{ product_id?: unknown; qty?: unknown }> | null }>
      ).forEach((row, idx) => {
        const weight = data.length - idx;
        (row.order_items ?? []).forEach((item) => {
          if (typeof item.product_id !== 'string') return;
          const qty = Math.max(1, Math.trunc(Number(item.qty ?? 1)));
          score.set(item.product_id, (score.get(item.product_id) ?? 0) + weight * qty);
        });
      });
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

  const { sponsoredStores, adBanners, viewerKey, nearbyStores: liveNearbyStores } = useZaffAds();
  /*
   * Real stores win; the seeded pilot list is the empty-state, not the default.
   * A live read that returns nothing must not blank the rail — `FALLBACK_STORES`
   * is what the header was already designed to show before the backend arrived.
   */
  const nearbyStores = liveNearbyStores.length > 0 ? liveNearbyStores : FALLBACK_STORES;

  /*
   * `deliveryClosed` is computed inside the hook from the same store list the
   * header already renders — see `useHomeRails`. The screen passes the data, not
   * the judgement.
   */
  const { buyAgainProducts, breakfastProducts, railState, bumpRefreshKey } = useHomeRails({
    products,
    regularProductIds,
    stores: nearbyStores,
  });

  /*
   * The Zaff Fresh counter. Built from the same live `products` array every
   * other row uses, so a price change or a sold-out listing is reflected on the
   * next fetch with no extra state. `buildFreshRail` owns the "what counts as
   * produce / one card per item / alternate fruit and veg" rules; see its
   * header. `useMemo` keyed on `products` alone because that is its only input.
   */
  const freshRail = useMemo(() => buildFreshRail(products), [products]);

  /* Header shelves + the ids they show, so the feed below never repeats them. */
  const shelves = useHomeShelves(products, breakfastProducts, buyAgainProducts, freshRail);
  const { under99Products, essentialsProducts, recentlyViewedProducts, railIds } = shelves;

  // SearchBar dataset — pure builder in features/home/searchSuggestions.ts so the
  // category list cannot drift from the grid again.
  const searchBarItems = useMemo<SearchItem[]>(
    () => buildSearchSuggestions(products, nearbyStores),
    [products, nearbyStores],
  );

  const [loading, setLoading] = useState<boolean>(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [wishlistIds, setWishlistIds] = useState<Record<string, boolean>>({});

  // Ask Zaffy AI modal state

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
  /* Veg / non-veg marks for a page that has already painted — see the hook. */
  const enrichDiet = useCatalogueDiet(setProducts, loadSeqRef);
  /** Paging for the endless feed — see `useCataloguePaging` for its guards. */
  const paging = useCataloguePaging({
    loadedIds: useMemo(() => new Set(products.map((item) => item.product_id)), [products]),
    loading,
    loadSeqRef,
    // Append, never replace: a page arriving must not discard the scroll.
    onPage: (page) => {
      setProducts((prev) => [...prev, ...page]);
      enrichDiet(page, loadSeqRef.current);
    },
  });
  /*
   * Destructured, not called as `paging.stop()`: the hook returns a fresh object
   * each render, so depending on the object would rebuild `loadCatalogue` every
   * time and re-fetch the catalogue on every state change. The three callbacks
   * inside are stable, so depending on them is correct and cheap.
   */
  const { hasMore, loadingMore, loadMore, stop: stopPaging, reset: resetPaging } = paging;

  const loadCatalogue = useCallback(async () => {
    // Only the newest load may write. Every await inside the loader checks this.
    const seq = ++loadSeqRef.current;
    const isCancelled = () => seq !== loadSeqRef.current;

    if (!isSupabaseConfigured()) {
      setProducts(FALLBACK_PRODUCTS);
      setErrorMsg(null);
      stopPaging();
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    /*
     * `finally` is the normal exit, but on a 3G connection the request can never
     * settle at all: the socket stays open, `await` never returns, and the
     * skeleton outlives the screen. Twelve seconds is generous for a five-store
     * read; firing early only means the shelf keeps the rows it already has, and
     * it never claims an error, because nothing is known yet.
     */
    const watchdog = setTimeout(() => {
      if (!isCancelled()) setLoading(false);
    }, 12_000);

    try {
      /* The pilot's shelf is the master catalogue: ZAFF-IT is the seller of
       * record until sellers list their own stock, and a store-driven feed is
       * capped at 30 SKUs per shop. */
      const result = await loadCatalogueFromClient(supabase, {
        isCancelled,
        source: 'master',
        limit: HOME_PAGE_SIZE,
      });
      if (wasAborted(result)) return;

      switch (result.kind) {
        case 'ready':
          setProducts(result.products);
          resetPaging(result);
          enrichDiet(result.products, seq);
          break;
        case 'empty':
          // Honest empty shelf: no invented products, no error banner. The
          // list renders its own empty state.
          setProducts([]);
          stopPaging();
          break;
        case 'error':
          // No stale rows under an error banner — the grid must not look fine.
          setProducts([]);
          stopPaging();
          /* A sentence for the customer, the backend's text for the console: the shelf
             used to print "TypeError: Failed to fetch" under "Nothing on this shelf yet". */
          setErrorMsg(result.reason === 'offline' ? t.exploreOffline : t.errorGeneric);
          log.warn('[home] catalogue load failed:', result.detail);
          break;
        case 'unconfigured':
          setProducts(FALLBACK_PRODUCTS);
          stopPaging();
          break;
      }
    } catch {
      if (isCancelled()) return;
      setProducts([]);
      setErrorMsg(t.errorGeneric);
    } finally {
      clearTimeout(watchdog);
      if (!isCancelled()) setLoading(false);
    }
    /* `enrichDiet` is memoised on `setProducts` and a ref, both stable, so listing it
       cannot rebuild this callback — omitting it only hid the dependency from the
       lint ratchet. */
  }, [t.errorGeneric, t.exploreOffline, stopPaging, resetPaging, enrichDiet]);

  // W24: header bell retired — unread count no longer fetched here.
  // W26 #10: push token registration — post-login surface, fire-and-forget
  useEffect(() => {
    void registerPushToken();
  }, []);

  useEffect(() => {
    if (!homeToast) return;
    const id = setTimeout(() => setHomeToast(null), 3200);
    return () => clearTimeout(id);
  }, [homeToast]);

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
  /* Remove shelf duplicates from the feed, unless that would empty it. */
  const feedProducts = useMemo(
    () => feedAfterShelves(filteredProducts, railIds),
    [filteredProducts, railIds],
  );

  /*
   * The feed's schedule — where the commercial and editorial breaks go.
   *
   * Replaces the old header-only placement: everything used to fire before the
   * first product, so the rhythm stopped after the fold. See `feedPlan.ts` for
   * the rules and `useHomeFeedPlan` for the densities.
   */
  const { slots: feedPlan, categoryChips } = useHomeFeedPlan({
    products: feedProducts,
    banners: adBanners.length,
    sponsored: sponsoredStores.length,
    hasMore,
    isUnfiltered: selectedCategory === 'All' && searchQuery.trim() === '',
    t,
  });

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
   * The same scroll event, read a second time: the dock hides on direction, and this
   * decides whether the "back to top" control is due and whether the hero carousel
   * should stand still. Composed here rather than in `useAutoHideBar` because the two
   * answer different questions from the same signal, and folding them together would
   * mean either hook can only be used with the other.
   */
  const scrollActivity = useScrollActivity(onScrollChrome);
  /* The list, for the "back to top" control. Two typed refs live in the hook, because
   * `FlatList` and `FlashList` refuse each other's. */
  const { flatRef, flashRef, scrollToTop } = useListScrollToTop<FeedSlot>();
  /*
   * The dock floats over the list now, so the list has to end *below* it or the
   * last row sits under the dock and the space under that row looks empty.
   */
  const bottomBarHeight = useBottomBarHeight();

  const handleAddItem = (item: CatalogueProduct) => {
    trackAddToCart(item.product_id);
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
    addToCart(payload);
    cartFlight.launch({
      kind: 'add',
      productId: item.product_id,
      glyph: pickProductArt(item.name),
    });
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

  /* Zaffy v14: the full chat screen replaces the old inline modal. */
  const openZaffyWithPrompt = useZaffyPrompt(navigation);

  const totals = computeLocalCartTotalsPaise(cartItems, zone);
  const totalCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);
  /* Shortfall from `deliveryGoal`, not the zone threshold: they differed, and the
   * sheet promised a number the bill would never honour. */
  const cartGoal = deliveryGoal(totals.subtotalPaise);
  const remainingForFreePaise = cartGoal.remainingPaise;

  const openPlacement = useOpenPlacement({
    viewerKey,
    sponsoredToast: t.sponsoredToast,
    setSelectedCategory,
    setSearchQuery,
    setHomeToast,
  });

  const showWelcomeOffers = shouldShowWelcomeOffers({
    configured: isSupabaseConfigured(),
    isFirstTimeCustomer,
    offerCount: WELCOME_OFFERS.length,
  });

  /* Choosing a code writes it locally; the discount is the checkout's arithmetic. */
  const handleWelcomeSelect = useWelcomeSelect({
    setSelectedCode: setSelectedWelcomeCode,
    setPromoCode,
    setHomeToast,
  });

  /*
   * One row of the home feed.
   *
   * Row *shapes* live in `features/home/components/HomeRows.tsx`. What stays here
   * is the wiring — which cart line a product has, which handler fires.
   */
  const cartLine = (productId: string) => cartItems.find((c) => c.productId === productId);

  /*
   * ── Pull to refresh ──────────────────────────────────────────────────────
   *
   * Home had no refresh gesture at all, which meant a customer who closed the app
   * overnight had no way to ask for today's prices short of force-quitting. It is
   * also what makes the Buy Again rail spin: `refreshKey` only moves when the
   * customer pulls, so the rail changing is *evidence* that the gesture did
   * something — the rotation is a receipt, not a slot machine.
   *
   * The gesture awaits the catalogue, then bumps the key. Bumping first would
   * reshuffle the rail while a stale catalogue is still on screen, which is the
   * one thing this must not do: a "Buy Again" card pointing at a price that is
   * about to change.
   */
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadCatalogue();
    } finally {
      setRefreshing(false);
      bumpRefreshKey();
    }
  }, [loadCatalogue, bumpRefreshKey]);

  /*
   * One opener for the rails. The header used to inline this navigate call in its
   * own prop; the new rails need the same navigation, so it is a named function
   * here rather than three copies of a route string.
   */
  const openProductDetail = useCallback(
    (item: CatalogueProduct) => {
      trackProductView(item.product_id);
      navigation.navigate('ProductDetail', { productId: item.product_id, product: item });
    },
    [navigation],
  );

  /** One slot of the interleaved feed — see `FeedSlotView`. */
  const renderFeedSlot = ({ item }: { item: FeedSlot }) => (
    <FeedSlotView
      slot={item}
      surface={surface}
      t={t}
      cartLine={cartLine}
      wishlistIds={wishlistIds}
      onToggleWishlist={toggleWishlist}
      onAdd={handleAddItem}
      onChangeQuantity={updateItemQuantity}
      onOpenDetail={openProductDetail}
      cartFlight={cartFlight}
      adBanners={adBanners}
      sponsoredStores={sponsoredStores}
      categoryChips={categoryChips}
      onOpenCategory={(categoryId) => {
        setSelectedCategory(categoryId);
        navigation.navigate('CategoryDeepDive', { category: categoryId });
      }}
      onOpenAllCategories={() => navigation.navigate('ShopByCategory')}
      onOpenAd={openPlacement}
      onOpenSponsored={openPlacement}
      onAskZaffy={() => openZaffyWithPrompt(t.askZaffyPrompt)}
      /* Both chips send their own (translated) label as the assistant's question —
         "Best under ₹500" becomes the prompt, not a second English string. */
      onAskPrompt={openZaffyWithPrompt}
      showEndCard={filteredProducts.length > 0}
    />
  );

  const renderThemedRow = (
    title: string,
    icon: keyof typeof Ionicons.glyphMap,
    items: CatalogueProduct[],
    badge?: string,
    extra?: { subtitle?: string; onSeeAll?: () => void; seeAllLabel?: string },
  ) => (
    <ThemedRow
      title={title}
      icon={icon}
      items={items}
      badge={badge}
      subtitle={extra?.subtitle}
      onSeeAll={extra?.onSeeAll}
      seeAllLabel={extra?.seeAllLabel}
      cartLine={cartLine}
      onAdd={handleAddItem}
      onChangeQuantity={updateItemQuantity}
      onOpenDetail={(item) =>
        navigation.navigate('ProductDetail', { productId: item.product_id, product: item })
      }
      // Still untranslated here on purpose: this commit is a pure move. The
      // string becomes a dictionary key in the next one.
      emptyLabel={t.homeEmptySection}
      surface={surface}
    />
  );

  // Header is its own component (features/home/components/HomeHeader).
  const renderListHeader = () => (
    <HomeHeader
      navigation={navigation}
      t={t}
      railPaused={scrollActivity.railHeld}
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
      /* A skeleton is for an empty screen, not for a shelf that already has cards. */
      loading={loading && products.length === 0}
      errorMsg={errorMsg}
      loadCatalogue={loadCatalogue}
      selectedCategory={selectedCategory}
      selectedWelcomeCode={selectedWelcomeCode}
      recentlyViewedProducts={recentlyViewedProducts}
      under99Products={under99Products}
      essentialsProducts={essentialsProducts}
      buyAgainProducts={buyAgainProducts}
      breakfastProducts={breakfastProducts}
      railState={railState}
      cartLine={cartLine}
      onAddToBasket={handleAddItem}
      onChangeQuantity={updateItemQuantity}
      onOpenProduct={openProductDetail}
      freshRail={freshRail}
      nearbyStores={nearbyStores}
      formatPaise={formatPaise}
      startVoice={startVoice}
      setParchiTab={setParchiTab}
      setParchiOpen={setParchiOpen}
    />
  );

  /*
   * One props object for both list implementations.
   *
   * Web and native pick FlatList or FlashList, and the two blocks were the same
   * forty lines copy-pasted — which is how a prop gets added to one and not the
   * other. The empty state, the footer, the header and the refresh gesture are now
   * written once and spread into whichever list the platform needs.
   */
  const listProps = {
    data: loading ? [] : feedPlan,
    keyExtractor: (item: FeedSlot) => item.key,
    renderItem: renderFeedSlot,
    onEndReached: loadMore,
    onEndReachedThreshold: 0.6,
    refreshControl: (
      <RefreshControl
        refreshing={refreshing}
        onRefresh={onRefresh}
        tintColor={BRAND_COLORS.goldenYellowPressed}
        colors={[BRAND_COLORS.goldenYellowPressed]}
      />
    ),
    ListFooterComponent: loadingMore ? <FeedLoadingMore label={t.feedLoadingMore} /> : undefined,
    onScroll: scrollActivity.onScroll,
    scrollEventThrottle: 16,
    ListHeaderComponent: renderListHeader(),
    ListEmptyComponent: shouldShowEmptyShelf({ loading, errorMsg }) ? (
      <HomeEmptyShelf t={t} hasActiveFilter={hasActiveFilter} onRetry={loadCatalogue} />
    ) : undefined,
    contentContainerStyle: [styles.listContent, { paddingBottom: bottomBarHeight }],
    showsVerticalScrollIndicator: false,
    // Mount ahead of the user, not behind them. Numbers and reasoning: homeListTuning.
    ...(Platform.OS === 'web' ? WEB_LIST_TUNING : NATIVE_LIST_TUNING),
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: surface.background }]}
      edges={['top', 'left', 'right']}
    >
      <ScreenBackChip fallback={() => (navigation as any).navigate('HomeTab')} />
      {Platform.OS === 'web' ? (
        <FlatList {...listProps} ref={flatRef} />
      ) : (
        <FlashList {...listProps} ref={flashRef} />
      )}

      {/*
        Cart preview — a fast look, not the cart.

        Tapping the compact pill used to jump straight to the CartTab, which is a
        full page navigation for what is usually a glance ("what did I add? what
        is it costing me?"). This sheet answers those two questions in place and
        leaves the real cart one tap away at the bottom.
      */}
      {/*
        The way back up. Above the dock, below the sheets: the sheets are modal and
        take the whole screen when open, so a control that floated over them would be
        a button on top of a dialog.
      */}
      <BackToTopButton
        visible={scrollActivity.showBackToTop}
        label={t.homeBackToTop}
        bottomOffset={bottomBarHeight + (cartItems.length > 0 ? 72 : 0)}
        onPress={scrollToTop}
      />

      {/* Home toast — real action feedback */}
      <HomeToast message={homeToast} />

      {/* Parchi / WhatsApp list modal — paste list, match catalogue, add to basket */}
      <ParchiSheet
        open={parchiOpen}
        onClose={closeParchi}
        tab={parchiTab}
        setTab={setParchiTab}
        text={parchiText}
        setText={setParchiText}
        note={parchiNote}
        setNote={setParchiNote}
        parsing={parchiParsing}
        matches={parchiMatches}
        ocrBusy={ocrBusy}
        voiceListening={voiceListening}
        pickAndOcr={pickAndOcr}
        onParse={() => void parseParchiList()}
        bumpQty={bumpParchiQty}
        addMatchesToCart={addParchiMatchesToCart}
        startVoice={startVoice}
        t={t}
      />

      <CartPreviewSheet
        visible={cartPreviewOpen}
        onClose={() => setCartPreviewOpen(false)}
        onViewCart={() => {
          setCartPreviewOpen(false);
          navigation.navigate('CartTab');
        }}
        items={cartItems}
        totalCount={totalCount}
        grandTotalPaise={totals.grandTotalPaise}
        remainingForFreePaise={remainingForFreePaise}
        freeDeliveryProgress={cartGoal.progress}
        labels={{ itemsInCart: t.itemsInCart, viewCartBtn: t.viewCartBtn }}
        surface={surface}
      />
    </SafeAreaView>
  );
};

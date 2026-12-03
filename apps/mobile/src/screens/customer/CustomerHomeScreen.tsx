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
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CustomerStackParamList } from '@/navigation/RootNavigator';
import { LinearGradient } from 'expo-linear-gradient';
import {
  BRAND_COLORS,
  BRAND_GRADIENTS,
  GLOW,
  RADII,
  SEMANTIC_RAMPS,
  SPACING,
  Z_INDEX,
  STATUS_COLORS,
  SURFACE_CREAM,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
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
import { registerPushToken } from '@/services/push';
import { ensureFreshSession, isSupabaseConfigured, supabase, SUPABASE_FUNCTIONS_URL } from '@/services/supabase';
import * as ImagePicker from 'expo-image-picker';
import {
  EmptyState,
  ErrorRetryBanner,
  LoadingSkeleton,
  PrimaryButton,
} from '@/components/StateViews';
import { PopInView, BouncePress } from '@/screens/customer/home/HomeMotion';
import { WelcomeOffersSlider } from '@/components/WelcomeOffersSlider';
import { WELCOME_OFFERS } from '@/components/welcomeOffersConfig';
import {
  TOP_CATEGORIES,
  ZAFFY_QUICK_PROMPTS,
  FALLBACK_STORES,
  FALLBACK_PRODUCTS,
  PROMO_SLIDES,
  type CatalogueProduct,
  type ParchiRow,
  type ParchiMatch,
  type SpeechRecognitionLike,
  type StoreInfo,
  type SponsoredStoreAd,
  type AdBanner,
} from '@/screens/customer/home/homeData';
import { AssuranceStrip, GradientBanner } from '@/components/ui/PremiumKit';
import SearchBar, { type SearchItem } from '@/components/SearchBar';
import { ComingSoonCard } from '@/components/Chrome';
import ReorderRail from '@/components/ReorderRail';
import type { CustomerTabParamList } from '@/navigation/RootNavigator';

interface StoreRow {
  id: string;
  name: string;
  // AUDIT H17: live stores table has no store_type / eta_* columns — it has
  // prep_time_minutes. Kwick window stays 25-30 at render.
  store_type?: string;
  is_open: boolean;
  prep_time_minutes?: number | null;
  eta_min_minutes?: number;
  eta_max_minutes?: number;
}

// ── W24 premium micro-interactions ──────────────────────────────────────────

/** W29: header brand = official infinity-Z mark (transparent gold) + a
 * small static "Zaff-It" wordmark. Founder update 2026-12-01: the typewriter
 * animation is retired — simple & clean. */
function HeaderBrand() {
  return (
    <View style={styles.brandGroup} accessibilityLabel="Zaff-It">
      <Image
        source={require('../../../assets/zaff-logo-mark.png')}
        style={styles.brandLogo}
        resizeMode="contain"
        accessibilityLabel="Zaff-It logo"
      />
      <Text style={styles.brandWordmark}>Zaff-It</Text>
    </View>
  );
}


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
  const couponApplied = useAppStore((s) => s.promoCode) === 'ZAFFFIRST';
  const [cartPreviewOpen, setCartPreviewOpen] = useState(false);
  const [parchiOpen, setParchiOpen] = useState(false);
  const [parchiText, setParchiText] = useState('');
  const [parchiParsing, setParchiParsing] = useState(false);
  const [parchiMatches, setParchiMatches] = useState<ParchiMatch[]>([]);
  const [parchiNote, setParchiNote] = useState<string | null>(null);
  const [parchiTab, setParchiTab] = useState<'text' | 'photo'>('text');
  const [ocrBusy, setOcrBusy] = useState(false);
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

  const loadCatalogue = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setProducts(FALLBACK_PRODUCTS);
      setErrorMsg(null);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const { data: storesData, error: storesError } = await supabase
        .from('stores')
        .select('id, name, is_open, prep_time_minutes, min_order_paise')
        .eq('is_active', true)
        .limit(5);

      if (storesError) {
        setErrorMsg(storesError.message);
        return;
      }

      const activeStores = (storesData ?? []) as StoreRow[];
      if (activeStores.length === 0) {
        setProducts(FALLBACK_PRODUCTS);
        return;
      }

      const primaryStore = activeStores[0];
      const { data: rpcData, error: rpcError } = await supabase.rpc(
        'get_store_catalogue',
        {
          p_store_id: primaryStore.id,
          p_category_id: null,
          p_search: null,
          p_limit: 30,
          p_offset: 0,
        },
      );

      if (rpcError) {
        setErrorMsg(rpcError.message);
        return;
      }

      const mapped: CatalogueProduct[] = ((rpcData ?? []) as Array<Record<string, unknown>>).map(
        (row) => ({
          product_id: String(row.product_id),
          store_id: primaryStore.id,
          store_name: primaryStore.name,
          name: String(row.name),
          category_name: String(row.category_name ?? 'Groceries'),
          mrp_paise: Math.trunc(Number(row.mrp_paise ?? 0)),
          selling_price_paise: Math.trunc(Number(row.selling_price_paise ?? 0)),
          available_to_sell: Math.trunc(Number(row.available_to_sell ?? 0)),
          unit_label: String(row.unit_label ?? '1 unit'),
          // Zaff Kwick promise (founder rule) — live stores carry prep time,
          // not ETA columns; render the 25-30 window.
          eta_min_minutes: primaryStore.eta_min_minutes ?? 25,
          eta_max_minutes: primaryStore.eta_max_minutes ?? 30,
          image_url: typeof row.image_url === 'string' && row.image_url.length > 0 ? row.image_url : null,
        }),
      );
      setProducts(mapped);
    } catch {
      setErrorMsg(t.errorGeneric);
    } finally {
      setLoading(false);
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
    if (parchiRequestTick > 0) {
      setParchiRequestTick(0);
      setParchiOpen(true);
    }
  }, [parchiRequestTick, setParchiRequestTick]);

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

  const filteredProducts = products.filter((item) => {
    const matchesCat =
      selectedCategory === 'All' ||
      item.category_name.toLowerCase().includes(selectedCategory.toLowerCase()) ||
      selectedCategory.toLowerCase().includes(item.category_name.toLowerCase());
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      q.length === 0 ||
      item.name.toLowerCase().includes(q) ||
      item.store_name.toLowerCase().includes(q) ||
      item.category_name.toLowerCase().includes(q);
    return matchesCat && matchesSearch;
  });

  const handleAddItem = (item: CatalogueProduct) => {
    const payload: Omit<CartItem, 'quantity'> = {
      productId: item.product_id,
      storeId: item.store_id,
      storeName: item.store_name,
      name: item.name,
      unitLabel: item.unit_label,
      unitPricePaise: item.selling_price_paise,
      mrpPaise: item.mrp_paise,
    };
    const res = addToCart(payload);
    if (res.switchedStore) {
      setPendingSwitchItem(payload);
    }
  };

  const toggleWishlist = (productId: string) => {
    setWishlistIds((prev) => ({
      ...prev,
      [productId]: !prev[productId],
    }));
  };

  const applyFirstOrderCoupon = () => {
    setPromoCode('ZAFFFIRST');
    setHomeToast('ZAFFFIRST applied — ₹50 off on orders above ₹199 at checkout');
  };

  const closeParchi = () => {
    setParchiOpen(false);
    setParchiNote(null);
  };

  // Voice typing — web SpeechRecognition (Chrome/Edge/Android), graceful fallback.
  const [voiceListening, setVoiceListening] = useState(false);
  const startVoice = (onText: (t: string) => void, onFail?: (msg: string) => void) => {
    const W = globalThis as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SR = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!SR) {
      onFail?.('Voice typing is not available in this browser — try Chrome.');
      return;
    }
    if (voiceListening) return;
    const rec = new SR();
    rec.lang = 'hi-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onstart = () => setVoiceListening(true);
    rec.onend = () => setVoiceListening(false);
    rec.onerror = () => {
      setVoiceListening(false);
      onFail?.('The voice could not be heard — try speaking again.');
    };
    rec.onresult = (e) => {
      const text = String(e.results?.[0]?.[0]?.transcript ?? '').trim();
      if (text) onText(text);
    };
    rec.start();
  };

  // Parchi photo → Gemini OCR (parchi-ocr edge function) → item text
  const pickAndOcr = async (useCamera: boolean) => {
    if (ocrBusy) return;
    try {
      const res = useCamera
        ? await ImagePicker.launchCameraAsync({ quality: 0.6, base64: true, exif: false })
        : await ImagePicker.launchImageLibraryAsync({
            quality: 0.6,
            base64: true,
            exif: false,
            mediaTypes: ['images'],
          });
      if (res.canceled) return;
      const b64 = res.assets?.[0]?.base64 ?? null;
      if (!b64) {
        setParchiNote('The image could not be read — please try again.');
        return;
      }
      setOcrBusy(true);
      setParchiNote(null);
      const { data, error } = await supabase.functions.invoke('parchi-ocr', {
        body: { image_base64: b64, mime: 'image/jpeg' },
      });
      if (error) {
        setParchiNote(`OCR failed: ${error.message ?? 'unknown error'}`);
        return;
      }
      const items = ((data as { items?: Array<{ name: string; qty: number }> })?.items ?? []) as Array<{
        name: string;
        qty: number;
      }>;
      if (items.length === 0) {
        setParchiNote('No items found in the list. Try a clearer, well-lit photo.');
        return;
      }
      const text = items.map((it) => (it.qty > 1 ? `${it.name} ${it.qty}` : it.name)).join('\n');
      setParchiText(text);
      setParchiTab('text');
      setParchiNote(`OCR done — ${items.length} items found. Check the list and add them to the cart.`);
      await parseParchiList(text);
    } catch (e) {
      setParchiNote(`OCR error: ${String(e).slice(0, 120)}`);
    } finally {
      setOcrBusy(false);
    }
  };

  // Parchi/WhatsApp list matcher: split the pasted list, resolve each item via
  // the synonym-aware search_products RPC (doodh→milk, biskut→biscuit…).
  const parseParchiList = async (overrideText?: string) => {
    const tokens = (overrideText ?? parchiText)
      .split(/[\n,;]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2)
      .slice(0, 12);
    if (tokens.length === 0) {
      setParchiNote('Paste or type your list first — one item per line or comma.');
      return;
    }
    setParchiParsing(true);
    setParchiNote(null);
    try {
      const matches: ParchiMatch[] = [];
      if (isSupabaseConfigured()) {
        for (const tk of tokens) {
          const { data } = await supabase.rpc('search_products', {
            p_query: tk,
            p_store_id: null,
            p_category_id: null,
            p_limit: 1,
          });
          matches.push({
            query: tk,
            row: (data?.[0] as ParchiRow | undefined) ?? null,
            qty: 1,
          });
        }
      } else {
        // Demo mode: match against the loaded fallback catalogue.
        for (const tk of tokens) {
          const hit = products.find((pr) =>
            pr.name.toLowerCase().includes(tk.toLowerCase()),
          );
          matches.push({ query: tk, row: hit ?? null, qty: 1 });
        }
      }
      setParchiMatches(matches);
      if (matches.every((m) => m.row === null)) {
        setParchiNote('These items are not in the catalogue yet. You can request them via Request-It.');
      }
    } finally {
      setParchiParsing(false);
    }
  };

  const bumpParchiQty = (idx: number, delta: number) => {
    setParchiMatches((prev) =>
      prev.map((m, i) =>
        i === idx
          ? { ...m, qty: Math.max(0, Math.min(20, m.qty + delta)) }
          : m,
      ),
    );
  };

  const addParchiMatchesToCart = () => {
    const usable = parchiMatches.filter((m) => m.row !== null && m.qty > 0);
    if (usable.length === 0) {
      setParchiNote('Match an item or set a quantity first.');
      return;
    }
    // Cart is single-store: only add items from the first matched store so the
    // basket stays valid; anything else is reported honestly.
    const primaryStoreId = usable[0].row!.store_id;
    let added = 0;
    let skippedOtherStore = 0;
    for (const m of usable) {
      if (m.row!.store_id !== primaryStoreId) {
        skippedOtherStore += 1;
        continue;
      }
      for (let i = 0; i < m.qty; i += 1) {
        addToCart({
          productId: m.row!.product_id,
          storeId: m.row!.store_id,
          storeName: m.row!.store_name,
          name: m.row!.name,
          unitLabel: m.row!.unit_label,
          unitPricePaise: m.row!.selling_price_paise,
          mrpPaise: m.row!.mrp_paise,
        });
      }
      added += m.qty;
    }
    closeParchi();
    setParchiText('');
    setParchiMatches([]);
    const extra =
      skippedOtherStore > 0
        ? ` (${skippedOtherStore} items from another store were skipped — one store per cart)`
        : '';
    setHomeToast(`${added} items added from your list${extra}`);
  };

  const openZaffyWithPrompt = (presetPrompt: string) => {
    // Zaffy v14: full chat screen (history, tools, confirmations) replaces the inline modal.
    navigation.navigate('ZaffyChat', { initialQuery: presetPrompt || undefined });
  };

  const handleAskZaffy = async () => {
    const trimmed = zaffyPrompt.trim();
    if (trimmed.length === 0) return;

    if (!isSupabaseConfigured()) {
      setZaffyReply(
        'Zaffy AI (Read-Only): Fresh Hybrid Tomatoes 500g (₹25), India Gate Basmati Rice 5kg (₹459), and Amul Taaza Milk 500ml (₹27) are available at Marwar Kirana.',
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
            'Your session expired. Go to Profile, sign out and sign in again — Zaffy will then answer with your full order history.',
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
  const freeProgressPct = Math.min(
    1,
    totals.subtotalPaise / Math.max(1, freeDeliveryThresholdPaise),
  );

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

  // ── Sticky cart pill motion (Reanimated, UI-thread) ─────────────────────
  const pillOpacity = useSharedValue(0);
  const pillTranslateY = useSharedValue(120);
  const pillProgress = useSharedValue(freeProgressPct);
  const countScale = useSharedValue(1);
  const trackWidth = useSharedValue(0);
  const pillScale = useSharedValue(1);

  useEffect(() => {
    if (totalCount > 0) {
      pillOpacity.value = withSpring(1, { damping: 16, stiffness: 180, mass: 0.9 });
      pillTranslateY.value = withSpring(0, { damping: 16, stiffness: 180, mass: 0.9 });
    } else {
      pillOpacity.value = withTiming(0, { duration: 160 });
      pillTranslateY.value = withTiming(120, { duration: 160 });
    }
  }, [totalCount, pillOpacity, pillTranslateY]);

  useEffect(() => {
    pillProgress.value = withTiming(freeProgressPct, {
      duration: 320,
      easing: Easing.out(Easing.cubic),
    });
  }, [freeProgressPct, pillProgress]);

  useEffect(() => {
    if (totalCount <= 0) return;
    countScale.value = withSequence(
      withTiming(1.35, { duration: 110 }),
      withSpring(1, { damping: 4, stiffness: 180 }),
    );
  }, [totalCount, countScale]);

  useEffect(() => {
    if (remainingForFreePaise !== 0) return;
    pillScale.value = withSequence(
      withTiming(1.03, { duration: 140 }),
      withSpring(1, { damping: 5, stiffness: 200 }),
    );
  }, [remainingForFreePaise, pillScale]);

  const pillAnimatedStyle = useAnimatedStyle(() => ({
    opacity: pillOpacity.value,
    transform: [
      { translateY: pillTranslateY.value },
      { scale: pillScale.value },
    ],
  }));

  const progressAnimatedStyle = useAnimatedStyle(() => ({
    width: pillProgress.value * trackWidth.value,
  }));

  const countAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: countScale.value }],
  }));

  const renderProductCard = ({ item }: { item: CatalogueProduct }) => {
    const inCart = cartItems.find((c) => c.productId === item.product_id);
    const outOfStock = item.available_to_sell <= 0;
    const isWishlisted = Boolean(wishlistIds[item.product_id]);
    const savingsPaise = Math.max(0, item.mrp_paise - item.selling_price_paise);
    const discountPct =
      item.mrp_paise > item.selling_price_paise
        ? Math.round(((item.mrp_paise - item.selling_price_paise) / item.mrp_paise) * 100)
        : 0;
    const imageUrl =
      typeof item.image_url === 'string' && item.image_url.length > 0
        ? item.image_url
        : null;

    return (
      <View
        style={[
          styles.productCard,
          {
            backgroundColor: surface.surface1,
            borderColor: surface.border,
          },
        ]}
      >
        {/* Visual: real photography (DB image_url) with emoji fallback */}
        <View style={[styles.productVisualBox, { backgroundColor: surface.surface2 }]}>
          {imageUrl ? (
            <Image
              source={{ uri: imageUrl }}
              style={styles.productImage}
              resizeMode="contain"
              accessibilityLabel={item.name}
            />
          ) : (
            <Text style={styles.productArtText} accessibilityLabel={item.name}>
              {pickProductArt(item.name)}
            </Text>
          )}

          {/* Blinkit-style discount badge */}
          <View
            style={[
              styles.discountBadge,
              discountPct > 0 ? null : styles.freshBadge,
            ]}
          >
            <Text
              style={[
                styles.discountBadgeText,
                discountPct > 0 ? null : styles.freshBadgeText,
              ]}
            >
              {discountPct > 0 ? `${discountPct}% OFF` : 'FRESH'}
            </Text>
          </View>

          <Pressable
            onPress={() => toggleWishlist(item.product_id)}
            accessibilityRole="button"
            accessibilityLabel={`Wishlist ${item.name}`}
            style={styles.heartBtn}
            hitSlop={TOUCH_TARGETS.hitSlopDefault}
          >
            <Ionicons
              name={isWishlisted ? 'heart' : 'heart-outline'}
              size={17}
              color={isWishlisted ? STATUS_COLORS.error : surface.textMuted}
            />
          </Pressable>

          {/* ETA promise chip overlay (glass) */}
          <View style={styles.etaChip}>
            <Ionicons name="flash" size={10} color={BRAND_COLORS.electricGreen} />
            <Text style={[styles.etaText, { color: BRAND_COLORS.electricGreen }]}>
              {item.eta_min_minutes}-{item.eta_max_minutes} {t.etaUnit}
            </Text>
          </View>
        </View>

        <Text
          style={[styles.productName, { color: surface.textPrimary }]}
          numberOfLines={2}
        >
          {item.name}
        </Text>
        <Text style={[styles.unitLabel, { color: surface.textMuted }]}>
          {item.unit_label}
        </Text>

        <View style={styles.productBottomRow}>
          <View style={styles.priceStack}>
            <Text style={[styles.sellingPrice, { color: surface.textPrimary }]}>
              {formatPaise(item.selling_price_paise)}
            </Text>
            {item.mrp_paise > item.selling_price_paise ? (
              <Text style={[styles.mrpPrice, { color: surface.textMuted }]}>
                {formatPaise(item.mrp_paise)}
              </Text>
            ) : null}
          </View>

          {outOfStock ? (
            <View
              style={[
                styles.oosBadge,
                { backgroundColor: surface.surface2, borderColor: surface.border },
              ]}
            >
              <Text style={[styles.oosText, { color: surface.textMuted }]}>
                {t.outOfStock}
              </Text>
            </View>
          ) : inCart !== undefined ? (
            <PopInView key="stepper">
            <View style={styles.stepperBox}>
              <Pressable
                onPress={() => updateItemQuantity(item.product_id, -1)}
                accessibilityRole="button"
                accessibilityLabel={`Decrease ${item.name}`}
                style={styles.stepperBtn}
                hitSlop={TOUCH_TARGETS.hitSlopDefault}
              >
                <Ionicons name="remove" size={15} color={BRAND_COLORS.pureWhite} />
              </Pressable>
              <Text style={styles.stepperQty}>{inCart.quantity}</Text>
              <Pressable
                onPress={() => updateItemQuantity(item.product_id, 1)}
                accessibilityRole="button"
                accessibilityLabel={`Increase ${item.name}`}
                style={styles.stepperBtn}
                hitSlop={TOUCH_TARGETS.hitSlopDefault}
              >
                <Ionicons name="add" size={15} color={BRAND_COLORS.pureWhite} />
              </Pressable>
            </View>
            </PopInView>
          ) : (
            <PopInView key="add">
              <BouncePress
                onPress={() => handleAddItem(item)}
                accessibilityRole="button"
                accessibilityLabel={`${t.addBtn} ${item.name}`}
                style={styles.addButton}
              >
                <Ionicons name="add" size={14} color={BRAND_COLORS.pureWhite} />
                <Text style={styles.addButtonText}>{t.addBtn}</Text>
              </BouncePress>
            </PopInView>
          )}
        </View>

        {savingsPaise > 0 ? (
          <Text style={styles.savingsText}>
            You save {formatPaise(savingsPaise)}
          </Text>
        ) : null}
      </View>
    );
  };

  // Stitch-style compact horizontal-row product card (Taaza Mandi / Essentials / Steal Deals).
  const renderCompactCard = (item: CatalogueProduct) => {
    const inCart = cartItems.find((c) => c.productId === item.product_id);
    const outOfStock = item.available_to_sell <= 0;
    const imageUrl =
      typeof item.image_url === 'string' && item.image_url.length > 0
        ? item.image_url
        : null;
    const discountPct =
      item.mrp_paise > item.selling_price_paise
        ? Math.round(
            ((item.mrp_paise - item.selling_price_paise) / item.mrp_paise) * 100,
          )
        : 0;
    // The card is tappable but is deliberately NOT announced as a button: it
    // contains real buttons (Add / +/- stepper), and a button inside a button
    // is invalid HTML — React logged a hydration error for every card and
    // screen readers got two competing actions. Without `accessibilityRole` the
    // Pressable renders as a plain tappable container on web, while the inner
    // controls keep their own button semantics.
    return (
      <Pressable
        onPress={() => navigation.navigate('ProductDetail', { product: item })}
        accessibilityLabel={item.name}
        style={[
          styles.rowCard,
          { backgroundColor: surface.surface1, borderColor: surface.border },
        ]}
      >
        <View style={[styles.rowCardVisual, { backgroundColor: surface.surface2 }]}>
          {imageUrl ? (
            <Image
              source={{ uri: imageUrl }}
              style={styles.rowCardImage}
              resizeMode="contain"
              accessibilityLabel={item.name}
            />
          ) : (
            <Text style={styles.rowCardArt} accessibilityLabel={item.name}>
              {pickProductArt(item.name)}
            </Text>
          )}
          {discountPct > 0 ? (
            <View style={styles.rowCardBadge}>
              <Text style={styles.rowCardBadgeText}>{discountPct}% OFF</Text>
            </View>
          ) : null}
        </View>
        <Text
          style={[styles.rowCardName, { color: surface.textPrimary }]}
          numberOfLines={2}
        >
          {item.name}
        </Text>
        <Text style={[styles.rowCardUnit, { color: surface.textMuted }]}>
          {item.unit_label}
        </Text>
        <View style={styles.rowCardPriceRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowCardPrice, { color: surface.textPrimary }]}>
              {formatPaise(item.selling_price_paise)}
            </Text>
            {item.mrp_paise > item.selling_price_paise ? (
              <Text style={[styles.rowCardMrp, { color: surface.textMuted }]}>
                {formatPaise(item.mrp_paise)}
              </Text>
            ) : null}
          </View>
          {outOfStock ? (
            <View
              style={[styles.rowCardAdd, { backgroundColor: surface.surface3 }]}
            >
              <Ionicons name="snow-outline" size={14} color={surface.textMuted} />
            </View>
          ) : inCart && inCart.quantity > 0 ? (
            <View
              style={[
                styles.rowCardStepper,
                { backgroundColor: BRAND_COLORS.goldenYellow },
              ]}
            >
              <Pressable
                onPress={() => updateItemQuantity(item.product_id, -1)}
                accessibilityRole="button"
                accessibilityLabel={`Reduce ${item.name}`}
                style={styles.rowCardStepBtn}
                hitSlop={TOUCH_TARGETS.hitSlopDefault}
              >
                <Ionicons name="remove" size={13} color={BRAND_COLORS.charcoalBlack} />
              </Pressable>
              <Text style={styles.rowCardStepQty}>{inCart.quantity}</Text>
              <Pressable
                onPress={() => handleAddItem(item)}
                accessibilityRole="button"
                accessibilityLabel={`Add ${item.name}`}
                style={styles.rowCardStepBtn}
                hitSlop={TOUCH_TARGETS.hitSlopDefault}
              >
                <Ionicons name="add" size={13} color={BRAND_COLORS.charcoalBlack} />
              </Pressable>
            </View>
          ) : (
            <Pressable
              onPress={() => handleAddItem(item)}
              accessibilityRole="button"
              accessibilityLabel={`Add ${item.name}`}
              style={[
                styles.rowCardAdd,
                { backgroundColor: BRAND_COLORS.goldenYellow },
              ]}
              hitSlop={TOUCH_TARGETS.hitSlopDefault}
            >
              <Ionicons name="add" size={16} color={BRAND_COLORS.charcoalBlack} />
            </Pressable>
          )}
        </View>
      </Pressable>
    );
  };

  // Horizontal themed row (title + icon + optional badge + cards).
  const renderThemedRow = (
    title: string,
    icon: keyof typeof Ionicons.glyphMap,
    items: CatalogueProduct[],
    badge?: string,
  ) => (
    <View style={styles.rowSection}>
      <View style={styles.sectionHeaderRow}>
        <View style={styles.rowTitleWrap}>
          <Ionicons name={icon} size={16} color={BRAND_COLORS.goldenYellowPressed} />
          <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
            {title}
          </Text>
        </View>
        {badge ? (
          <View style={styles.rowBadge}>
            <Text style={styles.rowBadgeText}>{badge}</Text>
          </View>
        ) : null}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rowScroll}
      >
        {items.map((pr) => (
          <View key={pr.product_id} style={styles.rowCardWrap}>
            {renderCompactCard(pr)}
          </View>
        ))}
        {items.length === 0 ? (
          <Text style={[styles.rowEmpty, { color: surface.textMuted }]}>
            Items in this section are coming soon
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );

  const renderListHeader = () => (
    <View style={styles.headerSections}>
      {/* Top Header: Infinity-Z Logo + ZAFF-IT + Notification Bell + Golden Profile Avatar */}
      <View style={styles.topHeader}>
        <HeaderBrand />

        <View style={styles.headerActions}>
          {/* W29 founder: header coin = naya premium Zaff Coin mark, profile
              avatar ke barabar 44dp, quantity nahi. Tap -> Wallet. */}
          <Pressable
            onPress={() => navigation.navigate('Wallet')}
            accessibilityRole="button"
            accessibilityLabel="Z-Coins Wallet"
            style={styles.coinChip}
          >
            <Image
              source={require('../../../assets/zaffcoin-v2.png')}
              style={styles.coinMark}
              resizeMode="contain"
              accessibilityLabel="Zaff Coin"
            />
          </Pressable>
                    <Pressable
            onPress={() => navigation.navigate('AccountTab')}
            accessibilityRole="button"
            accessibilityLabel="Account Profile"
            style={styles.avatarBtn}
          >
            <Ionicons
              name="person"
              size={20}
              color={BRAND_COLORS.charcoalBlack}
            />
          </Pressable>
        </View>
      </View>

      {/* Location Pill — real selected address, tap → Address Book */}
      <Pressable
        onPress={() => navigation.navigate('AddressBook')}
        accessibilityRole="button"
        accessibilityLabel="Delivery location — change address"
        style={[
          styles.locationPill,
          {
            backgroundColor: zone.serviceable
              ? surface.surface2
              : STATUS_COLORS.warningBgLight,
          },
        ]}
      >
        <Ionicons
          name={zone.serviceable ? 'location' : 'warning-outline'}
          size={18}
          color={BRAND_COLORS.goldenYellowPressed}
        />
        <View style={styles.locationTextWrap}>
          <Text style={[styles.locationSub, { color: surface.textMuted }]}>
            {zone.serviceable ? 'Delivering to' : t.outsideServiceArea}
          </Text>
          <Text
            style={[styles.locationMain, { color: surface.textPrimary }]}
            numberOfLines={1}
          >
            {selectedAddressLabel || `Home • ${zone.city}`}
          </Text>
        </View>
        <View style={[styles.etaPill, { backgroundColor: BRAND_COLORS.goldSoft }]}>
          <Ionicons name="flash" size={13} color={BRAND_COLORS.goldInkDeep} />
          <Text style={styles.etaPillText}>25-30 MIN</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={surface.textSecondary} />
      </Pressable>

            {/* ✦ Founder search design (Wave 16) — suggestions synon-p aware, Parchi
          scan button live: photo-OCR modal. Parchi strip retired. */}
      <SearchBar
        searchItems={searchBarItems}
        onSearch={(query) => navigation.navigate('UniversalSearch', { initialQuery: query })}
        onSelectItem={(item) => {
          if (item.type === 'product') {
            const found = products.find((p) => p.product_id === item.id);
            if (found) {
              navigation.navigate('ProductDetail', { product: found });
              return;
            }
          }
          if (item.type === 'category') {
            setSearchQuery('');
            setSelectedCategory(item.id);
            setHomeToast(`${item.title} catalogue is shown below`);
            return;
          }
          // Shop: real backend ids are UUIDs -> scope results to that store
          // (p_store_id; no text query — a store NAME matches no products).
          // Fallback/demo ids (str_*) would fail the UUID-typed RPC, so they
          // keep the plain title search.
          if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.id)) {
            navigation.navigate('UniversalSearch', { initialStoreId: item.id });
            return;
          }
          navigation.navigate('UniversalSearch', { initialQuery: item.title });
        }}
        onVoicePress={() =>
          startVoice(
            (t) => navigation.navigate('UniversalSearch', { initialQuery: t }),
            (m) => setHomeToast(m),
          )
        }
        onParchiPress={() => {
          setParchiTab('photo');
          setParchiOpen(true);
        }}
      />

      {/* Active text filter chip — searchbar removed, but store/sponsored taps
          still set a hidden catalogue filter; isko clear karna zaroori hai. */}
      {searchQuery.trim().length > 0 ? (
        <View style={styles.activeFilterRow}>
          <View style={[styles.activeFilterChip, { backgroundColor: surface.surface2, borderColor: surface.border }]}>
            <Ionicons name="funnel" size={12} color={BRAND_COLORS.goldenYellowPressed} />
            <Text
              style={[styles.activeFilterText, { color: surface.textPrimary }]}
              numberOfLines={1}
            >
              {searchQuery.trim()}
            </Text>
            <Pressable
              onPress={() => setSearchQuery('')}
              accessibilityRole="button"
              accessibilityLabel="Clear catalogue filter"
              style={styles.activeFilterClear}
              hitSlop={8}
            >
              <Ionicons name="close-circle" size={16} color={surface.textSecondary} />
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* ZAFFFIRST launch coupon (Stitch yellow banner) */}
      <View style={styles.couponBanner}>
        <LinearGradient
          colors={[BRAND_COLORS.goldenYellowLight, BRAND_COLORS.goldenYellow]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.couponGradient}
        >
          <View style={styles.couponLeft}>
            <View style={styles.couponBadge}>
              <Text style={styles.couponBadgeText}>FIRST 3 ORDERS</Text>
            </View>
            <Text style={styles.couponTitle}>Need it? Zaff-It!</Text>
            <Text style={styles.couponSub}>Flat ₹50 OFF on orders above ₹199</Text>
            <View style={styles.couponCodeRow}>
              <View style={styles.couponCodeChip}>
                <Text style={styles.couponCodeText}>CODE: ZAFFFIRST</Text>
              </View>
              <Pressable
                onPress={applyFirstOrderCoupon}
                accessibilityRole="button"
                accessibilityLabel="Apply ZAFFFIRST coupon"
                disabled={couponApplied}
                style={({ pressed }) => [
                  styles.couponApplyBtn,
                  { opacity: couponApplied ? 1 : pressed ? 0.85 : 1 },
                ]}
              >
                <Ionicons
                  name={couponApplied ? 'checkmark-circle' : 'add-circle'}
                  size={15}
                  color={couponApplied ? BRAND_COLORS.charcoalBlack : BRAND_COLORS.greenInk}
                />
                <Text style={styles.couponApplyText}>
                  {couponApplied ? 'APPLIED' : 'APPLY'}
                </Text>
              </Pressable>
            </View>
          </View>
          <Ionicons name="flash" size={30} color="#0E2A16" />
        </LinearGradient>
      </View>

      {/* Warm Golden Ask Zaffy Card */}
      <View style={styles.askZaffyCard}>
        <View style={styles.askZaffyTopRow}>
          <View style={styles.zaffyMascotBadge}>
            <Image
              source={require('../../../assets/zaffy-mascot-v2.png')}
              style={styles.zaffyMascotImage}
              resizeMode="contain"
              accessibilityLabel="Zaffy AI Mascot"
            />
          </View>
          <View style={styles.askZaffyTitleWrap}>
            <Text style={styles.askZaffyTitle}>Ask Zaffy</Text>
            <Text style={styles.askZaffySub}>{t.askZaffySubtitle}</Text>
          </View>
          <Pressable
            onPress={() => openZaffyWithPrompt('')}
            accessibilityRole="button"
            accessibilityLabel="Open Ask Zaffy"
            style={({ pressed }) => [
              styles.askZaffyGoBtn,
              { opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Ionicons
              name="arrow-forward"
              size={20}
              color={BRAND_COLORS.pureWhite}
            />
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.quickPromptsRow}
        >
          {ZAFFY_QUICK_PROMPTS.map((chip) => (
            <Pressable
              key={chip.id}
              onPress={() => openZaffyWithPrompt(chip.prompt)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.quickPromptChip,
                { opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <Ionicons
                name={chip.icon}
                size={15}
                color={BRAND_COLORS.charcoalBlack}
              />
              <Text style={styles.quickPromptText}>{chip.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>


      {/* Shop By Category — Stitch 2x3 grid */}
      <View style={styles.sectionHeaderRow}>
        <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
          Shop By Category
        </Text>
        <Pressable
          onPress={() =>
            navigation.navigate('CategoryDeepDive', {
              category: selectedCategory === 'All' ? undefined : selectedCategory,
            })
          }
          accessibilityRole="button"
          style={styles.seeAllBtn}
        >
          <Text style={[styles.seeAllText, { color: surface.textPrimary }]}>
            Explore All
          </Text>
          <Ionicons name="arrow-forward" size={15} color={surface.textPrimary} />
        </Pressable>
      </View>

      <View style={styles.catGrid}>
        {TOP_CATEGORIES.map((cat) => {
          const active = selectedCategory === cat.id;
          return (
            <Pressable
              key={cat.id}
              onPress={() => {
                setSearchQuery('');
                setSelectedCategory(active ? 'All' : cat.id);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[
                styles.catGridTile,
                {
                  backgroundColor: surface.surface1,
                  borderColor: active
                    ? BRAND_COLORS.goldenYellow
                    : surface.border,
                  borderWidth: active ? 2 : 1,
                },
              ]}
            >
              <View
                style={[
                  styles.catIconBox,
                  { backgroundColor: active ? BRAND_COLORS.goldenYellowGlow : cat.tintBg },
                ]}
              >
                <Ionicons name={cat.icon} size={24} color={cat.tint} />
              </View>
              <Text
                style={[styles.catGridLabel, { color: surface.textPrimary }]}
                numberOfLines={1}
              >
                {cat.label}
              </Text>
              <Text style={[styles.catGridSub, { color: surface.textMuted }]} numberOfLines={1}>
                {cat.sub}
              </Text>
            </Pressable>
          );
        })}

        {/* Request-It — special gold tile (real custom-request flow) */}
        <Pressable
          onPress={() => navigation.navigate('RequestIt')}
          accessibilityRole="button"
          accessibilityLabel="Request-It custom order"
          style={styles.catGridTileRequest}
        >
          <LinearGradient
            colors={[SURFACE_DARK.background, BRAND_GRADIENTS.goldHalo[0]]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.catGridTileRequestGradient}
          >
            <View style={styles.catIconBoxGold}>
              <Ionicons name="flash" size={24} color={BRAND_COLORS.goldenYellow} />
            </View>
            <Text style={styles.catGridLabelGold}>Request-It</Text>
            <View style={styles.catGridSpecialChip}>
              <Text style={styles.catGridSpecialText}>SPECIAL</Text>
            </View>
          </LinearGradient>
        </Pressable>
      </View>

      {/* W33 Phase 1: Your Usuals — repeat purchase rail (Blinkit "Your
          usuals" pattern, sirf real order history se). */}
      {regularProducts.length > 0
        ? renderThemedRow(
            'Your Usuals — order again',
            'repeat',
            regularProducts,
            'REPEAT',
          )
        : null}

      {/* Zaff Fresh — hamara apna fruits godown (own supply) */}
      <View style={styles.zaffFreshWrap}>
        <LinearGradient
          colors={['#0E7A38', '#16A34A', '#4ADE80']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.zaffFreshGradient}
        >
          <View style={styles.zaffFreshLeft}>
            <View style={styles.zaffFreshBadge}>
              <Ionicons name="leaf" size={10} color="#0E2A16" />
              <Text style={styles.zaffFreshBadgeText}>ZAFF FRESH · OWN SUPPLY</Text>
            </View>
            <Text style={styles.zaffFreshTitle}>Our own fruits godown</Text>
            <Text style={styles.zaffFreshSub} numberOfLines={2}>
              Fruits straight from our godown — mandi rates, fresh stock daily, packed and dispatched in 15 minutes.
            </Text>
            <Pressable
              onPress={() => {
                setSelectedCategory('All');
                setSearchQuery('Zaff Fresh');
                setHomeToast('The full Zaff Fresh godown catalogue is below');
              }}
              accessibilityRole="button"
              accessibilityLabel="Shop Zaff Fresh fruits"
              style={({ pressed }) => [
                styles.zaffFreshCta,
                { opacity: pressed ? 0.9 : 1 },
              ]}
            >
              <Text style={styles.zaffFreshCtaText}>Shop fresh fruits</Text>
              <Ionicons name="arrow-forward" size={14} color="#0E2A16" />
            </Pressable>
          </View>
          <View style={styles.zaffFreshArt}>
            <Text style={styles.zaffFreshArtText}>🍎🍌🍊</Text>
          </View>
        </LinearGradient>
      </View>

      {/* Zaff Fresh — godown direct row */}
      {renderThemedRow(
        'Zaff Fresh — straight from the godown',
        'leaf-outline',
        products.filter((pr) =>
          pr.store_name.toLowerCase().includes('zaff fresh'),
        ),
        'DIRECT SUPPLY',
      )}

      {/* Fresh from the mandi — fresh harvest row */}
      {renderThemedRow(
        'Fresh from the mandi',
        'leaf-outline',
        products.filter((pr) => {
          const c = pr.category_name.toLowerCase();
          return c.includes('fruit') || c.includes('vegg');
        }).slice(0, 8),
        'DIRECT HARVEST',
      )}

      {/* Stores near you — real stores */}
      <View style={styles.rowSection}>
        <View style={styles.sectionHeaderRow}>
          <View style={styles.rowTitleWrap}>
            <Ionicons name="storefront-outline" size={16} color={BRAND_COLORS.goldenYellowPressed} />
            <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
              Stores near you
            </Text>
          </View>
          <Text style={[styles.storesCount, { color: surface.textMuted }]}>
            {nearbyStores.length} verified partner{nearbyStores.length === 1 ? '' : 's'} in {zone.city}
          </Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.rowScroll}
        >
          {sponsoredStores.map((ad) => (
            <Pressable
              key={`sp-${ad.campaign_id}`}
              onPress={() => {
                void supabase.rpc('record_ad_event', {
                  p_campaign_id: ad.campaign_id,
                  p_event_type: 'click',
                  p_viewer_key: adViewerSalt,
                });
                setSelectedCategory('All');
                setSearchQuery(ad.store_name);
                setHomeToast(`${ad.store_name} catalogue is shown below · Sponsored`);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Sponsored: ${ad.store_name}`}
              style={[
                styles.storeCard,
                {
                  backgroundColor: 'rgba(255,199,3,0.10)',
                  borderColor: 'rgba(255,199,3,0.55)',
                  borderWidth: 1.5,
                },
              ]}
            >
              <View style={styles.storeCardTop}>
                <View style={[styles.storeAvatar, { backgroundColor: BRAND_COLORS.goldenYellow }]}>
                  <Ionicons name="megaphone" size={18} color={BRAND_COLORS.charcoalBlack} />
                </View>
                <View style={[styles.storeOpenChip, { backgroundColor: BRAND_COLORS.goldenYellow }]}>
                  <Text style={[styles.storeOpenText, { color: BRAND_COLORS.charcoalBlack }]}>SPONSORED</Text>
                </View>
              </View>
              <Text style={[styles.storeName, { color: surface.textPrimary }]} numberOfLines={2}>
                {ad.headline}
              </Text>
              <Text style={[styles.storeMetaRow, { color: surface.textMuted }]} numberOfLines={1}>
                {ad.store_name}
              </Text>
            </Pressable>
          ))}
          {nearbyStores.map((st) => (
            <Pressable
              key={st.id}
              onPress={() => {
                // Filter the product grid to this store's catalogue (real filter).
                setSelectedCategory('All');
                setSearchQuery(st.name);
                setHomeToast(`${st.name} catalogue is shown below`);
              }}
              accessibilityRole="button"
              accessibilityLabel={st.name}
              style={[styles.storeCard, { backgroundColor: surface.surface1, borderColor: surface.border }]}
            >
              <View style={styles.storeCardTop}>
                <View style={[styles.storeAvatar, { backgroundColor: BRAND_COLORS.goldenYellowGlow }]}>
                  <Ionicons name="storefront" size={18} color={BRAND_COLORS.goldenYellowPressed} />
                </View>
                <View
                  style={[
                    styles.storeOpenChip,
                    { backgroundColor: st.is_open ? 'rgba(22,163,74,0.14)' : 'rgba(220,38,38,0.14)' },
                  ]}
                >
                  <Text
                    style={[
                      styles.storeOpenText,
                      { color: st.is_open ? '#16A34A' : STATUS_COLORS.error },
                    ]}
                  >
                    {st.is_open ? 'OPEN NOW' : 'CLOSED'}
                  </Text>
                </View>
              </View>
              <Text style={[styles.storeName, { color: surface.textPrimary }]} numberOfLines={2}>
                {st.name}
              </Text>
              <Text style={[styles.storeAddr, { color: surface.textMuted }]} numberOfLines={1}>
                {st.address_line1}
              </Text>
              <View style={styles.storeMetaRow}>
                <Ionicons name="time-outline" size={12} color={surface.textMuted} />
                <Text style={[styles.storeMetaText, { color: surface.textMuted }]}>
                  {st.prep_time_minutes} min prep · min {formatPaise(st.min_order_paise)}
                </Text>
              </View>
              <View style={styles.storeCta}>
                <Text style={styles.storeCtaText}>View catalogue</Text>
                <Ionicons name="arrow-forward" size={12} color={BRAND_COLORS.charcoalBlack} />
              </View>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {/* Daily Morning Essentials */}
      {renderThemedRow(
        'Daily Morning Essentials',
        'sunny-outline',
        products.filter((pr) => pr.category_name.toLowerCase().includes('dairy')).slice(0, 8),
        'BEFORE 7 AM',
      )}

      {/* Steal Deals Under ₹99 */}
      {renderThemedRow(
        'Steal Deals — Under ₹99 Store',
        'pricetag-outline',
        products
          .filter((pr) => pr.selling_price_paise <= 9900 && pr.available_to_sell > 0)
          .slice(0, 8),
        'FAST MOVING',
      )}

      {/* Makrana Marble & Bulk Concierge (Stitch dark card) */}
      <View style={styles.conciergeCard}>
        <LinearGradient
          colors={['#121316', '#242018']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.conciergeGradient}
        >
          <View style={styles.conciergeBadge}>
            <Text style={styles.conciergeBadgeText}>◆ MAKRANA MARBLE & BULK CONCIERGE</Text>
          </View>
          <Text style={styles.conciergeTitle}>
            A wedding, a party, or something not in the catalogue?
          </Text>
          <Text style={styles.conciergeSub}>
            Bulk water bottles, marble cutting tools or a special kirana item — we source it directly from the market.
          </Text>
          <Pressable
            onPress={() => navigation.navigate('RequestIt')}
            accessibilityRole="button"
            accessibilityLabel="Request a product now"
            style={({ pressed }) => [
              styles.conciergeCta,
              { opacity: pressed ? 0.9 : 1 },
            ]}
          >
            <Ionicons name="sparkles" size={15} color={BRAND_COLORS.charcoalBlack} />
            <Text style={styles.conciergeCtaText}>Request A Product Now</Text>
          </Pressable>
        </LinearGradient>
      </View>

      {/*
        Welcome offers — first-time customers only.

        Placed above the promo carousel because it is the most specific thing on
        the screen: a brand-new customer has exactly one question ("what do I
        get for trying this?") and this answers it before anything else asks for
        their attention.

        `onSelect` sets the code and shows a toast. It deliberately does not
        touch the cart total — `cart-preview` recomputes the discount when the
        basket opens, and `checkout-create-order` recomputes it again. Doing the
        arithmetic here as well would mean three implementations that can
        disagree, and the customer would see the wrong number win.
      */}
      {showWelcomeOffers ? (
        <View style={styles.welcomeOffersWrap}>
          <WelcomeOffersSlider
            selectedCode={selectedWelcomeCode}
            onSelect={(_id, code) => handleWelcomeSelect(code)}
          />
        </View>
      ) : null}

      {/* Golden Promo Carousel — offers stack (Stitch-faithful placement) */}
      <View style={styles.promoBanner}>
        <GradientBanner
          slide={PROMO_SLIDES[promoIndex]}
          index={promoIndex}
          totalSlides={PROMO_SLIDES.length}
          image={PROMO_SLIDES[promoIndex].image}
          onPressCta={() => {
            const slide = PROMO_SLIDES[promoIndex];
            if (slide.openZaffy) openZaffyWithPrompt('What would you like to order?');
            else if (slide.action === 'request') navigation.navigate('RequestIt');
            else if (slide.action === 'stores') {
              setSelectedCategory('All');
              setHomeToast('Stores are listed above under Nearby stores');
            } else setSelectedCategory(slide.category);
          }}
        />
        {adBanners.length > 0 ? (
          <View style={{ marginTop: SPACING.sm, gap: SPACING.xs }}>
            {adBanners.slice(0, 3).map((b) => (
              <Pressable
                key={`adbn-${b.campaign_id}`}
                onPress={() => {
                  void supabase.rpc('record_ad_event', {
                    p_campaign_id: b.campaign_id,
                    p_event_type: 'click',
                    p_viewer_key: adViewerSalt,
                  });
                  setSelectedCategory('All');
                  setSearchQuery(b.store_name);
                  setHomeToast(`${b.store_name} · Sponsored`);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Sponsored banner: ${b.headline}`}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  borderWidth: 1.5,
                  borderColor: 'rgba(255,199,3,0.55)',
                  backgroundColor: 'rgba(255,199,3,0.10)',
                  borderRadius: RADII.lg,
                  paddingHorizontal: SPACING.md,
                  paddingVertical: SPACING.sm,
                }}
              >
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 12,
                    backgroundColor: BRAND_COLORS.goldenYellow,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons name="megaphone" size={17} color={BRAND_COLORS.charcoalBlack} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '900', color: surface.textPrimary }}>
                    {b.headline}
                  </Text>
                  <Text numberOfLines={1} style={{ fontSize: TYPOGRAPHY.bodySm.fontSize, color: surface.textMuted }}>
                    {b.store_name} · Slot {b.banner_slot}
                  </Text>
                </View>
                <View
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 3,
                    borderRadius: 999,
                    backgroundColor: BRAND_COLORS.goldenYellow,
                  }}
                >
                  <Text style={{ fontSize: 9, fontWeight: '900', color: BRAND_COLORS.charcoalBlack }}>SPONSORED</Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}
        <View style={{ marginTop: SPACING.sm }}>
          <AssuranceStrip
            mode="light"
            items={[
              { icon: 'shield-checkmark', label: '100% Original' },
              { icon: 'flash', label: '25-30 Min Drop' },
              { icon: 'trending-down', label: 'Mandi Pricing' },
              { icon: 'cash-outline', label: 'COD' },
            ]}
          />
        </View>
      </View>

      <ReorderRail />

      {/* Coming Soon — new verticals (W7 backend live; honest placeholders) */}
      <View style={styles.sectionHeaderRow}>
        <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
          Coming soon
        </Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{
          gap: SPACING.md,
          paddingHorizontal: SPACING.screenPadding,
          paddingBottom: SPACING.xs,
        }}
      >
        <ComingSoonCard
          mode="light"
          icon="medkit-outline"
          title="Medicine Delivery"
          subtitle="₹69 din · ₹99 raat (10PM–6AM)"
          note="Coming to checkout soon"
          onPress={() =>
            setHomeToast('Medicine delivery is coming soon')
          }
        />
        <ComingSoonCard
          mode="light"
          icon="shirt-outline"
          title="Laundry Pickup"
          subtitle="₹40 jodi · ₹20 single · ₹10 press"
          note="Wash + Press included · free pickup"
          onPress={() => navigation.navigate('Laundry')}
        />
        <ComingSoonCard
          mode="light"
          icon="build-outline"
          title="Zaff Service"
          subtitle="Quotes from verified professionals"
          note="LIVE · Repair · Cleaning · Appliance"
          onPress={() => navigation.navigate('Services')}
        />
      </ScrollView>

      {/* Trending Right Now Section Header */}
      <View style={styles.sectionHeaderRow}>
        <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
          Trending now
        </Text>
        <Pressable
          onPress={() => navigation.navigate('CategoryDeepDive', { category: undefined })}
          accessibilityRole="button"
          style={styles.seeAllBtn}
        >
          <Text style={[styles.seeAllText, { color: surface.textPrimary }]}>
            See All
          </Text>
          <Ionicons name="arrow-forward" size={15} color={surface.textPrimary} />
        </Pressable>
      </View>

      {errorMsg !== null ? (
        <ErrorRetryBanner
          message={errorMsg}
          retryLabel={t.retryBtn}
          onRetry={loadCatalogue}
          mode="light"
        />
      ) : null}

      {loading ? <LoadingSkeleton rows={4} mode="light" /> : null}
    </View>
  );

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: surface.canvasLowest }]}
      edges={['top', 'left', 'right']}
    >
      {Platform.OS === 'web' ? (
        <FlatList
          data={loading ? [] : filteredProducts}
          numColumns={2}
          keyExtractor={(item) => item.product_id}
          renderItem={renderProductCard}
          ListHeaderComponent={renderListHeader()}
          ListEmptyComponent={
            !loading ? (
              <View style={styles.emptyPad}>
                <EmptyState
                  title={t.emptyCartTitle}
                  subtitle={t.emptyCartSubtitle}
                  mode="light"
                />
              </View>
            ) : null
          }
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        />
      ) : (
        <FlashList
          data={loading ? [] : filteredProducts}
          numColumns={2}
          keyExtractor={(item) => item.product_id}
          renderItem={renderProductCard}
          ListHeaderComponent={renderListHeader()}
          ListEmptyComponent={
            !loading ? (
              <View style={styles.emptyPad}>
                <EmptyState
                  title={t.emptyCartTitle}
                  subtitle={t.emptyCartSubtitle}
                  mode="light"
                />
              </View>
            ) : null
          }
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* Sticky cart pill — free-delivery progress + gold CTA (Blinkit/Zepto style) */}
      {totalCount > 0 ? (
        <Animated.View style={[styles.stickyCartPillWrap, pillAnimatedStyle]}>
          <Pressable
            onPress={() => setCartPreviewOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`${totalCount} items, ${formatPaise(
              totals.grandTotalPaise,
            )}, view cart`}
            style={({ pressed }) => [
              styles.stickyCartPill,
              {
                backgroundColor: surface.canvasLowest,
                borderColor: surface.border,
                opacity: pressed ? 0.96 : 1,
                transform: [{ scale: pressed ? 0.985 : 1 }],
              },
            ]}
          >
            {/* Free-delivery progress strip */}
            <View
              style={[
                styles.stickyProgressTrack,
                { backgroundColor: surface.surface3 },
              ]}
              onLayout={(e) => {
                trackWidth.value = e.nativeEvent.layout.width;
              }}
            >
              <Animated.View
                style={[
                  styles.stickyProgressFill,
                  {
                    backgroundColor:
                      remainingForFreePaise > 0
                        ? BRAND_COLORS.goldenYellow
                        : BRAND_COLORS.electricGreen,
                  },
                  progressAnimatedStyle,
                ]}
              />
            </View>

            <View style={styles.stickyCartRow}>
              {/* Cart icon + count badge */}
              <View style={styles.stickyCartIconWrap}>
                <LinearGradient
                  colors={BRAND_GRADIENTS.gold}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.stickyCartIconBg}
                >
                  <Ionicons name="cart" size={18} color={BRAND_COLORS.charcoalBlack} />
                </LinearGradient>
                <Animated.View style={[styles.stickyCountBadge, countAnimatedStyle]}>
                  <Text style={styles.stickyCountBadgeText}>{totalCount}</Text>
                </Animated.View>
              </View>

              {/* Status + total */}
              <View style={styles.stickyCartInfo}>
                <Text
                  style={[
                    styles.stickyCartStatus,
                    {
                      color:
                        remainingForFreePaise > 0
                          ? surface.textSecondary
                          : BRAND_COLORS.electricGreen,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {remainingForFreePaise > 0
                    ? `${formatPaise(remainingForFreePaise)} more for FREE delivery`
                    : 'FREE delivery unlocked ✨'}
                </Text>
                <Text style={[styles.stickyCartTotal, { color: surface.textPrimary }]}>
                  {formatPaise(totals.grandTotalPaise)}
                </Text>
              </View>

              {/* CTA */}
              <View style={styles.stickyCartCta}>
                <Text style={styles.stickyCartCtaText}>{t.viewCartBtn}</Text>
                <Ionicons
                  name="arrow-forward"
                  size={16}
                  color={BRAND_COLORS.charcoalBlack}
                />
              </View>
            </View>
          </Pressable>
        </Animated.View>
      ) : null}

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
                  Photo or WhatsApp list
                </Text>
                <Text style={[styles.modalSubtitle, { color: surface.textMuted }]}>
                  One item per line or comma — we match it against the catalogue and add it to your cart.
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
                  WhatsApp / Text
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
                  Photo of a list (OCR)
                </Text>
              </Pressable>
            </View>

            {parchiTab === 'photo' ? (
              <View style={[styles.parchiPhotoBox, { backgroundColor: surface.surface1, borderColor: surface.border }]}>
                <Ionicons name="scan-outline" size={26} color="#16A34A" />
                <Text style={[styles.parchiPhotoTitle, { color: surface.textPrimary }]}>
                  Take a photo of your list or choose one from the gallery
                </Text>
                <Text style={[styles.parchiPhotoSub, { color: surface.textMuted }]}>
                  OCR reads handwritten lists in Hindi, English or Hinglish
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
                    startVoice((t) => setParchiText((p) => (p ? `${p}\n${t}` : t)), (m) => setParchiNote(m))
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
                          No matches found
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
              Replace Basket?
            </Text>
            <Text style={[styles.modalBody, { color: surface.textMuted }]}>
              ZAFF-IT delivers one store per order so your items arrive together.
              Replace your current basket with {pendingSwitchItem?.storeName ?? 'this store'}?
            </Text>
            <View style={styles.modalActions}>
              <PrimaryButton
                label={t.cancelBtn}
                variant="outline"
                onPress={() => setPendingSwitchItem(null)}
                mode="light"
                style={styles.modalBtn}
              />
              <PrimaryButton
                label={t.confirmBtn}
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

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: SPACING.screenPadding,
    paddingBottom: 96,
  },
  headerSections: {
    gap: SPACING.md,
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.md,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  headerLogoWrap: {
    width: 48,
    height: 32,
    borderRadius: RADII.sm,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  headerLogo: {
    width: 44,
    height: 28,
  },
  brandTitle: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  brandTagline: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '500',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  coinChip: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  coinMark: {
    width: 44,
    height: 44,
  },
  brandLogo: {
    width: 55,
    height: 26,
  },
  brandWordmark: {
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.4,
    color: BRAND_COLORS.charcoalBlack,
  },
  etaPill: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 3,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  etaPillText: {
    fontSize: 10,
    fontWeight: '800' as const,
    color: BRAND_COLORS.goldPressedText,
    letterSpacing: 0.3,
  },
  coinsChipText: {
    fontSize: 12,
    fontWeight: '900' as const,
    color: BRAND_COLORS.charcoalBlack,
    letterSpacing: 0.2,
  },
  bellBtn: {
    minWidth: TOUCH_TARGETS.minSize,
    minHeight: TOUCH_TARGETS.minSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    minWidth: 18,
    height: 18,
    borderRadius: RADII.full,
    backgroundColor: STATUS_COLORS.error,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  notifBadgeText: {
    color: BRAND_COLORS.pureWhite,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '800',
  },
  avatarBtn: {
    width: TOUCH_TARGETS.minSize,
    height: TOUCH_TARGETS.minSize,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.lg,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    gap: SPACING.sm,
  },
  locationTextWrap: {
    flex: 1,
  },
  locationSub: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '500',
  },
  locationMain: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '700',
  },
  taglineBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 8,
    paddingHorizontal: 16,
  },
  activeFilterRow: { marginTop: SPACING.xs },
  activeFilterChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    borderRadius: RADII.full,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  activeFilterText: { fontSize: 12, fontWeight: '700', maxWidth: 220 },
  activeFilterClear: { marginLeft: 2 },
  taglineMuted: { fontSize: 16, fontWeight: '700', letterSpacing: 0.3 },
  taglineHighlight: { fontSize: 16, fontWeight: '900', color: BRAND_COLORS.goldenYellow, letterSpacing: 0.4 },
  speedBadge: {
    marginLeft: 8,
    backgroundColor: '#1C1F24',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#2D3239',
  },
  speedBadgeText: { fontSize: 10, fontWeight: '800', color: BRAND_COLORS.goldenYellow, letterSpacing: 0.5 },
  searchWrap: {
    // Full-bleed: bar spans the whole screen width (screen yaha se waha)
    marginHorizontal: 0,
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#121417', // deep carbon bar (design)
    borderWidth: 1,
    borderColor: '#262A30',
    borderRadius: 14,
    height: 64, // Blinkit-style tall command bar
    paddingLeft: 14,
    paddingRight: 8,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 5,
    elevation: 4,
  },
  searchLensIcon: { marginRight: 10 },
  searchInputWrap: { flex: 1, justifyContent: 'center' },
  searchInput: {
    flex: 1,
    fontSize: 16.5,
    fontWeight: '600',
    minHeight: TOUCH_TARGETS.minSize,
    paddingVertical: 0,
  },
  searchOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
  },
  searchOverlayText: {
    color: '#8E95A0', // typewriter gray (design)
    fontSize: 15,
    fontWeight: '500',
    flexShrink: 1,
  },
  searchCursor: {
    color: BRAND_COLORS.goldenYellow, // glowing brand caret |
    fontSize: 16,
    fontWeight: '800',
    marginLeft: 2,
    textShadowColor: 'rgba(255,214,0,0.75)',
    textShadowRadius: 6,
  },
  searchAction: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionHub: { flexDirection: 'row', alignItems: 'center' },
  actionDivider: {
    width: 1,
    height: 20,
    backgroundColor: '#2E343D', // ultra-thin divider (design)
    marginHorizontal: 4,
  },
  askZaffyCard: {
    backgroundColor: BRAND_COLORS.goldSoft,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldenYellow,
    padding: SPACING.md,
    gap: SPACING.md,
    overflow: 'hidden',
    ...GLOW.goldSoft,
  },
  askZaffyTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  zaffyMascotBadge: {
    width: 52,
    height: 52,
    borderRadius: RADII.md,
    backgroundColor: 'rgba(255,255,255,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zaffyMascotImage: {
    width: 46,
    height: 46,
  },
  askZaffyTitleWrap: {
    flex: 1,
  },
  askZaffyTitle: {
    color: BRAND_COLORS.charcoalBlack,
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '800',
  },
  askZaffySub: {
    color: '#334155',
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '600',
  },
  askZaffyGoBtn: {
    width: TOUCH_TARGETS.minSize,
    height: TOUCH_TARGETS.minSize,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.charcoalBlack,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickPromptsRow: {
    gap: SPACING.sm,
  },
  quickPromptChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: BRAND_COLORS.pureWhite,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.md,
  },
  quickPromptText: {
    color: BRAND_COLORS.charcoalBlack,
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '700',
  },
  welcomeOffersWrap: {
    // Negative side margin so the full-bleed slider can ignore the list's own
    // horizontal padding and let the next card peek at the screen edge — the
    // standard carousel affordance that says "there is more to the right".
    marginHorizontal: -SPACING.screenPadding,
    marginBottom: SPACING.md,
  },
  promoBanner: {
    backgroundColor: BRAND_COLORS.goldMid,
    borderRadius: RADII.lg,
    padding: SPACING.sm,
    gap: SPACING.sm,
    overflow: 'hidden',
  },
  promoLeft: {
    flex: 1,
    gap: SPACING.xs,
  },
  sponsoredPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    backgroundColor: BRAND_COLORS.charcoalBlack,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADII.full,
  },
  sponsoredText: {
    color: BRAND_COLORS.pureWhite,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '700',
  },
  promoHeadline: {
    color: BRAND_COLORS.charcoalBlack,
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '800',
    marginTop: 2,
  },
  promoSub: {
    color: BRAND_COLORS.charcoalBlack,
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '700',
  },
  promoCta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: SPACING.xs,
    backgroundColor: BRAND_COLORS.charcoalBlack,
    borderRadius: RADII.full,
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.md,
    marginTop: SPACING.xs,
  },
  promoCtaText: {
    color: BRAND_COLORS.pureWhite,
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '700',
  },
  promoRight: {
    paddingLeft: SPACING.md,
  },
  promoArtImage: {
    width: 112,
    height: 88,
    borderRadius: RADII.lg,
  },
  carouselDots: {
    position: 'absolute',
    bottom: 8,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: RADII.full,
    backgroundColor: 'rgba(18, 20, 22, 0.25)',
  },
  dotActive: {
    backgroundColor: BRAND_COLORS.charcoalBlack,
    width: 8,
    height: 8,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.xs,
  },
  sectionTitle: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.xs,
  },
  seeAllText: {
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '700',
  },
  categoriesStrip: {
    gap: SPACING.sm,
  },
  catCard: {
    width: 82,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    alignItems: 'center',
    gap: SPACING.xs,
  },
  catIconBox: {
    width: 52,
    height: 52,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catLabel: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '700',
    textAlign: 'center',
  },
  savingsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: SEMANTIC_RAMPS.warning.surface,
    borderRadius: RADII.lg,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    minHeight: TOUCH_TARGETS.recommendedSize,
  },
  savingsTagBadge: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    backgroundColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  savingsTextWrap: {
    flex: 1,
  },
  savingsTitle: {
    color: BRAND_COLORS.charcoalBlack,
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '800',
  },
  savingsSub: {
    color: '#334155',
    fontSize: TYPOGRAPHY.bodySm.fontSize,
  },
  emptyPad: {
    paddingVertical: SPACING.lg,
  },
  productCard: {
    flex: 1,
    margin: 4,
    padding: SPACING.sm,
    borderRadius: RADII.lg,
    borderWidth: 1,
    gap: SPACING.xs,
    overflow: 'hidden',
  },
  productVisualBox: {
    height: 96,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  productImage: {
    width: '100%',
    height: '100%',
  },
  productArtText: {
    fontSize: 44,
  },
  discountBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: BRAND_COLORS.electricGreen,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  discountBadgeText: {
    color: BRAND_COLORS.pureWhite,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  freshBadge: {
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  freshBadgeText: {
    color: BRAND_COLORS.charcoalBlack,
  },
  heartBtn: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  etaChip: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: RADII.full,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  etaText: {
    fontSize: 10,
    fontWeight: '800',
  },
  productName: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
    minHeight: 36,
  },
  unitLabel: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
  },
  savingsText: {
    fontSize: 10,
    fontWeight: '700',
    color: BRAND_COLORS.electricGreen,
    marginTop: -2,
  },
  productBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
    gap: 4,
  },
  priceStack: {
    flexShrink: 1,
  },
  sellingPrice: {
    fontSize: 15,
    fontWeight: '800',
  },
  mrpPrice: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    textDecorationLine: 'line-through',
  },
  addButton: {
    minWidth: 68,
    minHeight: 42,
    borderRadius: RADII.sm,
    backgroundColor: BRAND_COLORS.electricGreen,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
    gap: 2,
  },
  addButtonText: {
    color: BRAND_COLORS.pureWhite,
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '800',
  },
  stepperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: BRAND_COLORS.electricGreen,
    borderRadius: RADII.sm,
    minHeight: 42,
  },
  stepperBtn: {
    minWidth: 34,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperQty: {
    color: BRAND_COLORS.pureWhite,
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '800',
    minWidth: 16,
    textAlign: 'center',
  },
  oosBadge: {
    minHeight: 42,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.sm,
    borderWidth: 1,
    justifyContent: 'center',
  },
  oosText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '600',
  },
  /**
   * Floating layer.
   *
   * A centred column so both elements share one optical axis — the nudge sits
   * above the pill like a label above a button. `bottom: 96` clears the tab-bar
   * capsule (62dp) plus the ZAFF disc's 22dp rise plus a 12dp gap.
   */
  floatingLayer: {
    position: 'absolute',
    left: 0,
    right: 0,
    // The screen area above the tab bar is the containing block, not the full
    // viewport: measured 809dp tall on a 915dp window, so the tab bar already
    // reserves 106dp below this layer. Adding 96 here put the pill 202dp off the
    // bottom — floating in the middle of the product grid instead of hovering
    // over it. 10dp lands it just above the capsule.
    bottom: 10,
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.screenPadding,
  },

  /**
   * Free-delivery nudge.
   *
   * Ambient, not an action: cream surface, hairline border, no shadow. It is
   * allowed to be quiet because it disappears the moment delivery is free —
   * the cart pill is the thing that stays.
   */
  freeNudge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    alignSelf: 'center',
    maxWidth: '100%',
    paddingLeft: SPACING.sm,
    paddingRight: 6,
    paddingVertical: 7,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: 'rgba(255,199,3,0.45)',
    // Opaque, not the cream surface: against the product grid that cream was
    // indistinguishable from the cards behind it and the nudge stopped reading
    // as a floating element at all.
    backgroundColor: '#FFFFFF',
    // Neutral shadow, same reasoning as the cart pill: a brand-tinted one bleeds
    // gold onto the cards underneath.
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.10,
    shadowRadius: 6,
    elevation: 3,
  },
  freeNudgeEarned: {
    borderColor: 'rgba(22,163,74,0.28)',
  },
  freeNudgeText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '600',
    flexShrink: 1,
  },
  /** Progress hairline, top-aligned with the text rather than under it. */
  freeNudgeTrack: {
    width: 42,
    height: 4,
    borderRadius: RADII.full,
    overflow: 'hidden',
  },
  freeNudgeFill: {
    height: '100%',
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldDeep,
  },

  /**
   * Compact cart pill — icon + count, nothing else.
   *
   * Deliberately small (48dp). It is the one element in this layer that is
   * always present, so it earns the gold, but it does not need to shout: the
   * count is the only information required to decide whether to open it.
   */
  cartPill: {
    alignSelf: 'center',
    borderRadius: RADII.full,
    borderWidth: 2,
    borderColor: 'rgba(18,20,22,0.10)',
  },
  cartPillGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    height: 48,
    paddingLeft: 14,
    paddingRight: 6,
    borderRadius: RADII.full,
  },
  /** Count sits in a charcoal chip so it reads as a badge, not a label. */
  cartPillCount: {
    minWidth: 26,
    height: 26,
    borderRadius: 13,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND_COLORS.charcoalBlack,
  },
  cartPillCountText: {
    color: BRAND_COLORS.goldenYellow,
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '800',
  },

  /** Cart preview sheet. */
  cartPreviewHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    paddingBottom: SPACING.md,
  },
  cartPreviewTitle: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
  },
  cartPreviewSubtitle: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '600',
    marginTop: 2,
  },
  cartPreviewTotal: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
  },
  cartPreviewList: {
    maxHeight: 260,
  },
  cartPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
  },
  cartPreviewThumb: {
    width: 38,
    height: 38,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  cartPreviewThumbImg: {
    width: '100%',
    height: '100%',
  },
  cartPreviewItemName: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
  },
  cartPreviewItemMeta: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '500',
    marginTop: 1,
  },
  cartPreviewQty: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
    opacity: 0.7,
  },
  cartPreviewLineTotal: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '800',
    minWidth: 56,
    textAlign: 'right',
  },
  cartPreviewCta: {
    marginTop: SPACING.md,
    borderRadius: RADII.full,
    overflow: 'hidden',
  },
  cartPreviewCtaGradient: {
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    borderRadius: RADII.full,
  },
  cartPreviewCtaText: {
    color: BRAND_COLORS.charcoalBlack,
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '800',
  },
  stickyCartPillWrap: {
    position: 'absolute',
    left: SPACING.screenPadding,
    right: SPACING.screenPadding,
    bottom: SPACING.md,
    zIndex: Z_INDEX.floatingCart,
  },
  stickyCartPill: {
    borderRadius: RADII.xl,
    borderWidth: 1,
    overflow: 'hidden',
    ...GLOW.goldSoft,
  },
  stickyProgressTrack: {
    height: 5,
    width: '100%',
    overflow: 'hidden',
  },
  stickyProgressFill: {
    height: '100%',
    borderRadius: RADII.full,
  },
  stickyCartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
  },
  stickyCartIconWrap: {
    position: 'relative',
  },
  stickyCartIconBg: {
    width: 40,
    height: 40,
    borderRadius: RADII.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickyCountBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.charcoalBlack,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: BRAND_COLORS.pureWhite,
  },
  stickyCountBadgeText: {
    color: BRAND_COLORS.goldenYellow,
    fontSize: 11,
    fontWeight: '800',
  },
  stickyCartInfo: {
    flex: 1,
    gap: 2,
  },
  stickyCartStatus: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
  },
  stickyCartTotal: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
  },
  stickyCartCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.lg,
    ...GLOW.goldSoft,
  },
  stickyCartCtaText: {
    color: BRAND_COLORS.charcoalBlack,
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '800',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: SPACING.screenPadding,
  },
  modalCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  modalTitle: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '700',
  },
  modalBody: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    lineHeight: TYPOGRAPHY.bodyMd.lineHeight,
  },
  modalActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  modalBtn: {
    flex: 1,
  },
  zaffyModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  closeBtn: {
    minWidth: TOUCH_TARGETS.minSize,
    minHeight: TOUCH_TARGETS.minSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zaffyInput: {
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
  zaffyReplyBox: {
    padding: SPACING.md,
    borderRadius: RADII.md,
  },
  zaffyReplyText: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    lineHeight: TYPOGRAPHY.bodyMd.lineHeight,
  },
  // ---- Stitch home wave: live strip ----
  liveStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    gap: 8,
  },
  liveDotWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 999,
    backgroundColor: BRAND_COLORS.electricGreen,
  },
  liveDotText: {
    fontSize: 10,
    fontWeight: '900',
    color: BRAND_COLORS.electricGreen,
    letterSpacing: 0.5,
  },
  liveStripMain: {
    flex: 1,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
  },
  // ---- Parchi banner ----
  // ---- ZAFFFIRST coupon banner ----
  couponBanner: { marginTop: SPACING.sm },
  couponGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  couponLeft: { flex: 1, paddingRight: SPACING.sm },
  couponBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(14,42,22,0.18)',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    marginBottom: 5,
  },
  couponBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    color: BRAND_COLORS.goldInkDeep,
    letterSpacing: 0.6,
  },
  couponTitle: {
    fontSize: TYPOGRAPHY.headlineLg.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.charcoalBlack,
  },
  couponSub: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
    color: BRAND_COLORS.goldInkDeep,
    marginTop: 2,
  },
  couponCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: SPACING.sm,
  },
  couponCodeChip: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: BRAND_COLORS.goldInkDeep,
    borderRadius: RADII.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  couponCodeText: {
    fontSize: 11,
    fontWeight: '900',
    color: BRAND_COLORS.goldInkDeep,
    letterSpacing: 0.4,
  },
  couponApplyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: BRAND_COLORS.charcoalBlack,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
  },
  couponApplyText: {
    fontSize: 11,
    fontWeight: '900',
    color: BRAND_COLORS.goldenYellow,
    letterSpacing: 0.4,
  },
  // ---- Shop By Category grid ----
  catGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: SPACING.xs,
  },
  catGridTile: {
    width: '31.5%',
    flexGrow: 1,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    paddingVertical: SPACING.sm,
    paddingHorizontal: 4,
  },
  catGridLabel: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '800',
    marginTop: 6,
    textAlign: 'center',
  },
  catGridSub: {
    fontSize: 10,
    marginTop: 1,
    textAlign: 'center',
  },
  catGridTileRequest: {
    width: '31.5%',
    flexGrow: 1,
    borderRadius: RADII.md,
    overflow: 'hidden',
  },
  catGridTileRequestGradient: {
    alignItems: 'center',
    paddingVertical: SPACING.sm,
    paddingHorizontal: 4,
    width: '100%',
  },
  catIconBoxGold: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    backgroundColor: 'rgba(255,199,3,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255,199,3,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  catGridLabelGold: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.goldenYellow,
    marginTop: 6,
    textAlign: 'center',
  },
  catGridSpecialChip: {
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginTop: 3,
  },
  catGridSpecialText: {
    fontSize: 8,
    fontWeight: '900',
    color: BRAND_COLORS.charcoalBlack,
    letterSpacing: 0.5,
  },
  // ---- Themed horizontal rows ----
  rowSection: { marginTop: SPACING.lg },
  rowTitleWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowBadge: {
    backgroundColor: 'rgba(255,199,3,0.2)',
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  rowBadgeText: {
    fontSize: 8,
    fontWeight: '900',
    color: BRAND_COLORS.goldenYellowPressed,
    letterSpacing: 0.5,
  },
  rowScroll: { gap: 8, paddingRight: SPACING.lg },
  rowCardWrap: { width: 132 },
  rowEmpty: { fontSize: TYPOGRAPHY.bodySm.fontSize, paddingVertical: SPACING.md },
  rowCard: {
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: 6,
  },
  rowCardVisual: {
    height: 84,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  rowCardImage: { width: 66, height: 66 },
  rowCardArt: { fontSize: 34 },
  rowCardBadge: {
    position: 'absolute',
    top: 4,
    left: 4,
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  rowCardBadgeText: { fontSize: 8, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },
  rowCardName: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
    minHeight: 30,
  },
  rowCardUnit: { fontSize: 10, marginTop: 1 },
  rowCardPriceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 5,
  },
  rowCardPrice: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '900' },
  rowCardMrp: { fontSize: 9, textDecorationLine: 'line-through' },
  rowCardAdd: {
    width: 30,
    height: 28,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCardStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.sm,
  },
  rowCardStepBtn: {
    width: 26,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCardStepQty: {
    minWidth: 18,
    textAlign: 'center',
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.charcoalBlack,
  },
  // ---- Nearby stores ----
  storesCount: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '600' },
  storeCard: {
    width: 224,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.sm,
  },
  storeCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  storeAvatar: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storeOpenChip: {
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  storeOpenText: { fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },
  storeName: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '800',
    marginTop: 6,
  },
  storeAddr: { fontSize: 10, marginTop: 2 },
  storeMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 5 },
  storeMetaText: { fontSize: 10, fontWeight: '600' },
  storeCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 5,
    marginTop: SPACING.sm,
  },
  storeCtaText: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.charcoalBlack,
  },
  // ---- Concierge card ----
  conciergeCard: { marginTop: SPACING.lg },
  conciergeGradient: {
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  conciergeBadge: { marginBottom: 6 },
  conciergeBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    color: BRAND_COLORS.goldenYellow,
    letterSpacing: 0.6,
  },
  conciergeTitle: {
    fontSize: TYPOGRAPHY.headlineLg.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.pureWhite,
    lineHeight: TYPOGRAPHY.headlineLg.lineHeight,
  },
  conciergeSub: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    lineHeight: TYPOGRAPHY.bodySm.lineHeight,
    color: 'rgba(255,255,255,0.72)',
    marginTop: 5,
  },
  conciergeCta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    marginTop: SPACING.md,
  },
  conciergeCtaText: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.charcoalBlack,
  },
  // ---- Home toast ----
  homeToastWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 116,
    alignItems: 'center',
  },
  homeToastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '92%',
    backgroundColor: '#1A1D20',
    borderRadius: 999,
    paddingHorizontal: SPACING.md,
    paddingVertical: 9,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  homeToastText: {
    flexShrink: 1,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
    color: BRAND_COLORS.pureWhite,
  },
  // ---- Parchi modal ----
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xl,
    maxHeight: '86%',
  },
  modalGrabber: {
    alignSelf: 'center',
    width: 44,
    height: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(148,163,184,0.5)',
    marginBottom: SPACING.md,
  },
  parchiModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  parchiModalIcon: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSubtitle: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    lineHeight: TYPOGRAPHY.bodySm.lineHeight,
    marginTop: 2,
  },
  liveEtaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
  },
  liveEtaNum: {
    ...TYPOGRAPHY.labelLg,
    letterSpacing: 0.4,
  },
  liveStripTextWrap: { flex: 1 },
  liveStripSub: { ...TYPOGRAPHY.bodySm },
  parchiTabsRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
    marginBottom: SPACING.sm,
  },
  parchiTabChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
  },
  parchiTabText: { ...TYPOGRAPHY.labelMd },
  parchiPhotoBox: {
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.lg,
    alignItems: 'center',
    gap: SPACING.xs,
  },
  parchiPhotoTitle: { ...TYPOGRAPHY.labelLg, textAlign: 'center' },
  parchiPhotoSub: { ...TYPOGRAPHY.bodySm, textAlign: 'center', lineHeight: 18 },
  parchiPhotoBtnRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  parchiPhotoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
  },
  parchiPhotoBtnText: { ...TYPOGRAPHY.labelMd },
  ocrBusyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: SPACING.xs,
  },
  ocrBusyText: { ...TYPOGRAPHY.bodySm },
  parchiVoiceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    marginTop: SPACING.xs,
  },
  parchiVoiceText: { ...TYPOGRAPHY.captionMin },
  parchiInput: {
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    minHeight: 96,
    textAlignVertical: 'top',
  },
  parchiNoteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: SPACING.sm,
  },
  parchiNoteText: {
    flex: 1,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '600',
  },
  parchiResults: { marginTop: SPACING.sm, flexGrow: 0 },
  parchiResultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    marginBottom: 6,
    gap: 8,
  },
  parchiQueryText: { fontSize: 10, fontWeight: '700' },
  parchiMatchName: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '800',
  },
  parchiMatchPrice: { fontSize: 10 },
  parchiNoMatch: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '700' },
  parchiFooter: {
    flexDirection: 'row',
    gap: 8,
    marginTop: SPACING.md,
  },
  parchiParseBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.md,
    paddingVertical: SPACING.sm,
  },
  parchiParseText: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.goldenYellowPressed,
  },
  parchiAddAllBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.md,
    paddingVertical: SPACING.sm,
  },
  parchiAddAllText: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.charcoalBlack,
  },
  // ---- Zaff Fresh godown banner ----
  zaffFreshWrap: { marginTop: SPACING.lg },
  zaffFreshGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  zaffFreshLeft: { flex: 1, paddingRight: SPACING.sm },
  zaffFreshBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    backgroundColor: 'rgba(14,42,22,0.35)',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    marginBottom: 6,
  },
  zaffFreshBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    color: BRAND_COLORS.goldSoftStrong,
    letterSpacing: 0.6,
  },
  zaffFreshTitle: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.pureWhite,
  },
  zaffFreshSub: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    lineHeight: TYPOGRAPHY.bodySm.lineHeight,
    color: 'rgba(255,255,255,0.88)',
    marginTop: 3,
  },
  zaffFreshCta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    backgroundColor: BRAND_COLORS.goldSoftStrong,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 7,
    marginTop: SPACING.sm,
  },
  zaffFreshCtaText: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.greenInk,
  },
  zaffFreshArt: {
    width: 62,
    height: 62,
    borderRadius: RADII.md,
    backgroundColor: 'rgba(255,235,153,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zaffFreshArtText: { fontSize: 22 },
});

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, Share, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { BRAND_COLORS, SURFACE_CREAM as D } from '@zaff-it/shared/tokens';

import { formatPaise, useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import type { CustomerStackParamList } from '@/navigation/types';
import { LoadingSkeleton } from '@/components/StateViews';
import {
  CircleIconButton,
  OffBadge,
  PressableScale,
  ProductImage,
  ProductStage,
  QuantityStepper,
  ShopRow,
  StatusChip,
  TrustStrip,
} from '@/shared/ui';
import type { ProductDetailInput } from '@zaff-it/shared/types';
import { buildDeepLink } from '@/core/navigation/deepLinks';
import {
  loadStockMemory,
  peekStockMemory,
  writeStockMemory,
} from '@/features/catalog/stockMemoryStore';
import { recallStock, rememberStock, stockKey } from '@/features/catalog/stockMemory';
import { styles } from './productDetailStyles';

/* Canonical in @zaff-it/shared/types — re-exported so existing imports keep
 * working while `navigation/types.ts` no longer has to import a screen. */
export type { ProductDetailInput } from '@zaff-it/shared/types';

const FALLBACK_PRODUCT: ProductDetailInput = {
  product_id: 'prod_rice_5kg',
  store_id: 'str_makrana_kirana_01',
  store_name: 'Marwar Kirana & General Store',
  name: 'India Gate Basmati Rice (Classic)',
  brand: 'India Gate',
  description:
    'Aged long-grain basmati rice sourced fresh from Marwar Kirana & General Store, Makrana.',
  unit_label: '5 kg',
  mrp_paise: 49900,
  selling_price_paise: 45900,
  available_to_sell: 15,
  image_url: null,
};

// W29: local wishlist — a REAL persisted feature (AsyncStorage), not a fake
// heart. Shows no fabricated data anywhere; the screen only reflects what the
// platform truly tracks.
const WISHLIST_KEY = 'zaff.wishlist.v1';

type ShopOffer = {
  store_id: string;
  store_name: string;
  city: string | null;
  mrp_paise: number;
  selling_price_paise: number;
  is_available: boolean;
  available_to_sell: number;
};

export const ProductDetailScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const route = useRoute();
  const params = (route.params ?? {}) as {
    product?: ProductDetailInput;
    productId?: string;
    storeId?: string;
  };

  const t = getTranslation(useAppStore((s) => s.language));
  const cartItems = useAppStore((s) => s.cartItems);
  // CR-W25 r3: offers are only from stores whose service zone covers the
  // customer's selected delivery zone.
  const customerZoneId = useAppStore((s) => s.zone.id);
  const addToCart = useAppStore((s) => s.addToCart);
  const updateItemQuantity = useAppStore((s) => s.updateItemQuantity);

  const [product, setProduct] = useState<ProductDetailInput>(params.product ?? FALLBACK_PRODUCT);
  // CR-W25 r4: request identity — a superseded fetch (zone change etc.) must
  // never write stale offers/product over a newer one.
  const fetchSeqRef = useRef(0);
  const [categoryName, setCategoryName] = useState<string | null>(null);
  const [offers, setOffers] = useState<ShopOffer[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState<string>(
    params.product?.store_id ?? params.storeId ?? FALLBACK_PRODUCT.store_id,
  );
  const [loading, setLoading] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  /*
   * The hero is 340 px on a 390 px screen, which is a big picture — but a grocery
   * packshot is read, not glanced at: customers zoom to check the weight, the
   * "no onion no garlic" line, the MRP printed on the packet. One tap opens the
   * photo at full width on a black stage; tap anywhere to close.
   */
  const [photoOpen, setPhotoOpen] = useState(false);
  /*
   * Age of the remembered stock reading, in minutes, when this screen is showing
   * one instead of a live figure. Null means "what you see was just fetched".
   */
  const [stockAgeMinutes, setStockAgeMinutes] = useState<number | null>(null);
  const [wishlisted, setWishlisted] = useState(false);
  const [socialProof, setSocialProof] = useState<{
    enabled: boolean;
    buyers_24h: number;
  } | null>(null);

  const fetchLiveStockAndProduct = useCallback(async () => {
    const targetProductId = params.product?.product_id ?? params.productId;
    const targetStoreId = params.product?.store_id ?? params.storeId;
    /*
     * Only the product is required. A deep link (`/product/<id>`, a shared
     * WhatsApp card) carries no store, and the old guard demanded one — so the
     * whole fetch was skipped and the screen showed the *fallback* product, i.e.
     * a customer who tapped "India Gate Basmati" from a shared link could land on
     * a page for something else entirely. The query below filters by product
     * only, so the store was never needed for it.
     */
    if (!isSupabaseConfigured() || !targetProductId) {
      return;
    }

    const seq = ++fetchSeqRef.current;
    setLoading(true);
    try {
      // W25: ALL local shops selling this product (design: Available from
      // Local Shops) + product meta incl. category for the pill.
      const { data } = await supabase
        .from('store_products')
        .select(
          `
          store_id,
          mrp_paise,
          selling_price_paise,
          is_available,
          products:product_id ( id, name, brand, description, unit_label, image_url, categories:category_id ( id, name ) ),
          stores:store_id ( id, name, city, service_zone_id ),
          inventory ( available_to_sell )
        `,
        )
        .eq('product_id', targetProductId);

      // superseded by a newer fetch? drop this response entirely
      if (seq !== fetchSeqRef.current) return;

      const rows = (data ?? []) as Array<Record<string, unknown>>;
      if (rows.length === 0) {
        // CR-W25 r5: no usable rows (failed fetch / product vanished) — clear
        // the previous zone's offers and zero stock so nothing can be added
        // from a store we can no longer confirm.
        setOffers([]);
        /*
         * Do not turn a failed refresh into "Out of Stock". If we read this shelf
         * recently, say what it said and how old the reading is; if we did not,
         * zero is still the safe answer (nothing can be added from a store we
         * cannot confirm).
         */
        const remembered = recallStock(
          peekStockMemory(),
          stockKey(targetProductId, product.store_id ?? ''),
          Date.now(),
        );
        if (remembered) {
          setStockAgeMinutes(remembered.ageMinutes);
          setProduct((prev) => ({ ...prev, available_to_sell: remembered.entry.qty }));
        } else {
          setStockAgeMinutes(null);
          setProduct((prev) => ({ ...prev, available_to_sell: 0 }));
        }
        return;
      }

      const mappedOffers: ShopOffer[] = [];
      const meta: {
        prod: {
          id: string;
          name: string;
          brand: string | null;
          description: string | null;
          unit_label: string;
          image_url: string | null;
          categories?: { id: string; name: string } | null;
        } | null;
      } = { prod: null };

      rows.forEach((row) => {
        const store = row.stores as unknown as {
          id: string;
          name: string;
          city: string | null;
          service_zone_id: string | null;
        } | null;
        if (!meta.prod) {
          meta.prod = row.products as unknown as typeof meta.prod;
        }
        const inv = Array.isArray(row.inventory)
          ? (row.inventory[0] as { available_to_sell?: number } | undefined)
          : (row.inventory as { available_to_sell?: number } | null);
        if (!store) return;
        // CR-W25 r3: out-of-zone stores never become offers (ineligible
        // offers can't reach selectShop / handleAddToBasket at all)
        if (store.service_zone_id && store.service_zone_id !== customerZoneId) {
          return;
        }
        mappedOffers.push({
          store_id: store.id,
          store_name: store.name,
          city: store.city ?? null,
          mrp_paise: Math.trunc(Number(row.mrp_paise ?? 0)),
          selling_price_paise: Math.trunc(Number(row.selling_price_paise ?? 0)),
          is_available: Boolean(row.is_available),
          available_to_sell: row.is_available
            ? Math.max(0, Math.trunc(inv?.available_to_sell ?? 0))
            : 0,
        });
      });

      if (meta.prod) {
        const prod = meta.prod;
        // keep the arriving store selected unless it vanished from offers
        const keep =
          mappedOffers.find((o) => o.store_id === targetStoreId)?.store_id ??
          mappedOffers[0]?.store_id ??
          '';
        setSelectedStoreId(keep);
        const sel = mappedOffers.find((o) => o.store_id === keep);
        setProduct({
          product_id: prod.id,
          store_id: keep,
          store_name: sel?.store_name ?? product.store_name,
          name: prod.name,
          brand: prod.brand,
          description: prod.description,
          unit_label: prod.unit_label,
          mrp_paise: sel?.mrp_paise ?? Math.trunc(Number(rows[0]?.mrp_paise ?? 0)),
          selling_price_paise:
            sel?.selling_price_paise ?? Math.trunc(Number(rows[0]?.selling_price_paise ?? 0)),
          available_to_sell: sel?.available_to_sell ?? 0,
          image_url: prod.image_url,
        });
        setCategoryName(prod.categories?.name ?? null);
      }
      setOffers(mappedOffers);
    } catch {
      // Keep initial/fallback product data
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.product, params.productId, params.storeId, customerZoneId]);

  useEffect(() => {
    fetchLiveStockAndProduct();
  }, [fetchLiveStockAndProduct]);

  // 065: privacy-safe neighbourhood proof — only renders above k>=3 buyers.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!isSupabaseConfigured() || !product.product_id) return;
      const { data, error } = await supabase.rpc('product_social_proof', {
        p_product_id: product.product_id,
      });
      if (cancelled || error) return;
      if (data && typeof data === 'object') {
        setSocialProof(data as { enabled: boolean; buyers_24h: number });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [product.product_id]);

  // W29: wishlist persistence — read this product's saved state
  useEffect(() => {
    AsyncStorage.getItem(WISHLIST_KEY)
      .then((raw) => {
        if (!raw) return;
        const list = JSON.parse(raw) as string[];
        setWishlisted(list.includes(product.product_id));
      })
      .catch(() => undefined);
  }, [product.product_id]);

  const toggleWishlist = useCallback(() => {
    setWishlisted((w) => {
      const next = !w;
      AsyncStorage.getItem(WISHLIST_KEY)
        .then((raw) => {
          const list = (raw ? (JSON.parse(raw) as string[]) : []).filter(
            (id) => id !== product.product_id,
          );
          if (next) list.push(product.product_id);
          return AsyncStorage.setItem(WISHLIST_KEY, JSON.stringify(list));
        })
        .catch(() => undefined);
      return next;
    });
  }, [product.product_id]);

  // CR-W25: quantity scoped to THIS store — a different-store offer must show
  // Add to Basket (replacement flow), never hijack another store's stepper.
  const cartEntry = cartItems.find(
    (i) => i.productId === product.product_id && i.storeId === product.store_id,
  );
  const inCartQty = cartEntry?.quantity ?? 0;
  // CR-W25 r2: basket totals use the price the item was ADDED at — live offer
  // price changes must not silently rewrite an existing basket line.
  const basketUnitPaise = cartEntry?.unitPricePaise ?? product.selling_price_paise;
  const outOfStock = product.available_to_sell <= 0;

  /* A live read clears the "as of" label and is written to memory. */
  useEffect(() => {
    if (loading || offers.length === 0) return;
    const key = stockKey(product.product_id, selectedStoreId ?? offers[0]?.store_id ?? '');
    void loadStockMemory().then((memory) => {
      writeStockMemory(
        rememberStock(memory, key, product.available_to_sell, !outOfStock, Date.now()),
      );
    });
    setStockAgeMinutes(null);
  }, [loading, offers, selectedStoreId, product.product_id, product.available_to_sell, outOfStock]);
  const lowStock = product.available_to_sell > 0 && product.available_to_sell <= 5;
  const hasSavings = product.mrp_paise > product.selling_price_paise;
  const savingsPct = hasSavings
    ? Math.round(((product.mrp_paise - product.selling_price_paise) * 100) / product.mrp_paise)
    : 0;

  const selectShop = (offer: ShopOffer) => {
    if (!offer.is_available || offer.available_to_sell <= 0) return;
    setSelectedStoreId(offer.store_id);
    setProduct((prev) => ({
      ...prev,
      store_id: offer.store_id,
      store_name: offer.store_name,
      mrp_paise: offer.mrp_paise,
      selling_price_paise: offer.selling_price_paise,
      available_to_sell: offer.available_to_sell,
    }));
  };

  const handleShare = async () => {
    /*
     * A share without a link is a screenshot in a group chat: the friend reads the
     * price, cannot tap it, and has to search the shop by name. `buildDeepLink`
     * emits the same URL the linker parses, so the message opens this product in
     * the app — or in the web export, which serves the same four routes.
     */
    let link = '';
    try {
      link = buildDeepLink({ screen: 'ProductDetail', productId: product.product_id });
    } catch {
      // No linking runtime (an embed, a test): still share the name and price.
    }

    const line = `${product.name} — ${formatPaise(product.selling_price_paise)} on ZAFF-IT`;
    try {
      await Share.share({ message: link ? `${line}\n${link}` : line });
    } catch {
      // share unsupported — silent
    }
  };

  const handleAddToBasket = () => {
    if (outOfStock) return;
    const payload = {
      productId: product.product_id,
      storeId: product.store_id,
      storeName: product.store_name,
      name: product.name,
      unitLabel: product.unit_label,
      unitPricePaise: product.selling_price_paise,
      mrpPaise: product.mrp_paise,
      imageUrl: product.image_url ?? null,
    };
    addToCart(payload);
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: D.background }]}
      edges={['top', 'left', 'right', 'bottom']}
    >
      {loading ? <LoadingSkeleton rows={2} mode="light" /> : null}

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* ── HERO — warm cream, floating chips + circular actions ── */}
        <View style={styles.heroWrap}>
          <LinearGradient
            colors={[D.heroTop, D.heroBottom]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={styles.hero}
          >
            {/* floating top actions */}
            <View style={styles.heroActions}>
              <CircleIconButton
                icon="arrow-back"
                label="Go back"
                onPress={() => {
                  // founder rule: back button on EVERY screen — history ho ya
                  // na ho (deep-link/fresh mount par home tabs par wapas)
                  if (navigation.canGoBack()) {
                    navigation.goBack();
                  } else {
                    navigation.navigate('CustomerTabs' as never);
                  }
                }}
              />
              <View style={styles.heroActionsRight}>
                <CircleIconButton
                  icon="share-social-outline"
                  label="Share product"
                  onPress={() => void handleShare()}
                />
                <CircleIconButton
                  icon={wishlisted ? 'heart' : 'heart-outline'}
                  label={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
                  onPress={toggleWishlist}
                  active={wishlisted}
                  activeColor="#E11D48"
                />
              </View>
            </View>

            {/*
             * The hero used to be a 264px square of the raw photograph on the
             * cream gradient, which left a visible rectangle — the picture had
             * its own background (a studio sweep, a shop counter) and the hero
             * had another. Staging it means the photograph's own colours glow
             * behind the product and dissolve into the hero at the bottom, so
             * the product sits in light rather than in a box.
             */}
            <Pressable
              onPress={() => product.image_url && setPhotoOpen(true)}
              disabled={!product.image_url}
              accessibilityRole={product.image_url ? 'imagebutton' : 'image'}
              accessibilityLabel={product.name}
              accessibilityHint={product.image_url ? t.pdTapToZoom : undefined}
              style={styles.heroStageWrap}
            >
              <ProductStage
                source={product.image_url ? { uri: product.image_url } : null}
                surfaceColor={D.heroBottom}
                fallbackColor={D.heroTop}
                blurRadius={44}
                /* 16, not 0: the pouch in a real packshot is portrait and touches
                 * the frame edge at inset 0, which crops the very thing the hero
                 * is for. */
                inset={16}
                style={styles.heroStage}
                accessibilityLabel={product.name}
              >
                <Ionicons name="cube-outline" size={112} color={BRAND_COLORS.charcoalBlack} />
              </ProductStage>
              {product.image_url ? (
                <View style={styles.zoomHint} pointerEvents="none">
                  <Ionicons name="expand-outline" size={12} color={D.textPrimary} />
                  <Text style={[styles.zoomHintText, { color: D.textPrimary }]}>
                    {t.pdTapToZoom}
                  </Text>
                </View>
              ) : null}
            </Pressable>

            {/* floating info chips — HONEST: category (real) + OFF (real math) */}
            {categoryName ? (
              <View style={styles.heroChipLeft} pointerEvents="none">
                <View style={[styles.chip, { backgroundColor: D.greenChipBg }]}>
                  <Ionicons name="leaf" size={13} color={D.greenChipText} />
                  <Text style={[styles.chipText, { color: D.greenChipText }]}>{categoryName}</Text>
                </View>
              </View>
            ) : null}
            {savingsPct > 0 ? (
              <View style={styles.heroChipRight} pointerEvents="none">
                <View style={[styles.chip, { backgroundColor: BRAND_COLORS.goldenYellow }]}>
                  <Text style={[styles.chipText, { color: D.onPrimary }]}>{savingsPct}% OFF</Text>
                </View>
              </View>
            ) : null}

            {/* low/out stock state — honest, subtle */}
            {outOfStock || lowStock ? (
              <View style={styles.heroStockChip} pointerEvents="none">
                <Text
                  style={[
                    styles.chipText,
                    {
                      color: outOfStock ? D.dangerText : D.amberChipText,
                    },
                  ]}
                >
                  {outOfStock ? 'Out of Stock' : `Only ${product.available_to_sell} left`}
                </Text>
                {/* Remembered, not live: say how old the reading is. */}
                {stockAgeMinutes !== null ? (
                  <Text style={styles.stockAgeText}>
                    {translateTemplate(t.pdStockRemembered, language, { n: stockAgeMinutes })}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </LinearGradient>
        </View>

        {/* ── BODY — cream rounded top ── */}
        <View style={styles.body}>
          {categoryName ? (
            <View style={styles.categoryPill}>
              <View style={styles.categoryIcon}>
                <Ionicons name="nutrition-outline" size={13} color={D.onPrimary} />
              </View>
              <Text style={[styles.categoryText, { color: D.textPrimary }]}>{categoryName}</Text>
            </View>
          ) : null}

          <Text style={[styles.title, { color: D.textPrimary }]}>{product.name}</Text>
          <Text style={[styles.subtitle, { color: D.textMuted }]}>
            {product.brand ? `${product.brand} · ` : ''}
            {product.unit_label}
          </Text>

          {/* honest assurance row — no fabricated ratings/reviews */}
          <View style={styles.assuranceRow}>
            <StatusChip
              label={outOfStock ? 'Out of Stock' : 'In Stock'}
              tone={outOfStock ? 'danger' : 'success'}
              icon={outOfStock ? 'close-circle' : 'checkmark-circle'}
            />
            <StatusChip label="Quality Assured" tone="success" icon="shield-checkmark" />
            {/*
              No shop name here any more. It sat under the title as the third faint
              chip, which made "who is selling this" the first thing read about a
              product the customer came to buy — the ZSCFE brief is explicit that the
              marketplace stays invisible. The honest place for it is the
              "Available from local shops" list below, which names every shop, its
              price and whether it has stock; the order and invoice name the one it
              came from.
            */}
          </View>

          {socialProof?.enabled === true ? (
            <View style={styles.socialProofRow}>
              <Ionicons name="people-outline" size={14} color={D.textMuted} />
              <Text style={[styles.socialProofText, { color: D.textMuted }]}>
                {translateTemplate('{count} neighbours bought this in the last 24h', language, {
                  count: socialProof.buyers_24h,
                })}
              </Text>
            </View>
          ) : null}

          {/* price row */}
          <View style={styles.priceRow}>
            <Text style={[styles.price, { color: D.textPrimary }]}>
              {formatPaise(product.selling_price_paise)}
            </Text>
            {hasSavings ? (
              <Text style={[styles.mrp, { color: D.faint }]}>{formatPaise(product.mrp_paise)}</Text>
            ) : null}
            <OffBadge pct={savingsPct} />
          </View>

          {/* ── Choose Pack Size (real catalog unit — no invented sizes) ── */}
          <View style={styles.sectionRow}>
            <Ionicons name="scale-outline" size={16} color={D.textPrimary} />
            <Text style={[styles.sectionTitle, { color: D.textPrimary }]}>{t.pdChoosePack}</Text>
          </View>
          <View style={styles.packRow}>
            <PressableScale
              accessibilityRole="radio"
              accessibilityState={{ checked: true }}
              accessibilityLabel={translateTemplate('Pack size {x0}', language, {
                x0: product.unit_label,
              })}
              style={styles.packCardWrap}
            >
              <View
                style={[
                  styles.packCard,
                  { backgroundColor: D.cream, borderColor: D.selectedBorder },
                ]}
              >
                <View style={[styles.packCheck, { backgroundColor: D.selectedBorder }]}>
                  <Ionicons name="checkmark" size={12} color={D.onPrimary} />
                </View>
                <ProductImage uri={product.image_url} size={44} fallbackIcon="cube-outline" />
                <Text style={[styles.packUnit, { color: D.textPrimary }]}>
                  {product.unit_label}
                </Text>
                <Text style={[styles.packPrice, { color: D.textPrimary }]}>
                  {formatPaise(product.selling_price_paise)}
                </Text>
              </View>
            </PressableScale>
          </View>

          {/* ── Available from Local Shops ── */}
          <View style={styles.shopsHeader}>
            <Text style={[styles.sectionTitle, { color: D.textPrimary }]}>
              {t.pdFromLocalShops}
            </Text>
            {offers.length > 0 ? (
              <Pressable
                onPress={() =>
                  navigation.navigate('StoreDetail', {
                    storeId: selectedStoreId,
                    storeName: product.store_name,
                  })
                }
                accessibilityRole="button"
                accessibilityLabel={t.pdBrowseShop}
                style={styles.seeAllBtn}
              >
                <Text style={[styles.seeAllText, { color: D.selectText }]}>See all</Text>
                <Ionicons name="arrow-forward" size={13} color={D.selectText} />
              </Pressable>
            ) : null}
          </View>
          {offers.map((offer) => {
            const oos = !offer.is_available || offer.available_to_sell <= 0;
            return (
              <ShopRow
                key={offer.store_id}
                name={offer.store_name}
                city={offer.city}
                pricePaise={offer.selling_price_paise}
                inStock={!oos}
                selected={offer.store_id === selectedStoreId}
                onSelect={() => selectShop(offer)}
                onOpenStore={() =>
                  navigation.navigate('StoreDetail', {
                    storeId: offer.store_id,
                    storeName: offer.store_name,
                  })
                }
              />
            );
          })}
          {offers.length === 0 && !loading ? (
            <ShopRow
              name={product.store_name}
              city={null}
              pricePaise={product.selling_price_paise}
              inStock={!outOfStock}
              selected
              onSelect={() => undefined}
              stockLabel="Selected store"
            />
          ) : null}

          {/* ── Assurance strip ── */}
          {/* honesty: only platform-backed claims — local-shop sourcing (live
              offers), founder ETA promise, existing returns flow */}
          <TrustStrip
            items={[
              { icon: 'storefront-outline', label: t.pdLocalSourced, color: '#16A34A' },
              { icon: 'bicycle-outline', label: '25-30 MIN', color: '#EA580C' },
              { icon: 'return-up-back-outline', label: t.pdEasyReturns, color: D.selectText },
            ]}
          />

          {/* ── Product Information accordion ── */}
          <Pressable
            onPress={() => setInfoOpen((o) => !o)}
            accessibilityRole="button"
            accessibilityLabel={t.pdProductInfoLabel}
            accessibilityState={{ expanded: infoOpen }}
            style={styles.infoAccordion}
          >
            <View style={styles.infoAccordionIcon}>
              <Ionicons name="document-text-outline" size={16} color={D.onPrimary} />
            </View>
            <Text style={[styles.infoTitle, { color: D.textPrimary }]}>{t.pdProductInfo}</Text>
            <Ionicons
              name={infoOpen ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={D.textMuted}
            />
          </Pressable>
          {infoOpen ? (
            <View style={styles.infoBody}>
              {product.description ? (
                <Text style={[styles.infoDescription, { color: D.textMuted }]}>
                  {product.description}
                </Text>
              ) : null}
              {/*
                A3 — the three substitution radios are GONE.
              
                They were a dead control: three options that nothing read. No
                column in `order_items` or `orders` carries a substitution
                preference, `create_checkout_order` takes no such parameter, and
                the merchant app has no "item unavailable, substitute?" action to
                consult it. A radio group that persists nothing is not a feature
                with a missing backend — it is a promise the customer can make
                and the shop can never see.
              
                So the panel now states the rule that IS enforced, which is the
                one the checkout RPC raises:
              
                  'Insufficient stock for <item> (available: N, requested: M)'
              
                The order does not silently shrink or swap. If stock is short at
                checkout time the order fails with that message and nothing is
                charged. That is honest and already true; the radios were neither.
              */}
              <Text style={[styles.infoSubtitleNote, { color: D.textMuted }]}>
                {t.pdUnavailableNote}
              </Text>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* ── Bottom CTA bar ── */}
      <View style={[styles.bottomBar, { backgroundColor: D.surface1 }]}>
        <View style={styles.bottomLeft}>
          <Text style={[styles.selectedLabel, { color: D.textMuted }]}>
            Selected: {product.unit_label}
          </Text>
          <Text style={[styles.selectedPrice, { color: D.textPrimary }]}>
            {formatPaise(basketUnitPaise * Math.max(1, inCartQty))}
          </Text>
        </View>
        {inCartQty > 0 ? (
          <QuantityStepper
            qty={inCartQty}
            onIncrement={() => updateItemQuantity(product.product_id, 1)}
            onDecrement={() => updateItemQuantity(product.product_id, -1)}
          />
        ) : (
          <PressableScale
            onPress={handleAddToBasket}
            disabled={outOfStock}
            accessibilityRole="button"
            accessibilityLabel={translateTemplate('Add to Basket {x0}', language, {
              x0: product.name,
            })}
            style={styles.ctaWrap}
          >
            <View
              style={[
                styles.cta,
                { backgroundColor: BRAND_COLORS.goldenYellow },
                outOfStock && { opacity: 0.4 },
              ]}
            >
              <Ionicons name="cart-outline" size={19} color={D.onPrimary} />
              <Text style={[styles.ctaText, { color: D.onPrimary }]}>
                {outOfStock ? 'Out of Stock' : 'Add to Basket'}
              </Text>
            </View>
          </PressableScale>
        )}
      </View>

      {/* Full-screen photo — one tap from the hero, tap anywhere to dismiss. */}
      <Modal
        visible={photoOpen && Boolean(product.image_url)}
        transparent
        animationType="fade"
        onRequestClose={() => setPhotoOpen(false)}
        statusBarTranslucent
      >
        <Pressable
          style={styles.photoBackdrop}
          onPress={() => setPhotoOpen(false)}
          accessibilityRole="button"
          accessibilityLabel={t.pdClosePhoto}
        >
          {product.image_url ? (
            <Image
              source={{ uri: product.image_url }}
              style={styles.photoFull}
              contentFit="contain"
              transition={160}
              accessibilityLabel={product.name}
            />
          ) : null}
          <View style={styles.photoCaption} pointerEvents="none">
            <Text style={styles.photoCaptionTitle}>{product.name}</Text>
            <Text style={styles.photoCaptionSub}>
              {product.brand ? `${product.brand} · ` : ''}
              {product.unit_label}
            </Text>
          </View>
          <View style={styles.photoClose} pointerEvents="none">
            <Ionicons name="close" size={22} color={BRAND_COLORS.pureWhite} />
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
};

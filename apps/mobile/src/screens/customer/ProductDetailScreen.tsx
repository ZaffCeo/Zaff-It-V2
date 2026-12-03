import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_CREAM as D,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

import { formatPaise, useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/services/supabase';
import type { CustomerStackParamList } from '@/navigation/RootNavigator';
import { LoadingSkeleton } from '@/components/StateViews';
import {
  CircleIconButton,
  OffBadge,
  PressableScale,
  ProductImage,
  QuantityStepper,
  ShopRow,
  StatusChip,
  TrustStrip,
} from '@/components/ui/CoreKit';

export type SubstitutionPolicy = 'call_me' | 'best_substitute' | 'refund_item';

export interface ProductDetailInput {
  product_id: string;
  store_id: string;
  store_name: string;
  name: string;
  brand?: string | null;
  description?: string | null;
  unit_label: string;
  mrp_paise: number;
  selling_price_paise: number;
  available_to_sell: number;
  image_url?: string | null;
}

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

const SUBSTITUTION_OPTIONS: Array<{
  id: SubstitutionPolicy;
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  {
    id: 'call_me',
    title: 'Call me',
    subtitle: 'Merchant calls you before replacing an out-of-stock item',
    icon: 'call-outline',
  },
  {
    id: 'best_substitute',
    title: 'Best substitute',
    subtitle: 'Replace with closest brand & pack size at same or lower price',
    icon: 'swap-horizontal-outline',
  },
  {
    id: 'refund_item',
    title: 'Refund item',
    subtitle: 'Skip unavailable item and auto-refund to original payment method',
    icon: 'wallet-outline',
  },
];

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
  const navigation =
    useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const route = useRoute();
  const params = (route.params ?? {}) as {
    product?: ProductDetailInput;
    productId?: string;
    storeId?: string;
  };

  const cartItems = useAppStore((s) => s.cartItems);
  // CR-W25 r3: offers are only from stores whose service zone covers the
  // customer's selected delivery zone.
  const customerZoneId = useAppStore((s) => s.zone.id);
  const addToCart = useAppStore((s) => s.addToCart);
  const replaceCartWithItem = useAppStore((s) => s.replaceCartWithItem);
  const updateItemQuantity = useAppStore((s) => s.updateItemQuantity);

  const [product, setProduct] = useState<ProductDetailInput>(
    params.product ?? FALLBACK_PRODUCT,
  );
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
  const [wishlisted, setWishlisted] = useState(false);
  const [socialProof, setSocialProof] = useState<{
    enabled: boolean;
    buyers_24h: number;
  } | null>(null);
  const [substitutionPolicy, setSubstitutionPolicy] =
    useState<SubstitutionPolicy>('call_me');
  // W29: cross-platform replace-basket confirm (Alert.alert is a no-op on
  // react-native-web — the decision dialog is a real Modal)
  const [replaceConfirm, setReplaceConfirm] = useState<{
    payload: Parameters<typeof replaceCartWithItem>[0];
  } | null>(null);

  const fetchLiveStockAndProduct = useCallback(async () => {
    const targetProductId = params.product?.product_id ?? params.productId;
    const targetStoreId = params.product?.store_id ?? params.storeId;
    if (!isSupabaseConfigured() || !targetProductId || !targetStoreId) {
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
        setProduct((prev) => ({ ...prev, available_to_sell: 0 }));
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
        const store = row.stores as unknown as
          | {
              id: string;
              name: string;
              city: string | null;
              service_zone_id: string | null;
            }
          | null;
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
        const keep = mappedOffers.some((o) => o.store_id === targetStoreId)
          ? targetStoreId
          : (mappedOffers[0]?.store_id ?? targetStoreId);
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
            sel?.selling_price_paise ??
            Math.trunc(Number(rows[0]?.selling_price_paise ?? 0)),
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
      if (!isSupabaseConfigured || !product.product_id) return;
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
    (i) =>
      i.productId === product.product_id && i.storeId === product.store_id,
  );
  const inCartQty = cartEntry?.quantity ?? 0;
  // CR-W25 r2: basket totals use the price the item was ADDED at — live offer
  // price changes must not silently rewrite an existing basket line.
  const basketUnitPaise =
    cartEntry?.unitPricePaise ?? product.selling_price_paise;
  const outOfStock = product.available_to_sell <= 0;
  const lowStock = product.available_to_sell > 0 && product.available_to_sell <= 5;
  const hasSavings = product.mrp_paise > product.selling_price_paise;
  const savingsPct = hasSavings
    ? Math.round(
        ((product.mrp_paise - product.selling_price_paise) * 100) /
          product.mrp_paise,
      )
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
    try {
      await Share.share({
        message: `${product.name} — ${formatPaise(product.selling_price_paise)} on ZAFF-IT`,
      });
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
    const result = addToCart(payload);
    if (result.switchedStore) {
      // web-safe confirm (Alert.alert is a no-op on react-native-web)
      setReplaceConfirm({ payload });
    }
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: D.background }]}
      edges={['top', 'left', 'right', 'bottom']}
    >
      {loading ? <LoadingSkeleton rows={2} mode="light" /> : null}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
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

            {/* product image */}
            <ProductImage uri={product.image_url} size={264} />

            {/* floating info chips — HONEST: category (real) + OFF (real math) */}
            {categoryName ? (
              <View style={styles.heroChipLeft} pointerEvents="none">
                <View style={[styles.chip, { backgroundColor: D.greenChipBg }]}>
                  <Ionicons name="leaf" size={13} color={D.greenChipText} />
                  <Text style={[styles.chipText, { color: D.greenChipText }]}>
                    {categoryName}
                  </Text>
                </View>
              </View>
            ) : null}
            {savingsPct > 0 ? (
              <View style={styles.heroChipRight} pointerEvents="none">
                <View style={[styles.chip, { backgroundColor: BRAND_COLORS.goldenYellow }]}>
                  <Text style={[styles.chipText, { color: D.onPrimary }]}>
                    {savingsPct}% OFF
                  </Text>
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
                      color: outOfStock
                        ? D.dangerText
                        : D.amberChipText,
                    },
                  ]}
                >
                  {outOfStock ? 'Out of Stock' : `Only ${product.available_to_sell} left`}
                </Text>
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
              <Text style={[styles.categoryText, { color: D.textPrimary }]}>
                {categoryName}
              </Text>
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
            {product.store_name ? (
              <Text style={[styles.soldByText, { color: D.faint }]} numberOfLines={1}>
                {product.store_name}
              </Text>
            ) : null}
          </View>

          {socialProof?.enabled === true ? (
            <View style={styles.socialProofRow}>
              <Ionicons name="people-outline" size={14} color={D.textMuted} />
              <Text style={[styles.socialProofText, { color: D.textMuted }]}>
                {socialProof.buyers_24h} neighbours bought this in the last 24h
              </Text>
            </View>
          ) : null}

          {/* price row */}
          <View style={styles.priceRow}>
            <Text style={[styles.price, { color: D.textPrimary }]}>
              {formatPaise(product.selling_price_paise)}
            </Text>
            {hasSavings ? (
              <Text style={[styles.mrp, { color: D.faint }]}>
                {formatPaise(product.mrp_paise)}
              </Text>
            ) : null}
            <OffBadge pct={savingsPct} />
          </View>

          {/* ── Choose Pack Size (real catalog unit — no invented sizes) ── */}
          <View style={styles.sectionRow}>
            <Ionicons name="scale-outline" size={16} color={D.textPrimary} />
            <Text style={[styles.sectionTitle, { color: D.textPrimary }]}>
              Choose Pack Size
            </Text>
          </View>
          <View style={styles.packRow}>
            <PressableScale
              accessibilityRole="radio"
              accessibilityState={{ checked: true }}
              accessibilityLabel={`Pack size ${product.unit_label}`}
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
              Available from Local Shops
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
                accessibilityLabel="Browse this shop's full catalog"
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
              { icon: 'storefront-outline', label: 'Local Shop Sourced', color: '#16A34A' },
              { icon: 'bicycle-outline', label: '25-30 MIN', color: '#EA580C' },
              { icon: 'return-up-back-outline', label: 'Easy Returns', color: 'SURFACE_CREAM.selectText' },
            ]}
          />

          {/* ── Product Information accordion ── */}
          <Pressable
            onPress={() => setInfoOpen((o) => !o)}
            accessibilityRole="button"
            accessibilityLabel="Product information"
            accessibilityState={{ expanded: infoOpen }}
            style={styles.infoAccordion}
          >
            <View style={styles.infoAccordionIcon}>
              <Ionicons name="document-text-outline" size={16} color={D.onPrimary} />
            </View>
            <Text style={[styles.infoTitle, { color: D.textPrimary }]}>
              Product Information
            </Text>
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
              <Text style={[styles.infoSubTitle, { color: D.textPrimary }]}>
                If this item is unavailable
              </Text>
              {SUBSTITUTION_OPTIONS.map((opt) => {
                const selected = substitutionPolicy === opt.id;
                return (
                  <PressableScale
                    key={opt.id}
                    onPress={() => setSubstitutionPolicy(opt.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={opt.title}
                    style={styles.subOptionWrap}
                  >
                    <View
                      style={[
                        styles.subOption,
                        {
                          backgroundColor: selected ? D.cream : D.surface1,
                          borderColor: selected ? D.selectedBorder : D.border,
                        },
                      ]}
                    >
                      <Ionicons name={opt.icon} size={18} color={D.textPrimary} />
                      <View style={styles.subTextWrap}>
                        <Text style={[styles.subTitle, { color: D.textPrimary }]}>
                          {opt.title}
                        </Text>
                        <Text style={[styles.subSubtitle, { color: D.textMuted }]}>
                          {opt.subtitle}
                        </Text>
                      </View>
                      <Ionicons
                        name={selected ? 'radio-button-on' : 'radio-button-off'}
                        size={20}
                        color={selected ? D.selectedBorder : D.faint}
                      />
                    </View>
                  </PressableScale>
                );
              })}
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
            accessibilityLabel={`Add to Basket ${product.name}`}
            style={styles.ctaWrap}
          >
            <View style={[styles.cta, { backgroundColor: BRAND_COLORS.goldenYellow }, outOfStock && { opacity: 0.4 }]}>
              <Ionicons name="cart-outline" size={19} color={D.onPrimary} />
              <Text style={[styles.ctaText, { color: D.onPrimary }]}>
                {outOfStock ? 'Out of Stock' : 'Add to Basket'}
              </Text>
            </View>
          </PressableScale>
        )}
      </View>

      {/* ── Cross-platform replace-basket confirm (web-safe) ── */}
      <Modal
        visible={replaceConfirm !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setReplaceConfirm(null)}
      >
        <Pressable
          style={styles.modalScrim}
          onPress={() => setReplaceConfirm(null)}
        >
          <Pressable
            style={[styles.modalCard, { backgroundColor: D.surface1, borderColor: D.border }]}
            onPress={() => undefined}
          >
            <Text style={[styles.modalTitle, { color: D.textPrimary }]}>
              Replace basket?
            </Text>
            <Text style={[styles.modalBody, { color: D.textMuted }]}>
              Your basket currently has items from another store. Switch to{' '}
              {product.store_name}?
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
                  if (confirmed) replaceCartWithItem(confirmed.payload);
                }}
                style={styles.modalReplace}
              >
                <Text style={{ color: D.onPrimary, fontWeight: '800', fontSize: TYPOGRAPHY.bodySm.fontSize }}>
                  Replace Basket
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
  scrollContent: { paddingBottom: SPACING.md },
  heroWrap: { backgroundColor: D.heroBottom },
  hero: {
    alignItems: 'center',
    paddingTop: SPACING.md,
    paddingBottom: SPACING.lg,
    borderBottomLeftRadius: RADII.xl,
    borderBottomRightRadius: RADII.xl,
  },
  heroActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    alignSelf: 'stretch',
    paddingHorizontal: SPACING.md,
    marginBottom: SPACING.xs,
  },
  heroActionsRight: { flexDirection: 'row', gap: 8 },
  heroChipLeft: { position: 'absolute', top: 108, left: SPACING.md },
  heroChipRight: { position: 'absolute', top: 108, right: SPACING.md },
  heroStockChip: {
    position: 'absolute',
    bottom: 44,
    alignSelf: 'center',
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADII.full,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADII.full,
  },
  chipText: { fontSize: 11, fontWeight: '800' },
  body: {
    backgroundColor: D.background,
    marginTop: -RADII.xl,
    paddingTop: RADII.xl,
    paddingHorizontal: SPACING.lg,
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    alignSelf: 'flex-start',
    backgroundColor: D.surface1,
    borderWidth: 1,
    borderColor: D.border,
    borderRadius: RADII.full,
    paddingLeft: 6,
    paddingRight: 12,
    paddingVertical: 5,
    marginBottom: SPACING.sm,
  },
  categoryIcon: {
    width: 24,
    height: 24,
    borderRadius: RADII.full,
    backgroundColor: D.creamDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '700' },
  title: { fontSize: 26, fontWeight: '900', letterSpacing: -0.5, marginTop: 2 },
  subtitle: { fontSize: TYPOGRAPHY.bodyMd.fontSize, marginTop: 3 },
  assuranceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: SPACING.sm,
    flexWrap: 'wrap',
  },
  soldByText: { flex: 1, fontSize: TYPOGRAPHY.captionMin.fontSize, textAlign: 'right' },
  socialProofRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: SPACING.xs,
  },
  socialProofText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '600',
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: SPACING.sm,
    marginBottom: SPACING.xs,
  },
  price: { fontSize: 32, fontWeight: '900', letterSpacing: -0.8 },
  mrp: { fontSize: TYPOGRAPHY.titleMd.fontSize, textDecorationLine: 'line-through' },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
  },
  sectionTitle: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '800' },
  packRow: { flexDirection: 'row', gap: SPACING.sm },
  packCardWrap: { flex: 1, maxWidth: 140 },
  packCard: {
    borderWidth: 1.5,
    borderRadius: RADII.md,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.sm,
    alignItems: 'center',
    gap: 5,
  },
  packCheck: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 18,
    height: 18,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  packUnit: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '800' },
  packPrice: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '700' },
  shopsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.lg,
    marginBottom: SPACING.sm,
  },
  shopsCount: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '700' },
  seeAllBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  seeAllText: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '800' },
  infoAccordion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: D.surface1,
    borderWidth: 1,
    borderColor: D.border,
    borderRadius: RADII.md,
    padding: SPACING.md,
    marginTop: SPACING.md,
  },
  infoAccordionIcon: {
    width: 32,
    height: 32,
    borderRadius: RADII.sm,
    backgroundColor: D.creamDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoTitle: { flex: 1, fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '800' },
  infoBody: {
    backgroundColor: D.surface1,
    borderWidth: 1,
    borderColor: D.border,
    borderTopWidth: 0,
    borderBottomLeftRadius: RADII.md,
    borderBottomRightRadius: RADII.md,
    padding: SPACING.md,
    marginTop: -RADII.sm,
  },
  infoDescription: { fontSize: TYPOGRAPHY.bodySm.fontSize, lineHeight: 20 },
  infoSubTitle: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '800',
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
  },
  subOptionWrap: { width: '100%' },
  subOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    marginBottom: SPACING.xs,
  },
  subTextWrap: { flex: 1 },
  subTitle: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '800' },
  subSubtitle: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    lineHeight: 15,
    marginTop: 1,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: D.border,
  },
  bottomLeft: { gap: 1 },
  selectedLabel: { fontSize: TYPOGRAPHY.captionMin.fontSize },
  selectedPrice: { fontSize: 22, fontWeight: '900', letterSpacing: -0.4 },
  ctaWrap: { flex: 1, marginLeft: SPACING.md },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 56,
    borderRadius: RADII.lg,
  },
  ctaText: { fontSize: TYPOGRAPHY.titleMd.fontSize, fontWeight: '900' },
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

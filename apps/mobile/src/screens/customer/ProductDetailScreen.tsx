import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { formatPaise, useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/services/supabase';
import { LoadingSkeleton } from '@/components/StateViews';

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

// ── W25 design palette (founder's Product Details mock, 2026-11-30) ─────────
const D = {
  heroTop: '#F3EADA',
  heroBottom: '#FBF7EE',
  body: '#FBF8F1',
  card: '#FFFFFF',
  ink: '#1F2937',
  grey: '#6B7280',
  softGrey: '#9CA3AF',
  divider: '#EFE9DC',
  greenChipBg: '#E9F7EC',
  greenChipText: '#2E7D32',
  amberChipBg: '#FFF4D9',
  amberChipText: '#C2410C',
  offChipBg: '#DCFCE7',
  offChipText: '#15803D',
  selectedCardBg: '#FFF8E7',
  selectedBorder: '#EFC94C',
  selectBorder: '#F2C94C',
  selectText: '#B98900',
  ctaYellow: '#FFC703',
  ctaInk: '#121416',
  iconCream: '#FDF3D7',
  stockGreyBg: '#F1F2F4',
  stockGreyText: '#6B7280',
} as const;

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
  const navigation = useNavigation();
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
  const [substitutionPolicy, setSubstitutionPolicy] =
    useState<SubstitutionPolicy>('call_me');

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
      Alert.alert(
        'Replace basket?',
        `Your basket currently has items from another store. Switch to ${product.store_name}?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Replace Basket',
            onPress: () => replaceCartWithItem(payload),
          },
        ],
      );
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: D.body }]} edges={['top', 'left', 'right', 'bottom']}>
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
              <Pressable
                onPress={() => {
                  // founder rule: back button on EVERY screen — history ho ya
                  // na ho (deep-link/fresh mount par home tabs par wapas)
                  if (navigation.canGoBack()) {
                    navigation.goBack();
                  } else {
                    navigation.navigate('CustomerTabs' as never);
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel="Go back"
                style={styles.circleBtn}
              >
                <Ionicons name="arrow-back" size={20} color={D.ink} />
              </Pressable>
              <View style={styles.heroActionsRight}>
                <Pressable
                  onPress={() => void handleShare()}
                  accessibilityRole="button"
                  accessibilityLabel="Share product"
                  style={styles.circleBtn}
                >
                  <Ionicons name="share-social-outline" size={19} color={D.ink} />
                </Pressable>
                <Pressable
                  onPress={() => setWishlisted((w) => !w)}
                  accessibilityRole="button"
                  accessibilityLabel="Wishlist product"
                  style={styles.circleBtn}
                >
                  <Ionicons
                    name={wishlisted ? 'heart' : 'heart-outline'}
                    size={20}
                    color={wishlisted ? '#E11D48' : D.ink}
                  />
                </Pressable>
              </View>
            </View>

            {/* product image */}
            {product.image_url ? (
              <Image
                source={{ uri: product.image_url }}
                style={styles.heroImage}
                resizeMode="contain"
              />
            ) : (
              <View style={styles.heroPlaceholder}>
                <Ionicons name="basket-outline" size={72} color={D.ctaInk} />
              </View>
            )}

            {/* floating info chips */}
            <View style={styles.heroChipLeft}>
              <View style={[styles.chip, { backgroundColor: D.greenChipBg }]}>
                <Ionicons name="leaf" size={13} color={D.greenChipText} />
                <Text style={[styles.chipText, { color: D.greenChipText }]}>
                  Fresh &amp; Pure
                </Text>
              </View>
            </View>
            <View style={styles.heroChipRight}>
              <View style={[styles.chip, { backgroundColor: D.amberChipBg }]}>
                <Text style={[styles.chipText, { color: D.amberChipText }]}>
                  Popular
                </Text>
                <Ionicons name="flame" size={13} color="#EA580C" />
              </View>
            </View>

            {/* low/out stock state — honest, subtle */}
            {outOfStock || lowStock ? (
              <View style={styles.heroStockChip}>
                <Text
                  style={[
                    styles.chipText,
                    {
                      color: outOfStock
                        ? '#B91C1C'
                        : D.amberChipText,
                    },
                  ]}
                >
                  {outOfStock ? 'Out of Stock' : `Only ${product.available_to_sell} left`}
                </Text>
              </View>
            ) : null}

            {/* carousel dots (design) */}
            <View style={styles.heroDots}>
              <View style={[styles.dot, styles.dotActive]} />
              <View style={styles.dot} />
              <View style={styles.dot} />
            </View>
          </LinearGradient>
        </View>

        {/* ── BODY — cream rounded top ── */}
        <View style={styles.body}>
          {categoryName ? (
            <View style={styles.categoryPill}>
              <View style={styles.categoryIcon}>
                <Ionicons name="nutrition-outline" size={13} color={D.ctaInk} />
              </View>
              <Text style={[styles.categoryText, { color: D.ink }]}>
                {categoryName}
              </Text>
            </View>
          ) : null}

          <Text style={[styles.title, { color: D.ink }]}>{product.name}</Text>
          <Text style={[styles.subtitle, { color: D.grey }]}>
            {product.brand ? `${product.brand} · ` : ''}
            {product.unit_label}
          </Text>

          {/* honest assurance row — no fabricated ratings/reviews */}
          <View style={styles.assuranceRow}>
            <View style={styles.qualityChip}>
              <Ionicons
                name={outOfStock ? 'close-circle' : 'checkmark-circle'}
                size={14}
                color={outOfStock ? '#B91C1C' : '#16A34A'}
              />
              <Text
                style={[
                  styles.qualityText,
                  { color: outOfStock ? '#B91C1C' : '#166534' },
                ]}
              >
                {outOfStock ? 'Out of Stock' : 'In Stock'}
              </Text>
            </View>
            {product.store_name ? (
              <Text style={[styles.soldByText, { color: D.softGrey }]} numberOfLines={1}>
                {product.store_name}
              </Text>
            ) : null}
          </View>

          {/* price row */}
          <View style={styles.priceRow}>
            <Text style={[styles.price, { color: D.ink }]}>
              {formatPaise(product.selling_price_paise)}
            </Text>
            {hasSavings ? (
              <Text style={[styles.mrp, { color: D.softGrey }]}>
                {formatPaise(product.mrp_paise)}
              </Text>
            ) : null}
            {savingsPct > 0 ? (
              <View style={[styles.offChip, { backgroundColor: D.offChipBg }]}>
                <Text style={[styles.offText, { color: D.offChipText }]}>
                  {savingsPct}% OFF
                </Text>
              </View>
            ) : null}
          </View>

          {/* ── Choose Pack Size ── */}
          <View style={styles.sectionRow}>
            <Ionicons name="cube-outline" size={16} color={D.ink} />
            <Text style={[styles.sectionTitle, { color: D.ink }]}>
              Choose Pack Size
            </Text>
          </View>
          <View style={styles.packRow}>
            <View
              style={[
                styles.packCard,
                { backgroundColor: D.selectedCardBg, borderColor: D.selectedBorder },
              ]}
            >
              <View
                style={[styles.packCheck, { backgroundColor: D.selectedBorder }]}
              >
                <Ionicons name="checkmark" size={12} color={D.ctaInk} />
              </View>
              {product.image_url ? (
                <Image
                  source={{ uri: product.image_url }}
                  style={styles.packThumb}
                  resizeMode="contain"
                />
              ) : (
                <Ionicons name="cube-outline" size={26} color={D.selectText} />
              )}
              <Text style={[styles.packUnit, { color: D.ink }]}>
                {product.unit_label}
              </Text>
              <Text style={[styles.packPrice, { color: D.ink }]}>
                {formatPaise(product.selling_price_paise)}
              </Text>
            </View>
          </View>

          {/* ── Available from Local Shops ── */}
          <View style={styles.shopsHeader}>
            <Text style={[styles.sectionTitle, { color: D.ink }]}>
              Available from Local Shops
            </Text>
            {offers.length > 0 ? (
              <Text style={[styles.shopsCount, { color: D.softGrey }]}>
                {offers.length} shop{offers.length > 1 ? 's' : ''}
              </Text>
            ) : null}
          </View>
          {offers.map((offer) => {
            const oos = !offer.is_available || offer.available_to_sell <= 0;
            const isSelected = offer.store_id === selectedStoreId;
            return (
              <View
                key={offer.store_id}
                style={[
                  styles.shopCard,
                  isSelected && { borderColor: D.selectedBorder, borderWidth: 1.5 },
                ]}
              >
                <View style={[styles.shopIcon, { backgroundColor: D.iconCream }]}>
                  <Ionicons name="storefront-outline" size={18} color={D.ctaInk} />
                </View>
                <View style={styles.shopInfo}>
                  <Text style={[styles.shopName, { color: D.ink }]} numberOfLines={1}>
                    {offer.store_name}
                  </Text>
                  <View style={styles.shopMeta}>
                    <Ionicons name="location-outline" size={11} color={D.softGrey} />
                    <Text style={[styles.shopMetaText, { color: D.grey }]}>
                      {offer.city ?? 'Local'}
                    </Text>
                    <View
                      style={[
                        styles.stockChip,
                        {
                          backgroundColor: oos ? D.stockGreyBg : D.greenChipBg,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.stockChipText,
                          { color: oos ? D.stockGreyText : D.greenChipText },
                        ]}
                      >
                        {oos ? 'Out of Stock' : 'In Stock'}
                      </Text>
                    </View>
                  </View>
                </View>
                <Text style={[styles.shopPrice, { color: D.ink }]}>
                  {formatPaise(offer.selling_price_paise)}
                </Text>
                <Pressable
                  onPress={() => selectShop(offer)}
                  disabled={oos}
                  accessibilityRole="button"
                  accessibilityLabel={`Select ${offer.store_name}`}
                  style={[
                    styles.selectBtn,
                    isSelected && { backgroundColor: D.selectedBorder },
                    oos && { opacity: 0.4 },
                  ]}
                >
                  <Text
                    style={[
                      styles.selectText,
                      { color: isSelected ? D.ctaInk : D.selectText },
                    ]}
                  >
                    {isSelected ? 'Selected' : 'Select'}
                  </Text>
                </Pressable>
              </View>
            );
          })}
          {offers.length === 0 && !loading ? (
            <View style={[styles.shopCard, { borderColor: D.divider }]}>
              <View style={[styles.shopIcon, { backgroundColor: D.iconCream }]}>
                <Ionicons name="storefront-outline" size={18} color={D.ctaInk} />
              </View>
              <View style={styles.shopInfo}>
                <Text style={[styles.shopName, { color: D.ink }]} numberOfLines={1}>
                  {product.store_name}
                </Text>
                <Text style={[styles.shopMetaText, { color: D.grey }]}>
                  Selected store
                </Text>
              </View>
              <Text style={[styles.shopPrice, { color: D.ink }]}>
                {formatPaise(product.selling_price_paise)}
              </Text>
            </View>
          ) : null}

          {/* ── Assurance strip ── */}
          {/* honesty: only platform-backed claims — local-shop sourcing (live
              offers), founder ETA promise, existing returns flow */}
          <View style={styles.trustRow}>
            <View style={[styles.trustCard, { backgroundColor: D.iconCream }]}>
              <Ionicons name="storefront-outline" size={16} color="#16A34A" />
              <Text style={[styles.trustText, { color: D.ink }]}>
                Local Shop Sourced
              </Text>
            </View>
            <View style={[styles.trustCard, { backgroundColor: D.iconCream }]}>
              <Ionicons name="bicycle-outline" size={16} color="#EA580C" />
              <Text style={[styles.trustText, { color: D.ink }]}>25-30 MIN</Text>
            </View>
            <View style={[styles.trustCard, { backgroundColor: D.iconCream }]}>
              <Ionicons name="return-up-back-outline" size={16} color="#B98900" />
              <Text style={[styles.trustText, { color: D.ink }]}>Easy Returns</Text>
            </View>
          </View>

          {/* ── Product Information accordion ── */}
          <Pressable
            onPress={() => setInfoOpen((o) => !o)}
            accessibilityRole="button"
            accessibilityLabel="Product information"
            style={styles.infoAccordion}
          >
            <View style={[styles.infoAccordionIcon, { backgroundColor: D.iconCream }]}>
              <Ionicons name="document-text-outline" size={16} color={D.ctaInk} />
            </View>
            <Text style={[styles.infoTitle, { color: D.ink }]}>
              Product Information
            </Text>
            <Ionicons
              name={infoOpen ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={D.grey}
            />
          </Pressable>
          {infoOpen ? (
            <View style={styles.infoBody}>
              {product.description ? (
                <Text style={[styles.infoDescription, { color: D.grey }]}>
                  {product.description}
                </Text>
              ) : null}
              <Text style={[styles.infoSubTitle, { color: D.ink }]}>
                If this item is unavailable
              </Text>
              {SUBSTITUTION_OPTIONS.map((opt) => {
                const selected = substitutionPolicy === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => setSubstitutionPolicy(opt.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    style={[
                      styles.subOption,
                      {
                        backgroundColor: selected
                          ? D.selectedCardBg
                          : D.card,
                        borderColor: selected ? D.selectedBorder : D.divider,
                      },
                    ]}
                  >
                    <Ionicons name={opt.icon} size={18} color={D.ink} />
                    <View style={styles.subTextWrap}>
                      <Text style={[styles.subTitle, { color: D.ink }]}>
                        {opt.title}
                      </Text>
                      <Text style={[styles.subSubtitle, { color: D.grey }]}>
                        {opt.subtitle}
                      </Text>
                    </View>
                    <Ionicons
                      name={selected ? 'radio-button-on' : 'radio-button-off'}
                      size={20}
                      color={selected ? D.selectedBorder : D.softGrey}
                    />
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* ── Bottom CTA bar ── */}
      <View style={[styles.bottomBar, { backgroundColor: D.card }]}>
        <View style={styles.bottomLeft}>
          <Text style={[styles.selectedLabel, { color: D.grey }]}>
            Selected: {product.unit_label}
          </Text>
          <Text style={[styles.selectedPrice, { color: D.ink }]}>
            {formatPaise(basketUnitPaise * Math.max(1, inCartQty))}
          </Text>
        </View>
        {inCartQty > 0 ? (
          <View style={styles.stepperWrap}>
            <Pressable
              onPress={() => updateItemQuantity(product.product_id, -1)}
              accessibilityRole="button"
              accessibilityLabel="Decrease quantity"
              style={[styles.stepperBtn, { backgroundColor: D.iconCream }]}
            >
              <Ionicons name="remove" size={18} color={D.ctaInk} />
            </Pressable>
            <Text style={[styles.stepperQty, { color: D.ink }]}>{inCartQty}</Text>
            <Pressable
              onPress={() => updateItemQuantity(product.product_id, 1)}
              accessibilityRole="button"
              accessibilityLabel="Increase quantity"
              style={[styles.stepperBtn, { backgroundColor: D.ctaYellow }]}
            >
              <Ionicons name="add" size={18} color={D.ctaInk} />
            </Pressable>
          </View>
        ) : (
          <Pressable
            onPress={handleAddToBasket}
            disabled={outOfStock}
            accessibilityRole="button"
            accessibilityLabel={`Add to Basket ${product.name}`}
            style={[
              styles.cta,
              { backgroundColor: D.ctaYellow },
              outOfStock && { opacity: 0.4 },
            ]}
          >
            <Ionicons name="cart-outline" size={19} color={D.ctaInk} />
            <Text style={[styles.ctaText, { color: D.ctaInk }]}>
              {outOfStock ? 'Out of Stock' : 'Add to Basket'}
            </Text>
          </Pressable>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scrollContent: { paddingBottom: 24 },

  // hero
  heroWrap: { paddingHorizontal: 12, paddingTop: 8 },
  hero: {
    borderRadius: 28,
    height: 380,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  heroImage: { width: 260, height: 260, marginTop: 26 },
  heroPlaceholder: {
    width: 220,
    height: 220,
    marginTop: 26,
    borderRadius: 999,
    backgroundColor: D.iconCream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroActions: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroActionsRight: { flexDirection: 'row', gap: 8 },
  circleBtn: {
    width: 42,
    height: 42,
    borderRadius: 999,
    backgroundColor: D.card,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  heroChipLeft: { position: 'absolute', top: 66, left: 14 },
  heroChipRight: { position: 'absolute', top: 66, right: 14 },
  heroStockChip: {
    position: 'absolute',
    bottom: 34,
    alignSelf: 'center',
    backgroundColor: D.card,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  chipText: { fontSize: 12, fontWeight: '700' },
  heroDots: {
    position: 'absolute',
    bottom: 14,
    flexDirection: 'row',
    gap: 6,
  },
  dot: { width: 7, height: 7, borderRadius: 999, backgroundColor: '#D8D2C4' },
  dotActive: { backgroundColor: D.selectedBorder, width: 18 },

  // body
  body: {
    backgroundColor: D.body,
    marginTop: -22,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 16,
    paddingTop: 18,
  },
  categoryPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: D.card,
    borderRadius: 999,
    paddingLeft: 6,
    paddingRight: 12,
    paddingVertical: 5,
    marginBottom: 12,
  },
  categoryIcon: {
    width: 22,
    height: 22,
    borderRadius: 999,
    backgroundColor: D.iconCream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryText: { fontSize: 12, fontWeight: '700' },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.4 },
  subtitle: { fontSize: 15, fontWeight: '500', marginTop: 4 },
  assuranceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
  },
  qualityChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  qualityText: { fontSize: 13, fontWeight: '700' },
  soldByText: { fontSize: 12, fontWeight: '500', flex: 1 },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: D.divider,
  },
  price: { fontSize: 30, fontWeight: '900', letterSpacing: -0.5 },
  mrp: {
    fontSize: 16,
    fontWeight: '600',
    textDecorationLine: 'line-through',
  },
  offChip: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8 },
  offText: { fontSize: 12, fontWeight: '800' },

  // pack size
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 16 },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  packRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  packCard: {
    width: 128,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center',
    paddingTop: 14,
    paddingBottom: 12,
    paddingHorizontal: 10,
  },
  packCheck: {
    position: 'absolute',
    top: -8,
    right: -8,
    width: 22,
    height: 22,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  packThumb: { width: 54, height: 44 },
  packUnit: { fontSize: 15, fontWeight: '800', marginTop: 6 },
  packPrice: { fontSize: 13, fontWeight: '700', marginTop: 2 },

  // shops
  shopsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 20,
  },
  shopsCount: { fontSize: 12, fontWeight: '600' },
  shopCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: D.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F0EBE0',
    padding: 10,
    marginTop: 10,
    gap: 10,
  },
  shopIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shopInfo: { flex: 1 },
  shopName: { fontSize: 14, fontWeight: '800' },
  shopMeta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  shopMetaText: { fontSize: 11, fontWeight: '500' },
  stockChip: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginLeft: 5,
  },
  stockChipText: { fontSize: 10, fontWeight: '800' },
  shopPrice: { fontSize: 15, fontWeight: '900' },
  selectBtn: {
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: D.selectBorder,
    backgroundColor: D.card,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  selectText: { fontSize: 12, fontWeight: '800' },

  // trust strip
  trustRow: { flexDirection: 'row', gap: 8, marginTop: 18 },
  trustCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 4,
  },
  trustText: { fontSize: 10.5, fontWeight: '700' },

  // info accordion
  infoAccordion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: D.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F0EBE0',
    padding: 12,
    marginTop: 14,
  },
  infoAccordionIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoTitle: { flex: 1, fontSize: 14, fontWeight: '800' },
  infoBody: {
    backgroundColor: D.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F0EBE0',
    borderTopWidth: 0,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    padding: 14,
    marginTop: -6,
  },
  infoDescription: { fontSize: 13, fontWeight: '500', lineHeight: 19 },
  infoSubTitle: { fontSize: 13, fontWeight: '800', marginTop: 14, marginBottom: 8 },
  subOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    padding: 11,
    marginBottom: 8,
  },
  subTextWrap: { flex: 1 },
  subTitle: { fontSize: 13, fontWeight: '800' },
  subSubtitle: { fontSize: 11, fontWeight: '500', marginTop: 2 },

  // bottom bar
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: D.divider,
  },
  bottomLeft: { flex: 1 },
  selectedLabel: { fontSize: 12, fontWeight: '600' },
  selectedPrice: { fontSize: 22, fontWeight: '900', letterSpacing: -0.4 },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 999,
    paddingHorizontal: 26,
    paddingVertical: 14,
  },
  ctaText: { fontSize: 15, fontWeight: '900' },
  stepperWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: D.body,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  stepperBtn: {
    width: 36,
    height: 36,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperQty: { fontSize: 16, fontWeight: '900', minWidth: 20, textAlign: 'center' },
});

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  Share,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { SPACING, SURFACE_CREAM as D } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';

import { formatPaise, useAppStore } from '@/store/useAppStore';
import { shopServesCity } from '@/screens/customer/discovery/shopCity';
import { formatINR } from '@zaff-it/shared/money';
import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import type { CustomerStackParamList } from '@/navigation/types';
import { LoadingSkeleton } from '@/components/StateViews';
import type { ProductDetailInput } from '@zaff-it/shared/types';
import { buildDeepLink } from '@/core/navigation/deepLinks';
import {
  loadStockMemory,
  peekStockMemory,
  writeStockMemory,
} from '@/features/catalog/stockMemoryStore';
import { recallStock, rememberStock, stockKey } from '@/features/catalog/stockMemory';
import {
  buildPackOptions,
  discountPercent,
  packRoot,
  stockState,
  type PackOption,
} from '@/features/catalog/pdp/pdpModel';
import {
  dropAlert,
  isAlerted,
  loadAlerts,
  raiseAlert,
} from '@/features/catalog/pdp/restockAlertStore';
import { PdpHeader } from '@/features/catalog/pdp/PdpHeader';
import { PdpGallery } from '@/features/catalog/pdp/PdpGallery';
import { PdpTitleBlock } from '@/features/catalog/pdp/PdpTitleBlock';
import { describePriceDrop } from '@/features/catalog/pdp/priceDrop';
import { PdpReviews } from '@/features/catalog/pdp/PdpReviews';
import {
  summarizeRatings,
  toReviewLines,
  type ProductReview,
  type RatingSummary,
  type RatingSummaryRow,
  type ReviewLine,
} from '@/features/catalog/pdp/productReviews';
import { PdpPackPills } from '@/features/catalog/pdp/PdpPackPills';
import { PdpTrustChips, type TrustChip } from '@/features/catalog/pdp/PdpTrustChips';
import { parseDiet, type SearchDiet } from '@/features/catalogue/diet';
import { PdpDetailsCard, type DetailRow } from '@/features/catalog/pdp/PdpDetailsCard';
import {
  factsReadOnLabel,
  nutritionGrid,
  packFactRows,
  type NutritionTable,
  type PackFacts,
} from '@/features/catalog/pdp/pdpModel';
import { PdpNutritionCard } from '@/features/catalog/pdp/PdpNutritionCard';
import { PdpTrustStrip } from '@/features/catalog/pdp/PdpTrustStrip';
import { PdpSimilarRail, type RailItem } from '@/features/catalog/pdp/PdpSimilarRail';
import { PdpStickyBar } from '@/features/catalog/pdp/PdpStickyBar';
import { styles, stylesSocial } from './productDetailStyles';

/* Canonical in @zaff-it/shared/types — re-exported so existing imports keep
 * working while `navigation/types.ts` no longer has to import a screen. */
export type { ProductDetailInput } from '@zaff-it/shared/types';

const FALLBACK_PRODUCT: ProductDetailInput = {
  product_id: 'prod_rice_5kg',
  store_id: 'str_makrana_kirana_01',
  store_name: 'Marwar Kirana & General Store',
  name: 'India Gate Basmati Rice (Classic)',
  brand: 'India Gate',
  description: '',
  unit_label: '5 kg',
  mrp_paise: 49900,
  selling_price_paise: 45900,
  available_to_sell: 15,
  image_url: null,
};

const WISHLIST_KEY = 'zaff.wishlist.v1';

/** The category's mark, used only when there is neither a photograph nor
 * bundled art. Never a wireframe cube: a cube says "image missing", this says
 * "a product lives here". */
const CATEGORY_ICONS: ReadonlyArray<[RegExp, React.ComponentProps<typeof Ionicons>['name']]> = [
  [/fruit|veg|produce|sabzi/i, 'leaf-outline'],
  [/dairy|milk|breakfast|bakery|bread/i, 'cafe-outline'],
  [/staples|atta|rice|dal|grain|oil|masala|spice/i, 'nutrition-outline'],
  [/snack|namkeen|biscuit|sweet|chocolate/i, 'ice-cream-outline'],
  [/beverage|drink|tea|coffee|juice/i, 'beer-outline'],
  [/personal|beauty|care|hygiene|soap/i, 'rose-outline'],
  [/clean|household|home|detergent/i, 'sparkles-outline'],
  [/medicine|health|pharma/i, 'medkit-outline'],
];

const iconForCategory = (name: string | null): React.ComponentProps<typeof Ionicons>['name'] => {
  if (!name) return 'basket-outline';
  const hit = CATEGORY_ICONS.find(([pattern]) => pattern.test(name));
  return hit ? hit[1] : 'basket-outline';
};

type ShopOffer = {
  store_id: string;
  store_name: string;
  city: string | null;
  mrp_paise: number;
  selling_price_paise: number;
  is_available: boolean;
  available_to_sell: number;
};

type SiblingProduct = {
  id: string;
  name: string;
  unit_label: string;
  image_url: string | null;
};

/**
 * Date formatting follows the language actually on screen. Marwari shares
 * Devanagari with Hindi and has no ICU locale of its own, so it borrows `hi`.
 */
const reviewLocale = (language: string): string =>
  language === 'hi' || language === 'mwr' ? 'hi-IN' : language === 'hi-Latn' ? 'en-IN' : 'en-IN';

export const ProductDetailScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const route = useRoute();
  const params = (route.params ?? {}) as {
    product?: ProductDetailInput;
    productId?: string;
    storeId?: string;
  };

  const t = getTranslation(language);
  const cartItems = useAppStore((s) => s.cartItems);
  /*
   * The customer's city, not `zone.id`.
   *
   * `zone.id` is a display key (`zone_makrana_central`, or a zone code like
   * `MKN-CENTRAL`) and `stores.service_zone_id` is a uuid — see
   * `ServicesScreen`'s own note. Comparing the two could never match, so every
   * shop was filtered out of every product page and the whole catalogue read
   * "Out of stock" while the home rail for the same product still showed ADD.
   * `stores.city` is the one field both sides really have.
   */
  const customerCity = useAppStore((s) => s.zone.city);
  const addToCart = useAppStore((s) => s.addToCart);
  const updateItemQuantity = useAppStore((s) => s.updateItemQuantity);

  const [product, setProduct] = useState<ProductDetailInput>(
    params.product ?? { ...FALLBACK_PRODUCT, description: t.pdFallbackDesc },
  );
  const fetchSeqRef = useRef(0);
  const [categoryName, setCategoryName] = useState<string | null>(null);
  const [isVeg, setIsVeg] = useState<boolean | null>(null);
  /* What the catalogue has actually recorded. Null = nobody has checked, and the
   * chip says nothing rather than guessing. */
  const [dietary, setDietary] = useState<SearchDiet | null>(null);
  /* The pack facts, exactly as they were read off the pack — never derived, never
   * guessed. A fact we do not hold stays `null` and its row is not drawn. */
  const [packFacts, setPackFacts] = useState<PackFacts | null>(null);
  /* The printed nutrition table, or null when nobody has read the pack. */
  const [nutrition, setNutrition] = useState<NutritionTable | null>(null);
  const [offers, setOffers] = useState<ShopOffer[]>([]);
  const [siblings, setSiblings] = useState<PackOption[]>([]);
  const [similar, setSimilar] = useState<RailItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [photoIndex, setPhotoIndex] = useState<number | null>(null);
  const [stockAgeMinutes, setStockAgeMinutes] = useState<number | null>(null);
  /*
   * "₹5 less than on 14 Nov", or nothing.
   *
   * `price_history` has recorded every price move since the band work and no
   * screen has ever read it. Of the 192 changes in production on 2026-11-26, two
   * were drops — so this line is silent by default and speaks only when the data
   * has something true to say. See `priceDrop.ts`.
   */
  const [priceDropLabel, setPriceDropLabel] = useState<string | null>(null);
  /*
   * Past the hero, the header takes over the product's name and price — the design
   * asks for it, and it is the only line still on screen once the gallery has gone.
   * Stored as a boolean and only set when it changes: a scroll runs at 60 fps and a
   * raw offset in state re-renders the whole page sixty times a second.
   */
  const [headerCompact, setHeaderCompact] = useState(false);
  const [wishlisted, setWishlisted] = useState(false);
  const [alerted, setAlerted] = useState(false);
  const [backInStock, setBackInStock] = useState(false);
  const [socialProof, setSocialProof] = useState<{
    enabled: boolean;
    buyers_24h: number;
  } | null>(null);

  const fetchLiveStockAndProduct = useCallback(async () => {
    const targetProductId = params.product?.product_id ?? params.productId;
    const targetStoreId = params.product?.store_id ?? params.storeId;
    /*
     * Only the product is required. A deep link (`/product/<id>`, a shared card)
     * carries no store, and the old guard demanded one — so the fetch was skipped
     * and the page showed the *fallback* product under the shared link's URL.
     */
    if (!isSupabaseConfigured() || !targetProductId) {
      return;
    }

    const seq = ++fetchSeqRef.current;
    setLoading(true);
    try {
      /*
       * Bounded. Before this, a host that never answered left the page on its
       * skeleton for ever; the `catch` below already has the honest answer
       * ("keep what we had, say it is old"), it just never got called.
       */
      const { data } = await withTimeout(
        supabase
          .from('store_products')
          .select(
            `
          store_id,
          mrp_paise,
          selling_price_paise,
          is_available,
          products:product_id ( id, name, brand, description, unit_label, image_url, is_veg, dietary,
            origin, storage_note, grade, allergens, pack_type,
            shelf_life_text, shelf_life_days,
            facts_source, facts_read_on, nutrition,
            categories:category_id ( id, name ) ),
          stores:store_id ( id, name, city, service_zone_id ),
          inventory ( available_to_sell )
        `,
          )
          .eq('product_id', targetProductId),
      );

      if (seq !== fetchSeqRef.current) return;

      const rows = (data ?? []) as Array<Record<string, unknown>>;
      if (rows.length === 0) {
        setOffers([]);
        /* A failed refresh is not "out of stock": if we read this shelf recently,
         * say what it said and how old the reading is. */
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
          is_veg: boolean | null;
          dietary: string | null;
          origin: string | null;
          storage_note: string | null;
          grade: string | null;
          allergens: string | null;
          pack_type: string | null;
          shelf_life_text: string | null;
          shelf_life_days: number | null;
          nutrition: NutritionTable | null;
          facts_source: string | null;
          facts_read_on: string | null;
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
        if (!meta.prod) meta.prod = row.products as unknown as typeof meta.prod;
        const inv = Array.isArray(row.inventory)
          ? (row.inventory[0] as { available_to_sell?: number } | undefined)
          : (row.inventory as { available_to_sell?: number } | null);
        if (!store) return;
        // A shop in another city is never an offer. See `shopServesCity`.
        if (!shopServesCity(store.city ?? null, customerCity)) return;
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

      /*
       * Which shop fulfils the order is the platform's job now. The page used to
       * print every shop, its price and a "Selected" button, and asked the
       * customer to choose between them — a decision the routing layer makes
       * anyway. The best in-zone offer (available first, then cheapest) becomes
       * the basket line's store; nothing about it is rendered.
       */
      const ranked = [...mappedOffers].sort((a, b) => {
        const aOut = a.available_to_sell <= 0 ? 1 : 0;
        const bOut = b.available_to_sell <= 0 ? 1 : 0;
        if (aOut !== bOut) return aOut - bOut;
        return a.selling_price_paise - b.selling_price_paise;
      });
      const chosen =
        ranked.find((o) => o.store_id === targetStoreId && o.available_to_sell > 0) ?? ranked[0];

      if (meta.prod) {
        const prod = meta.prod;
        setProduct({
          product_id: prod.id,
          store_id: chosen?.store_id ?? '',
          store_name: chosen?.store_name ?? product.store_name,
          name: prod.name,
          brand: prod.brand,
          description: prod.description,
          unit_label: prod.unit_label,
          mrp_paise: chosen?.mrp_paise ?? Math.trunc(Number(rows[0]?.mrp_paise ?? 0)),
          selling_price_paise:
            chosen?.selling_price_paise ?? Math.trunc(Number(rows[0]?.selling_price_paise ?? 0)),
          available_to_sell: chosen?.available_to_sell ?? 0,
          image_url: prod.image_url,
        });
        setCategoryName(prod.categories?.name ?? null);
        setIsVeg(prod.is_veg ?? null);
        /*
         * The chip reads `dietary` when it exists and shows nothing when it does
         * not. `is_veg` said false for four poha SKUs because an import read the
         * wrong Open Food Facts field, and this page printed "Non-veg" under a
         * packet of flattened rice. `dietary` is the recorded answer; is_veg stays
         * as the fallback for rows that predate it.
         */
        setDietary(parseDiet(prod.dietary));
        setPackFacts({
          origin: prod.origin,
          storage_note: prod.storage_note,
          grade: prod.grade,
          allergens: prod.allergens,
          pack_type: prod.pack_type,
          shelf_life_text: prod.shelf_life_text,
          shelf_life_days:
            prod.shelf_life_days === null ? null : Math.trunc(Number(prod.shelf_life_days)),
          facts_source: prod.facts_source,
          facts_read_on: prod.facts_read_on,
        });
        setNutrition(prod.nutrition ?? null);

        const categoryId = prod.categories?.id;
        if (categoryId) {
          void loadShelfNeighbours(seq, {
            categoryId,
            self: { id: prod.id, name: prod.name, unit: prod.unit_label },
          });
        }
      }
      setOffers(mappedOffers);
    } catch {
      // Keep initial/fallback product data
    } finally {
      if (seq === fetchSeqRef.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.product, params.productId, params.storeId, customerCity]);

  /**
   * One query for the shelf this product lives on, then two derived lists:
   *
   *   - other pack sizes of the same item (the pills), and
   *   - other products in the category, with their own live offer (the rail).
   *
   * Both are keyed by category because that is the only grouping the catalogue
   * actually stores. Nothing here invents a variant: a sibling appears only if its
   * name, minus the size words, is the same as this product's.
   */
  const loadShelfNeighbours = async (
    seq: number,
    ctx: { categoryId: string; self: { id: string; name: string; unit: string } },
  ) => {
    try {
      const { data } = await withTimeout(
        supabase
          .from('products')
          .select('id, name, unit_label, image_url')
          .eq('category_id', ctx.categoryId)
          .eq('is_active', true)
          .limit(60),
      );
      if (seq !== fetchSeqRef.current) return;
      const rows = ((data ?? []) as SiblingProduct[]).filter((p) => p.id !== ctx.self.id);
      if (rows.length === 0) return;

      const { data: priceRows } = await withTimeout(
        supabase
          .from('store_products')
          .select(
            'product_id, mrp_paise, selling_price_paise, is_available, stores:store_id ( city ), inventory ( available_to_sell )',
          )
          .in(
            'product_id',
            rows.map((p) => p.id),
          ),
      );
      if (seq !== fetchSeqRef.current) return;

      const bestByProduct = new Map<string, { offer: ShopOffer; product: SiblingProduct }>();
      ((priceRows ?? []) as Array<Record<string, unknown>>).forEach((row) => {
        const store = row.stores as unknown as { city: string | null } | null;
        if (!shopServesCity(store?.city ?? null, customerCity)) return;
        const inv = Array.isArray(row.inventory)
          ? (row.inventory[0] as { available_to_sell?: number } | undefined)
          : (row.inventory as { available_to_sell?: number } | null);
        const productId = String(row.product_id ?? '');
        const productRow = rows.find((p) => p.id === productId);
        if (!productRow) return;
        const candidate: ShopOffer = {
          store_id: '',
          store_name: '',
          city: null,
          mrp_paise: Math.trunc(Number(row.mrp_paise ?? 0)),
          selling_price_paise: Math.trunc(Number(row.selling_price_paise ?? 0)),
          is_available: Boolean(row.is_available),
          available_to_sell: row.is_available
            ? Math.max(0, Math.trunc(inv?.available_to_sell ?? 0))
            : 0,
        };
        const existing = bestByProduct.get(productId);
        const better =
          !existing ||
          (candidate.available_to_sell > 0 && existing.offer.available_to_sell <= 0) ||
          (candidate.available_to_sell > 0 &&
            existing.offer.available_to_sell > 0 &&
            candidate.selling_price_paise < existing.offer.selling_price_paise);
        if (better) bestByProduct.set(productId, { offer: candidate, product: productRow });
      });

      const root = packRoot(ctx.self.name, ctx.self.unit);
      const packs: PackOption[] = [];
      const rail: RailItem[] = [];
      rows.forEach((row) => {
        const hit = bestByProduct.get(row.id);
        if (!hit) return;
        if (packRoot(row.name, row.unit_label) === root) {
          packs.push({
            productId: row.id,
            unitLabel: row.unit_label,
            sellingPricePaise: hit.offer.selling_price_paise,
            mrpPaise: hit.offer.mrp_paise,
            availableToSell: hit.offer.available_to_sell,
          });
        }
        rail.push({
          productId: row.id,
          name: row.name,
          unitLabel: row.unit_label,
          sellingPricePaise: hit.offer.selling_price_paise,
          imageUrl: row.image_url,
          availableToSell: hit.offer.available_to_sell,
          storeId: hit.offer.store_id,
          mrpPaise: hit.offer.mrp_paise,
        });
      });
      setSiblings(packs);
      setSimilar(rail.filter((r) => r.availableToSell > 0).slice(0, 8));
    } catch {
      // A rail that fails to load simply does not render.
    }
  };

  useEffect(() => {
    fetchLiveStockAndProduct();
  }, [fetchLiveStockAndProduct]);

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

  // wishlist persistence — read this product's saved state
  useEffect(() => {
    AsyncStorage.getItem(WISHLIST_KEY)
      .then((raw) => {
        if (!raw) return;
        const list = JSON.parse(raw) as string[];
        setWishlisted(list.includes(product.product_id));
      })
      .catch(() => undefined);
  }, [product.product_id]);

  /*
   * The restock alert is device-local by design (see `restockAlert.ts`). Opening
   * the page again is the moment it can be honoured: if the shelf is stocked now,
   * say so once and clear the alert.
   */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const alerts = await loadAlerts();
      if (cancelled) return;
      setAlerted(isAlerted(product.product_id));
      if (alerts.some((a) => a.productId === product.product_id) && product.available_to_sell > 0) {
        setBackInStock(true);
        void dropAlert(product.product_id);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [product.product_id, product.available_to_sell]);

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

  const toggleAlert = useCallback(async () => {
    if (alerted) {
      await dropAlert(product.product_id);
      setAlerted(false);
      return;
    }
    await raiseAlert(product.product_id, product.available_to_sell);
    setAlerted(true);
  }, [alerted, product.available_to_sell, product.product_id]);

  const cartEntry = cartItems.find(
    (i) => i.productId === product.product_id && i.storeId === product.store_id,
  );
  const inCartQty = cartEntry?.quantity ?? 0;
  const outOfStock = product.available_to_sell <= 0;
  const state = stockState(product.available_to_sell);
  const savingsPct = discountPercent(product.mrp_paise, product.selling_price_paise);

  useEffect(() => {
    if (loading || offers.length === 0) return;
    const key = stockKey(product.product_id, offers[0]?.store_id ?? '');
    void loadStockMemory().then((memory) => {
      writeStockMemory(
        rememberStock(memory, key, product.available_to_sell, !outOfStock, Date.now()),
      );
    });
    setStockAgeMinutes(null);
  }, [loading, offers, product.product_id, product.available_to_sell, outOfStock]);

  const packOptions = useMemo<PackOption[]>(
    () =>
      buildPackOptions(
        {
          productId: product.product_id,
          unitLabel: product.unit_label,
          sellingPricePaise: product.selling_price_paise,
          mrpPaise: product.mrp_paise,
          availableToSell: product.available_to_sell,
        },
        siblings,
      ),
    [
      product.product_id,
      product.unit_label,
      product.selling_price_paise,
      product.mrp_paise,
      product.available_to_sell,
      siblings,
    ],
  );

  const handleShare = async () => {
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
    if (outOfStock || !product.store_id) return;
    addToCart({
      productId: product.product_id,
      storeId: product.store_id,
      storeName: product.store_name,
      name: product.name,
      unitLabel: product.unit_label,
      unitPricePaise: product.selling_price_paise,
      mrpPaise: product.mrp_paise,
      imageUrl: product.image_url ?? null,
    });
  };

  const selectPack = (option: PackOption) => {
    if (option.productId === product.product_id) return;
    navigation.push('ProductDetail', {
      productId: option.productId,
    } as never);
  };

  const openRailItem = (item: RailItem) => {
    navigation.push('ProductDetail', { productId: item.productId } as never);
  };

  const addRailItem = (item: RailItem) => {
    if (!item.storeId) return;
    addToCart({
      productId: item.productId,
      storeId: item.storeId,
      storeName: '',
      name: item.name,
      unitLabel: item.unitLabel,
      unitPricePaise: item.sellingPricePaise,
      mrpPaise: item.mrpPaise ?? item.sellingPricePaise,
      imageUrl: item.imageUrl,
    });
  };

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const compact = event.nativeEvent.contentOffset.y > 120;
    setHeaderCompact((current) => (current === compact ? current : compact));
  }, []);

  /*
   * Price tags, not documents. The design writes `₹39` and `₹50` struck through;
   * `formatINR(…, { trimZeros: true })` is the repo's name for exactly that, and it
   * still shows `₹99.50` when a product really costs paise. Receipts, invoices and
   * the cart keep the document form — this is the shop window only.
   */
  const priceTag = (paise: number) => formatINR(paise, { trimZeros: true });

  /* Ratings, read once per product. Summary and the first page of reviews come
   * from two RPCs that only ever return rows written against a delivered order
   * (migration 182), so the block cannot claim more than the database has. */
  const [ratingSummary, setRatingSummary] = useState<RatingSummary | null>(null);
  const [reviewLines, setReviewLines] = useState<ReviewLine[]>([]);

  /* One read per product, independent of the stock fetch: a missing price history
   * must never delay or fail the page. */
  useEffect(() => {
    const productId = product.product_id;
    if (!isSupabaseConfigured() || !productId) {
      setPriceDropLabel(null);
      return;
    }
    let alive = true;
    void supabase
      .rpc('get_product_price_change', { p_product_id: productId })
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) {
          setPriceDropLabel(null);
          return;
        }
        const row = ((data ?? []) as Array<Record<string, unknown>>)[0];
        const drop = describePriceDrop(
          row?.previous_paise as number | undefined,
          row?.current_paise as number | undefined,
          row?.changed_at as string | undefined,
        );
        setPriceDropLabel(
          drop
            ? translateTemplate(t.pdPriceDrop, language, {
                // The rupee sign comes from the formatter, never from the dictionary.
                amount: formatINR(drop.dropRupees * 100, { trimZeros: true }),
                date: drop.dayLabel,
              })
            : null,
        );
      });
    return () => {
      alive = false;
    };
  }, [product.product_id, language, t.pdPriceDrop]);

  useEffect(() => {
    const productId = product.product_id;
    if (!isSupabaseConfigured() || !productId) {
      setRatingSummary(null);
      setReviewLines([]);
      return;
    }
    let alive = true;
    void Promise.all([
      supabase.rpc('get_product_rating_summary', { p_product_id: productId }),
      supabase.rpc('get_product_reviews', { p_product_id: productId, p_limit: 3 }),
    ]).then(([summaryRes, reviewsRes]) => {
      if (!alive) return;
      setRatingSummary(
        summaryRes.error
          ? null
          : summarizeRatings(((summaryRes.data ?? []) as RatingSummaryRow[])[0] ?? null),
      );
      setReviewLines(
        reviewsRes.error
          ? []
          : toReviewLines(
              (reviewsRes.data ?? []) as ProductReview[],
              reviewLocale(language),
              'Customer',
            ),
      );
    });
    return () => {
      alive = false;
    };
  }, [product.product_id, language]);

  const images = product.image_url ? [product.image_url] : [];

  const trustChips: TrustChip[] = [
    { icon: 'shield-checkmark-outline', label: t.pdQualityChecked },
    ...(dietary !== null
      ? [{ icon: 'leaf-outline' as const, label: dietary === 'veg' ? t.pdVeg : t.pdNonVeg }]
      : isVeg === null
        ? []
        : [{ icon: 'leaf-outline' as const, label: isVeg ? t.pdVeg : t.pdNonVeg }]),
    { icon: 'return-up-back-outline', label: t.pdEasyReturns },
  ];

  /* The pack's own facts first — that is the order the design reads in, and it is
   * the order a shopper asks in: how long does it keep, where is it from, how do I
   * store it. Brand/pack/category stay at the end as the ledger lines they are. */
  const detailRows: DetailRow[] = [
    ...packFactRows(packFacts, {
      shelfLife: t.pdFactShelfLife,
      origin: t.pdFactOrigin,
      storage: t.pdFactStorage,
      grade: t.pdFactGrade,
      type: t.pdFactType,
      allergens: t.pdFactAllergens,
      shelfLifeValue: t.pdFactShelfLifeValue,
    }),
    ...(product.brand ? [{ label: t.pdBrandLabel, value: product.brand }] : []),
    { label: t.pdPackLabel, value: product.unit_label },
    ...(categoryName ? [{ label: t.pdCategoryLabel, value: categoryName }] : []),
  ];
  const nutritionSummary = nutritionGrid(nutrition);
  const factsReadOn = factsReadOnLabel(packFacts);
  const factsNote = factsReadOn ? t.pdFactsChecked.replace('{date}', factsReadOn) : null;

  const stockLabel = outOfStock
    ? t.outOfStock
    : state === 'low'
      ? translateTemplate(t.pdOnlyLeft, language, { n: product.available_to_sell })
      : null;
  const stockAgeLabel =
    stockAgeMinutes !== null
      ? translateTemplate(t.pdStockRemembered, language, { n: stockAgeMinutes })
      : null;

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: WARM.canvas }]}
      edges={['top', 'left', 'right', 'bottom']}
    >
      {loading ? <LoadingSkeleton rows={2} mode="light" /> : null}

      <PdpHeader
        title={product.name}
        priceLabel={priceTag(product.selling_price_paise)}
        collapsed={headerCompact}
        onBack={() => {
          if (navigation.canGoBack()) navigation.goBack();
          else navigation.navigate('CustomerTabs' as never);
        }}
        onShare={() => void handleShare()}
        onWishlist={toggleWishlist}
        wishlisted={wishlisted}
        backLabel="Go back"
        shareLabel="Share product"
        wishlistLabel={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={32}
        contentContainerStyle={{ paddingBottom: SPACING.xxxl + SPACING.xl * 2 }}
      >
        <PdpGallery
          name={product.name}
          images={images}
          fallbackIcon={iconForCategory(categoryName)}
          offerPercent={savingsPct}
          etaLabel={t.pdEta}
          stockLabel={stockLabel}
          stockAgeLabel={stockAgeLabel}
          onOpenPhoto={(index) => setPhotoIndex(index)}
          openLabel={t.pdTapToZoom}
        />

        <PdpTitleBlock
          name={product.name}
          subtitle={[product.unit_label, categoryName ?? product.brand].filter(Boolean).join(' · ')}
          priceLabel={priceTag(product.selling_price_paise)}
          mrpLabel={savingsPct > 0 ? priceTag(product.mrp_paise) : null}
          qualityLabel={t.pdQualityAssured}
          dropLabel={priceDropLabel}
        />

        <PdpPackPills
          title={t.pdChoosePack}
          options={packOptions}
          selectedId={product.product_id}
          onSelect={selectPack}
          formatPrice={priceTag}
          labelFor={(option) => option.unitLabel}
        />

        <PdpTrustChips items={trustChips} />

        {socialProof?.enabled === true ? (
          <View style={stylesSocial.row}>
            <Ionicons name="people-outline" size={14} color={WARM.muted} />
            <Text style={stylesSocial.text}>
              {translateTemplate('{count} neighbours bought this in the last 24h', language, {
                count: socialProof.buyers_24h,
              })}
            </Text>
          </View>
        ) : null}

        {backInStock ? (
          <View style={styles.backInStock}>
            <Ionicons name="notifications" size={16} color={WARM.cta} />
            <Text style={styles.backInStockText}>{t.pdBackInStock}</Text>
          </View>
        ) : null}

        <PdpReviews
          title={t.pdReviewsTitle}
          emptyLabel={t.pdReviewsEmpty}
          verifiedLabel={t.pdReviewsVerified}
          countLabel={
            ratingSummary
              ? translateTemplate(
                  ratingSummary.reviewCount === 1 ? t.pdReviewsCountOne : t.pdReviewsCount,
                  language,
                  { count: String(ratingSummary.reviewCount) },
                )
              : ''
          }
          summary={ratingSummary}
          reviews={reviewLines}
        />

        <PdpDetailsCard
          title={t.pdProductInfo}
          description={product.description ?? null}
          rows={detailRows}
          promise={`${t.pdQualityAssured} • ${t.pdEasyReturns}`}
          footnote={factsNote}
          open={infoOpen}
          onToggle={() => setInfoOpen((o) => !o)}
          toggleLabel={t.pdProductInfoLabel}
        />

        {nutritionSummary ? (
          <PdpNutritionCard
            title={t.pdNutrition}
            note={t.pdNutritionNote}
            moreLabel={t.pdNutritionMore}
            basis={nutritionSummary.basis}
            cells={nutritionSummary.cells}
            more={nutritionSummary.more}
          />
        ) : null}

        <PdpSimilarRail
          title={t.pdSimilarPicks}
          items={similar}
          onOpen={openRailItem}
          onAdd={addRailItem}
          formatPrice={priceTag}
          addLabel={t.pdAdd}
        />

        <PdpTrustStrip
          etaLabel={t.pdEta}
          qualityLabel={t.pdQualityChecked}
          cartLabel={t.pdUnifiedCart}
        />
      </ScrollView>

      <PdpStickyBar
        unitLabel={product.unit_label}
        priceLabel={priceTag(
          (cartEntry?.unitPricePaise ?? product.selling_price_paise) * Math.max(1, inCartQty),
        )}
        inCartQty={inCartQty}
        outOfStock={outOfStock}
        alerted={alerted}
        addLabel={t.pdAddToBasket}
        addA11y={translateTemplate('Add to Basket {x0}', language, { x0: product.name })}
        notifyLabel={t.pdNotifyMe}
        alertOnLabel={t.pdAlertOn}
        onAdd={handleAddToBasket}
        onIncrement={() => updateItemQuantity(product.product_id, 1, product.store_id)}
        onDecrement={() => updateItemQuantity(product.product_id, -1, product.store_id)}
        onToggleAlert={() => void toggleAlert()}
      />

      {/* Full-screen photo — one tap from the hero, tap anywhere to dismiss. */}
      <Modal
        visible={photoIndex !== null && Boolean(images[photoIndex ?? 0])}
        transparent
        animationType="fade"
        onRequestClose={() => setPhotoIndex(null)}
        statusBarTranslucent
      >
        <Pressable
          style={styles.photoBackdrop}
          onPress={() => setPhotoIndex(null)}
          accessibilityRole="button"
          accessibilityLabel={t.pdClosePhoto}
        >
          {images[photoIndex ?? 0] ? (
            <Image
              source={{ uri: images[photoIndex ?? 0] }}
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
            <Ionicons name="close" size={22} color={D.onPrimary} />
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
};

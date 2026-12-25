/**
 * Putting a product on the shelf, from the shop's side.
 *
 * Two reads and one write, and each exists because the client cannot do it any
 * other way:
 *
 *   - **which store** — `merchant_my_stores()`. A plain `select` on `stores`
 *     answers "is this shop active" for customers too, so the merchant would see
 *     every shop in the zone and could pick the wrong one.
 *   - **which categories** — a normal table read; `categories_read_active` lets
 *     anyone see the shelf names, and a shop should not invent one.
 *   - **the write** — `merchant_create_product()`, because `products` is one
 *     global table and is admin-write. The function does the find-or-create and
 *     refuses duplicates (see migration 132 for why an INSERT policy would have
 *     been the wrong fix).
 *
 * Prices are entered in rupees and stored in paise. Conversion happens here, once,
 * because `₹30` typed as `30` when the column expects paise is a ₹0.30 soap — and
 * the database would accept it happily.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { supabase } from '@/core/api/supabase';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';
import type { FoodDietary } from '@/features/food/types';
import { rupeesToPaise, wholeUnits } from '@/features/merchant/rupeeInput';

/** Why the shelf write failed, as a code the screen can translate. */
export type AddProductErrorCode =
  | 'name'
  | 'price'
  | 'price_above_mrp'
  | 'duplicate'
  | 'not_owner'
  | 'no_store'
  | 'offline'
  /** The selected dish is not (or no longer) in the master catalogue. */
  | 'dish'
  | 'unknown';

export interface MerchantStoreOption {
  id: string;
  name: string;
  slug: string;
}

export interface CategoryOption {
  id: string;
  name: string;
}

/**
 * One row of the master dish catalogue the shop picks its food items from
 * (Ask 6: the seller selects — the platform owns the dish and its photo).
 */
export interface FoodDishOption {
  id: string;
  name: string;
  dietary: FoodDietary;
  /** The dish's standard serve, prefilled into the unit field on selection. */
  unit_label: string;
  image_url: string;
}

/**
 * One row of the platform's master catalogue — the same photo and the same shared
 * product every seller lists. Picking one prefills name, pack, MRP, price and
 * category, and because `merchant_create_product` find-or-creates on name +
 * category, the seller's shelf row reuses the existing product (and its photo)
 * instead of inventing a second row with no image.
 */
export interface MasterItem {
  product_id: string;
  name: string;
  brand: string | null;
  image_url: string | null;
  category_id: string | null;
  category_name: string;
  unit_label: string;
  mrp_paise: number;
  selling_price_paise: number;
}

export interface AddProductDraft {
  storeId: string;
  name: string;
  /** Whole rupees, as typed. */
  mrpRupees: string;
  /** Whole rupees, as typed. */
  priceRupees: string;
  unitLabel: string;
  /** Units already on the shop floor. */
  onHand: string;
  categoryId: string | null;
  /** Non-null routes the save through `merchant_add_food_dish` instead of the
      free-form create — the dish row, not an invented product. */
  foodDishId: string | null;
}

export interface AddProductResult {
  ok: boolean;
  errorCode?: AddProductErrorCode;
  /** True when the shop already sold an item with the same name elsewhere. */
  sharedProduct?: boolean;
}

/**
 * Postgres raises the code as the exception *message* (`price_above_mrp`), so the
 * mapping is a lookup on the message, not a magic string match in a screen.
 */
const ERROR_CODES: Record<string, AddProductErrorCode> = {
  name_too_short: 'name',
  name_too_long: 'name',
  mrp_required: 'price',
  price_required: 'price',
  negative_stock: 'price',
  price_above_mrp: 'price_above_mrp',
  name_already_on_shelf: 'duplicate',
  already_on_shelf: 'duplicate',
  sku_in_use: 'duplicate',
  dish_not_found: 'dish',
  not_your_store: 'not_owner',
  not_authenticated: 'no_store',
};

const codeFromMessage = (message: string | undefined): AddProductErrorCode => {
  if (!message) return 'unknown';
  for (const [needle, code] of Object.entries(ERROR_CODES)) {
    if (message.includes(needle)) return code;
  }
  return 'unknown';
};

/**
 * The whole master catalogue, paged.
 *
 * `get_master_catalogue` is ordered by category, so a single 60-row page is only
 * the grocery shelves — the Same-Day SKUs sit past row 100 and would never appear
 * for a seller to pick. The catalogue is small (hundreds of rows) and the pictures
 * are bundled, so loading every page once is cheaper than a search box that cannot
 * find half the shelf.
 */
const MASTER_PAGE = 100;
const MASTER_MAX = 600;
async function fetchAllMasterItems(): Promise<MasterItem[]> {
  const out: MasterItem[] = [];
  for (let offset = 0; offset < MASTER_MAX; offset += MASTER_PAGE) {
    const { data, error } = await supabase.rpc('get_master_catalogue', {
      p_category_id: null,
      p_search: null,
      p_limit: MASTER_PAGE,
      p_offset: offset,
    });
    if (error) return [];
    const rows = Array.isArray(data) ? (data as MasterItem[]) : [];
    out.push(...rows);
    if (rows.length < MASTER_PAGE) break;
  }
  return out;
}

export interface AddProductApi {
  stores: MerchantStoreOption[];
  categories: CategoryOption[];
  /** The master dish catalogue; empty when the read failed (the picker then
      says so rather than the form breaking). */
  foodDishes: FoodDishOption[];
  /** The platform master catalogue (grocery, Same-Day shelves, everything with a
      photo). Empty when the read failed; the picker then says so. */
  masterItems: MasterItem[];
  foodDishId: string | null;
  setFoodDishId: (id: string | null) => void;
  loading: boolean;
  /** Set when the reads failed; the form stays disabled rather than guessing. */
  loadError: string | null;
  create: (draft: AddProductDraft) => Promise<AddProductResult>;
}

export function useAddProduct(): AddProductApi {
  const [stores, setStores] = useState<MerchantStoreOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [foodDishes, setFoodDishes] = useState<FoodDishOption[]>([]);
  const [masterItems, setMasterItems] = useState<MasterItem[]>([]);
  const [foodDishId, setFoodDishId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const [storeRes, catRes, foodRes, masterRes] = await Promise.all([
        supabase.rpc('merchant_my_stores'),
        supabase.from('categories').select('id, name').eq('is_active', true).order('sort_order'),
        supabase.rpc('get_food_menu'),
        fetchAllMasterItems(),
      ]);

      if (cancelled) return;

      if (storeRes.error) {
        setLoadError(OFFLINE_MESSAGE);
        setLoading(false);
        return;
      }
      if (catRes.error) {
        /* Categories are a convenience — `merchant_create_product` falls back to
           "Other" when none is chosen — so a failed category read must not stop
           a shop from adding an item. */
        setCategories([]);
      } else {
        setCategories(
          ((catRes.data ?? []) as CategoryOption[]).map((c) => ({ id: c.id, name: c.name })),
        );
      }
      /* The dish catalogue is a convenience like categories: a failed read
         leaves the picker empty with its own honest message, and the shop can
         still add a free-form item. */
      if (foodRes.error) {
        setFoodDishes([]);
      } else {
        const rows = (foodRes.data ?? {}) as { dishes?: FoodDishOption[] };
        setFoodDishes(Array.isArray(rows.dishes) ? rows.dishes : []);
      }

      /* Master catalogue: a convenience like the rest — a failed read leaves the
         picker empty, and the shop can still add a free-form item. */
      setMasterItems(Array.isArray(masterRes) ? masterRes : []);

      setStores(
        ((storeRes.data ?? []) as { id: string; name: string; slug: string }[]).map((s) => ({
          id: s.id,
          name: s.name,
          slug: s.slug,
        })),
      );
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const create = useCallback(async (draft: AddProductDraft): Promise<AddProductResult> => {
    const name = draft.name.trim();
    const mrpPaise = rupeesToPaise(draft.mrpRupees);
    const pricePaise = rupeesToPaise(draft.priceRupees);
    const onHand = wholeUnits(draft.onHand);

    /* The same validation the function performs, run first so an obvious mistake
       costs no round trip and the shop gets the message instantly. */
    if (name.length < 2) return { ok: false, errorCode: 'name' };
    if (mrpPaise === null || pricePaise === null) return { ok: false, errorCode: 'price' };
    if (pricePaise > mrpPaise) return { ok: false, errorCode: 'price_above_mrp' };
    if (onHand === null) return { ok: false, errorCode: 'price' };
    if (!draft.storeId) return { ok: false, errorCode: 'no_store' };

    /* A dish from the master catalogue takes the catalogue's own path: the
       function guards stock and duplicates exactly like the free-form create,
       but the product keeps its link to the dish (and the platform's photo). */
    if (draft.foodDishId !== null) {
      // Argument names must match 206 exactly: the catalogue function takes
      // no name/unit (they come from the dish) and spells the price/stock
      // params p_selling_paise / p_on_hand, like merchant_create_product.
      // The old names 404'd in PostgREST, so no dish could ever be added.
      const foodRes = await supabase.rpc('merchant_add_food_dish', {
        p_store_id: draft.storeId,
        p_food_dish_id: draft.foodDishId,
        p_mrp_paise: mrpPaise,
        p_selling_paise: pricePaise,
        p_on_hand: onHand,
      });
      if (foodRes.error) {
        const code = codeFromMessage(foodRes.error.message);
        return { ok: false, errorCode: code === 'unknown' ? 'unknown' : code };
      }
      const foodOut = (foodRes.data ?? {}) as { reused_product?: boolean };
      return { ok: true, sharedProduct: foodOut.reused_product === true };
    }

    const { data, error } = await supabase.rpc('merchant_create_product', {
      p_store_id: draft.storeId,
      p_name: name,
      p_mrp_paise: mrpPaise,
      p_selling_paise: pricePaise,
      p_category_id: draft.categoryId,
      p_unit_label: draft.unitLabel.trim() === '' ? '1 piece' : draft.unitLabel.trim(),
      p_on_hand: onHand,
    });

    if (error) {
      const code = codeFromMessage(error.message);
      return { ok: false, errorCode: code === 'unknown' ? 'unknown' : code };
    }

    const res = (data ?? {}) as { reused_product?: boolean };
    return { ok: true, sharedProduct: res.reused_product === true };
  }, []);

  return {
    stores,
    categories,
    foodDishes,
    masterItems,
    foodDishId,
    setFoodDishId,
    loading,
    loadError,
    create,
  };
}

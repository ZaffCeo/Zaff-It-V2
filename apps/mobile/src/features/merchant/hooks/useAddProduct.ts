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

export interface AddProductApi {
  stores: MerchantStoreOption[];
  categories: CategoryOption[];
  loading: boolean;
  /** Set when the reads failed; the form stays disabled rather than guessing. */
  loadError: string | null;
  create: (draft: AddProductDraft) => Promise<AddProductResult>;
}

export function useAddProduct(): AddProductApi {
  const [stores, setStores] = useState<MerchantStoreOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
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
      const [storeRes, catRes] = await Promise.all([
        supabase.rpc('merchant_my_stores'),
        supabase.from('categories').select('id, name').eq('is_active', true).order('sort_order'),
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

  return { stores, categories, loading, loadError, create };
}

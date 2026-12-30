/**
 * Reads `get_recommended_products(p_store_id, p_limit)` for the signed-in
 * customer and resolves the rows against the live catalogue.
 *
 * Best-effort on purpose: a guest, an unconfigured backend or an RPC error
 * returns `[]` and the rail renders nothing — the same "no empty chrome" rule
 * the Buy Again rail follows. It never blocks the catalogue fetch.
 */
import { useEffect, useMemo, useState } from 'react';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import {
  buildRecommendedRail,
  recommendationStoreId,
  shouldRequestRecommendations,
  RECOMMENDED_FETCH_LIMIT,
} from '../recommended';

export function useRecommendedProducts(input: {
  products: readonly CatalogueProduct[];
  /** Live store rows; a real UUID is picked from these for the master feed. */
  stores: readonly { id: string }[];
  /** Null for a guest — the RPC is authenticated-only, so it is not called. */
  userId: string | null;
  /** Rails rendered above this one; their ids are excluded from the result. */
  breakfastProducts: readonly CatalogueProduct[];
  buyAgainProducts: readonly CatalogueProduct[];
  freshRailItems: readonly CatalogueProduct[];
}): CatalogueProduct[] {
  const { products, stores, userId, breakfastProducts, buyAgainProducts, freshRailItems } = input;
  const storeId = useMemo(() => recommendationStoreId(products, stores), [products, stores]);
  const [rows, setRows] = useState<unknown>([]);
  const excludeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const list of [breakfastProducts, buyAgainProducts, freshRailItems]) {
      for (const product of list) ids.add(product.product_id);
    }
    return ids;
  }, [breakfastProducts, buyAgainProducts, freshRailItems]);

  const enabled = shouldRequestRecommendations(storeId, userId);

  useEffect(() => {
    if (!enabled || storeId === null || !isSupabaseConfigured()) return;
    let cancelled = false;
    const load = async () => {
      try {
        const { data, error } = await supabase.rpc('get_recommended_products', {
          p_store_id: storeId,
          p_limit: RECOMMENDED_FETCH_LIMIT,
        });
        if (cancelled) return;
        setRows(error ? [] : (data ?? []));
      } catch {
        if (!cancelled) setRows([]);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [enabled, storeId]);

  return useMemo(
    () => (enabled ? buildRecommendedRail(rows, products, excludeIds) : []),
    [enabled, rows, products, excludeIds],
  );
}

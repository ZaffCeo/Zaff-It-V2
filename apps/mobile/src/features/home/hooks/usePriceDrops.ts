/**
 * Reads `get_price_drops(p_limit)` and resolves the rows against the live
 * catalogue.
 *
 * Best-effort on purpose: an unconfigured backend or an RPC error returns `[]`
 * and the rail renders nothing. It never blocks the catalogue fetch.
 */
import { useEffect, useMemo, useState } from 'react';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { buildPriceDropRail, PRICE_DROP_FETCH_LIMIT, type PriceDropCard } from '../priceDrops';

export function usePriceDrops(input: {
  products: readonly CatalogueProduct[];
  /** Product ids already shown in the rails above this one. */
  excludeIds: ReadonlySet<string>;
}): PriceDropCard[] {
  const { products, excludeIds } = input;
  const [rows, setRows] = useState<unknown>([]);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let cancelled = false;
    const load = async () => {
      try {
        const { data, error } = await supabase.rpc('get_price_drops', {
          p_limit: PRICE_DROP_FETCH_LIMIT,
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
  }, []);

  return useMemo(
    () => buildPriceDropRail(rows, products, excludeIds),
    [rows, products, excludeIds],
  );
}

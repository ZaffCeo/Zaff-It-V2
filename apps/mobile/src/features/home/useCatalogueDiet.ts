/**
 * The veg / non-veg marks for a shelf that has already painted.
 *
 * Kept out of `CustomerHomeScreen` because that file is at its line budget and
 * because this is a data concern, not a layout one: the screen calls
 * `enrichDiet(page, seq)` when a page lands, and never sees the query.
 *
 * The `seq` argument is the load that asked for the page. Marks are written only
 * if that load is still the current one, so a refresh or a language switch cannot
 * stamp the previous shelf's marks onto the new rows.
 */
import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { supabase } from '@/core/api/supabase';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import { applyDietMap, dietQueryIds, fetchDietMap } from '@/features/catalogue/dietLookup';

export function useCatalogueDiet(
  setProducts: Dispatch<SetStateAction<CatalogueProduct[]>>,
  loadSeqRef: MutableRefObject<number>,
): (rows: readonly CatalogueProduct[], seq: number) => void {
  return useCallback(
    (rows, seq) => {
      const ids = dietQueryIds(rows);
      if (ids.length === 0) return;
      void fetchDietMap(supabase, ids).then((map) => {
        if (seq !== loadSeqRef.current || map.size === 0) return;
        setProducts((prev) => applyDietMap(prev, map));
      });
    },
    [setProducts, loadSeqRef],
  );
}

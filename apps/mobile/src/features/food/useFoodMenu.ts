/**
 * The food menu loader, on the screen data contract (`useAsyncData`).
 *
 * One RPC feeds both places that show the menu — the home Food block and the
 * food screen — and neither of them owns the fetch: this hook is the single
 * caller of `get_food_menu`, so a shape change lands in one file.
 *
 * Not configured ⇒ empty menu, not an error: a guest on a build without a
 * backend should see the banner and no rails, the same way ReUse renders
 * nothing when nobody has listed anything.
 */
import { useCallback } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { useAsyncData } from '@/shared/hooks/useAsyncData';

import type { FoodMenu } from './types';

const EMPTY_MENU: FoodMenu = { dishes: [], combos: [] };

export function useFoodMenu() {
  const load = useCallback(async (): Promise<FoodMenu> => {
    if (!isSupabaseConfigured()) return EMPTY_MENU;
    const { data, error } = await supabase.rpc('get_food_menu');
    if (error) throw error;
    const raw = (data ?? {}) as Partial<FoodMenu>;
    return {
      dishes: Array.isArray(raw.dishes) ? raw.dishes : [],
      combos: Array.isArray(raw.combos) ? raw.combos : [],
    };
  }, []);

  return useAsyncData<FoodMenu>({ load, initial: EMPTY_MENU });
}

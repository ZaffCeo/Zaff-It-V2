/**
 * Saved searches for one vertical, and the two writes the screen needs.
 *
 * Kept separate from `useProperties` because a saved search outlives the listings it
 * matches: it is the customer's row, not the catalogue's. Unconfigured builds get an
 * empty list rather than an error — the chip row simply does not render.
 */
import { useCallback, useEffect, useState } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';

import type { SavedSearchFilters, SavedSearchRow, SavedSearchVertical } from './savedSearch';

export type SaveOutcome = 'saved' | 'login' | 'failed';

export function useSavedSearches(vertical: SavedSearchVertical) {
  const [rows, setRows] = useState<SavedSearchRow[]>([]);
  const [loading, setLoading] = useState(false);

  const reload = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    setLoading(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) {
        setRows([]);
        return;
      }
      const { data, error } = await supabase
        .from('saved_searches')
        .select('id,vertical,label,filters,last_notified_at,created_at')
        .eq('vertical', vertical)
        .order('created_at', { ascending: false });
      if (error) throw error;
      setRows((data ?? []) as unknown as SavedSearchRow[]);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [vertical]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const save = useCallback(
    async (filters: SavedSearchFilters, label: string): Promise<SaveOutcome> => {
      if (!isSupabaseConfigured()) return 'failed';
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return 'login';
      const { error } = await supabase.from('saved_searches').insert({
        user_id: auth.user.id,
        vertical,
        label,
        filters,
      });
      /* 23505 is the one-row-per-filter-shape index: the customer already saved this
       * exact filter set, which from their side is a success, not an error. */
      if (error && error.code !== '23505') return 'failed';
      await reload();
      return 'saved';
    },
    [reload, vertical],
  );

  const remove = useCallback(async (id: string) => {
    if (!isSupabaseConfigured()) return;
    setRows((prev) => prev.filter((row) => row.id !== id));
    await supabase.from('saved_searches').delete().eq('id', id);
  }, []);

  return { rows, loading, reload, save, remove };
}

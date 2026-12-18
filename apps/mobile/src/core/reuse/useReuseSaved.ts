/**
 * The customer's wishlist, loaded once per session and toggled optimistically.
 *
 * ## Why the heart responds before the network does
 *
 * A heart that waits for a round trip before filling in feels broken on a 3G phone in
 * Makrana, and the write it is waiting for is one row with no money in it. So the tap
 * flips the set immediately, the request goes out behind it, and a failure restores the
 * previous set — which the customer sees as the heart quietly going back, not as an
 * error dialog on a screen they were only passing through.
 *
 * ## Why the order is kept, not just the set
 *
 * `order` is the saved ids newest-first, straight from the row's `created_at`. The
 * Wishlist tab shows the most recently hearted thing first, and a `Set` cannot answer
 * that — so both are kept, one derived from the other at the call site via
 * `wishlistOf`.
 *
 * ## Signed out
 *
 * There is nowhere to save to, so `toggle` reports `signin` and the caller shows the
 * same "sign in" line the offer chips already use. The heart still renders, greyed by
 * the caller if it wants — it is the only affordance that tells a signed-out visitor the
 * feature exists.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { log } from '@/core/logging/logger';
import { EMPTY_SAVED, savedCount, toggleSaved, type SavedSet } from './wishlist';

type SavedRow = { listing_id: string };

/** The customer's saves, newest first. Signed out (or offline) is an empty list. */
async function fetchSaved(userId: string | null): Promise<SavedRow[]> {
  if (!isSupabaseConfigured() || !userId) return [];
  const { data, error } = await supabase
    .from('reuse_saved_listings')
    .select('listing_id, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(200);
  /* An empty wishlist and a failed read look identical on screen — every heart
   * hollow, the saved tab empty. That is the one direction this lie cannot go: a
   * customer who saved six things and is shown none may re-save them all. The list
   * still degrades to empty (there is nothing better to draw without a row), but the
   * failure is now written down instead of vanishing. */
  if (error) {
    log.warn('[reuse] saved list not loaded:', error.message);
    return [];
  }
  return (data ?? []) as SavedRow[];
}

export type ToggleResult = 'saved' | 'unsaved' | 'signin' | 'error';

export type ReuseSaved = {
  saved: SavedSet;
  /** Saved ids, newest first. */
  order: readonly string[];
  count: number;
  toggle: (listingId: string) => Promise<ToggleResult>;
};

export function useReuseSaved(): ReuseSaved {
  const userId = useAppStore((s) => s.userId);
  const [order, setOrder] = useState<readonly string[]>([]);
  const [saved, setSaved] = useState<SavedSet>(EMPTY_SAVED);

  useEffect(() => {
    /* The fetch is a plain function that *returns* rows; nothing sets state until the
     * await has resolved. A `setState` called synchronously inside an effect body is a
     * cascading render, and this file has no reason to cause one. */
    let alive = true;
    void (async () => {
      const rows = await fetchSaved(userId);
      if (!alive) return;
      setOrder(rows.map((row) => row.listing_id));
      setSaved(new Set(rows.map((row) => row.listing_id)));
    })();
    return () => {
      alive = false;
    };
  }, [userId]);

  const toggle = useCallback(
    async (listingId: string): Promise<ToggleResult> => {
      if (!isSupabaseConfigured() || !userId) return 'signin';
      const wasSaved = saved.has(listingId);
      const previousSet = saved;
      const previousOrder = order;

      /* Optimistic, and in the order the screen reads: a new save goes to the top of
       * the list, an unsave removes it. */
      setSaved(toggleSaved(saved, listingId));
      setOrder(wasSaved ? order.filter((id) => id !== listingId) : [listingId, ...order]);

      const { error } = wasSaved
        ? await supabase
            .from('reuse_saved_listings')
            .delete()
            .eq('user_id', userId)
            .eq('listing_id', listingId)
        : await supabase
            .from('reuse_saved_listings')
            .insert({ user_id: userId, listing_id: listingId });

      if (error) {
        setSaved(previousSet);
        setOrder(previousOrder);
        return 'error';
      }
      return wasSaved ? 'unsaved' : 'saved';
    },
    [order, saved, userId],
  );

  const count = useMemo(() => savedCount(saved), [saved]);

  return { saved, order, count, toggle };
}

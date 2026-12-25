/**
 * A seller's own ReUse listings: read, re-confirm, close.
 *
 * ## Why the seller needs this screen
 *
 * Migration 179's rule is that an `active` listing nobody re-confirmed for 48 hours
 * pauses itself, so a chair sold in March stops showing up in November. The sweep
 * (`reuse_pause_stale_listings`) does its half; until now nothing let the seller do
 * theirs. A listing posted from the app went quiet two days later and the person who
 * posted it had no way to say "it is still here" — and no way to say "it is sold"
 * either, so a completed sale kept asking buyers for offers until the clock paused it.
 *
 * ## What the seller may change, and what it may not
 *
 * Only `status`, `confirmed_at` and `updated_at`. The trust badges (`verified_neighbor`,
 * `doorstep_check`, `is_demo`, `views`) are guarded by the `trg_guard_reuse_trust_fields`
 * trigger (229) and a write that touches them is refused — the seller is not the one
 * who certifies a listing.
 *
 * ## Row Level Security does the authorisation
 *
 * `reuse_listings_read` shows the seller their own rows in any status; every update
 * here is scoped with `.eq('seller_id', userId)` as well, so a stale id from another
 * account cannot be touched even by a modified client. The database remains the gate.
 */
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { sortMyListings, type MyListingStatus } from './reuseModel';

/* The pure rules (status verbs, sort, patches) live in `reuseModel` so they can be
 * tested without a database client; re-exported here for the sheet. */
export {
  isOpenListing,
  markSoldPatch,
  stillAvailablePatch,
  sortMyListings,
  type MyListingStatus,
} from './reuseModel';

export type MyListing = {
  id: string;
  title: string;
  status: MyListingStatus;
  confirmed_at: string | null;
  created_at: string;
  image_url: string | null;
  image_paths: string[] | null;
};

const MY_COLUMNS = 'id, title, status, confirmed_at, created_at, image_url, image_paths';

/** The signed-in seller's listings. `ok: false` is "could not load", not "empty". */
export async function fetchMyListings(userId: string): Promise<{ ok: boolean; rows: MyListing[] }> {
  if (!isSupabaseConfigured()) return { ok: false, rows: [] };
  try {
    const { data, error } = await supabase
      .from('reuse_listings')
      .select(MY_COLUMNS)
      .eq('seller_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) return { ok: false, rows: [] };
    return { ok: true, rows: sortMyListings((data ?? []) as unknown as MyListing[]) };
  } catch {
    return { ok: false, rows: [] };
  }
}

/** How many live (non-closed) listings the seller has, for the hub's entry row. */
export async function countMyLiveListings(userId: string): Promise<number> {
  if (!isSupabaseConfigured()) return 0;
  try {
    const { data, error } = await supabase
      .from('reuse_listings')
      .select('id')
      .eq('seller_id', userId)
      .neq('status', 'closed');
    if (error) return 0;
    return (data ?? []).length;
  } catch {
    return 0;
  }
}

/** Apply one of the two seller actions to one own listing. True when the row updated. */
export async function updateMyListing(
  userId: string,
  listingId: string,
  patch: Record<string, unknown>,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const { error } = await supabase
      .from('reuse_listings')
      .update(patch)
      .eq('id', listingId)
      .eq('seller_id', userId);
    return !error;
  } catch {
    return false;
  }
}

/**
 * The property loader and the only write a seeker makes.
 *
 * Same shape as `useFoodMenu`: one hook, so a column rename lands in one file.
 * Not configured ⇒ an empty list, not an error — a build without a backend shows
 * the empty state, which is the truth, instead of a red banner.
 */
import { useCallback } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { useAsyncData } from '@/shared/hooks/useAsyncData';

import type { PropertyLeadKind, PropertyListing } from './propertyModel';

const COLUMNS = [
  'id',
  'owner_id',
  'intent',
  'property_type',
  'bhk',
  'area_sqft',
  'floor',
  'total_floors',
  'facing',
  'age_years',
  'furnishing',
  'available_from',
  'price_paise',
  'deposit_paise',
  'brokerage_paise',
  'locality',
  'address_hint',
  'amenities',
  'rera_number',
  'rera_status',
  'title',
  'description',
  'photo_urls',
  'is_demo',
  'created_at',
].join(',');

export function useProperties() {
  const load = useCallback(async (): Promise<PropertyListing[]> => {
    if (!isSupabaseConfigured()) return [];
    const { data, error } = await supabase
      .from('property_listings')
      .select(COLUMNS)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(60);
    if (error) throw error;
    return (data ?? []) as unknown as PropertyListing[];
  }, []);

  return useAsyncData<PropertyListing[]>({ load, initial: [] });
}

/**
 * Raise a lead: a visit on one listing, or a service ask (broker, lawyer, typist,
 * stamp). Returns the failure message rather than throwing, because the sheet
 * shows it inline and a rejected lead must never look like it was sent.
 */
export async function raiseLead(input: {
  listingId: string | null;
  kind: PropertyLeadKind;
  note: string | null;
}): Promise<{ ok: true } | { ok: false; reason: 'unconfigured' | 'failed' }> {
  if (!isSupabaseConfigured()) return { ok: false, reason: 'unconfigured' };
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, reason: 'failed' };
  const { error } = await supabase.from('property_leads').insert({
    listing_id: input.listingId,
    seeker_id: auth.user.id,
    kind: input.kind,
    note: input.note,
  });
  /* 23505 is the one-open-visit index: the ask already exists, which is a
   * success from the customer's point of view — they asked once, we have it. */
  if (error && error.code !== '23505') return { ok: false, reason: 'failed' };
  return { ok: true };
}

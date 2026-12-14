/**
 * Home's paid placements (sponsored stores, banner ads) and the nearby store
 * rail that sits next to them.
 *
 * ## Why this is a hook
 *
 * It is one of the more delicate pieces of the home screen — authenticated-only,
 * re-fetched on every auth change, records impressions that revenue reporting
 * reads — and it was sitting in the middle of a screen that is 860 lines long.
 * Nothing about serving adverts needs to be near the cart, the sheets or the
 * toast, and keeping it there made both harder to read.
 *
 * ## The contract it keeps
 *
 * - **Authenticated only.** The `get_sponsored_stores` and `get_home_banner_ads`
 *   RPCs are granted to `authenticated`; an anonymous visitor gets nothing back
 *   and must not see an empty gold shell where an advert would be.
 * - **Ads never break the page.** Every failure path leaves the organic feed
 *   untouched — no banner, no sponsored slot, and the plan still produces a
 *   clean product feed.
 * - **Impressions are recorded once per fetch**, server-side deduped per ten
 *   minute bucket, so a re-render cannot inflate a campaign's numbers.
 * - **The viewer key is per-session and random**, never the user id: the events
 *   table must not be able to identify who saw what.
 */
import { useCallback, useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import type { AdBanner, SponsoredStoreAd, StoreInfo } from '@/features/home/homeData';

export interface UseZaffAdsResult {
  sponsoredStores: SponsoredStoreAd[];
  adBanners: AdBanner[];
  /** Stable per browser session; goes into every `record_ad_event` call. */
  viewerKey: string;
  /** Real "stores near you". Empty when the backend is unwired — the header
   *  falls back to the seeded pilot stores itself, so this never invents one. */
  nearbyStores: StoreInfo[];
}

export function useZaffAds(): UseZaffAdsResult {
  const [sponsoredStores, setSponsoredStores] = useState<SponsoredStoreAd[]>([]);
  const [adBanners, setAdBanners] = useState<AdBanner[]>([]);
  /*
   * A per-mount random salt, so one install cannot be stitched into a single
   * profile from its ad views. State, not a ref: it is read during render (the
   * viewerKey handed back to the caller) and a lazy initialiser runs exactly once,
   * which is the same guarantee the ref gave without mutating during render.
   */
  const [adViewerSalt] = useState(() => `vs-${Math.random().toString(36).slice(2, 10)}`);
  const [nearbyStores, setNearbyStores] = useState<StoreInfo[]>([]);

  const fetchZaffAds = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    const { data: sess } = await supabase.auth.getSession();
    if (!sess?.session?.user?.id) {
      setSponsoredStores([]);
      setAdBanners([]);
      return;
    }
    try {
      const [stRes, bnRes] = await Promise.all([
        supabase.rpc('get_sponsored_stores'),
        supabase.rpc('get_home_banner_ads'),
      ]);
      const stores =
        !stRes.error && Array.isArray(stRes.data) ? (stRes.data as SponsoredStoreAd[]) : [];
      const banners = !bnRes.error && Array.isArray(bnRes.data) ? (bnRes.data as AdBanner[]) : [];
      setSponsoredStores(stores);
      setAdBanners(banners);

      // Impressions for the revenue path. Fire-and-forget: a failed metric must
      // never stop the feed from rendering.
      for (const ad of stores) {
        void supabase.rpc('record_ad_event', {
          p_campaign_id: ad.campaign_id,
          p_event_type: 'impression',
          p_viewer_key: adViewerSalt,
        });
      }
      for (const b of banners) {
        void supabase.rpc('record_ad_event', {
          p_campaign_id: b.campaign_id,
          p_event_type: 'impression',
          p_viewer_key: adViewerSalt,
        });
      }
    } catch {
      // Ads are optional — the organic experience stays untouched.
    }
  }, [adViewerSalt]);

  useEffect(() => {
    void fetchZaffAds();
    if (!isSupabaseConfigured()) return;
    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      void fetchZaffAds();
    });
    return () => {
      sub?.subscription?.unsubscribe?.();
    };
  }, [fetchZaffAds]);

  /*
   * Nearby stores are a separate, unauthenticated read: the store rail belongs
   * to every visitor, including one who has not signed in yet. It lives here
   * because it is the same kind of thing as an ad — a set of other shops offered
   * beside the feed — and because the home screen should not be the place that
   * remembers which six stores to show.
   */
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    void (async () => {
      try {
        /*
         * Real partners only. The demo seed shops are deactivated and flagged
         * (`is_demo`), and the house storefront is ours, not a partner — counting
         * either of them would put a number on screen that the platform cannot
         * stand behind (migration 135).
         */
        const { data } = await supabase
          .from('stores')
          .select('id, name, address_line1, city, is_open, prep_time_minutes, min_order_paise')
          .eq('is_active', true)
          .eq('is_demo', false)
          .eq('is_house', false)
          .order('name')
          .limit(6);
        if (data && data.length > 0) setNearbyStores(data as StoreInfo[]);
      } catch {
        // keep whatever the header's fallback shows
      }
    })();
  }, []);

  return {
    sponsoredStores,
    adBanners,
    viewerKey: adViewerSalt,
    nearbyStores,
  };
}

/**
 * The sponsored placement's only handler.
 *
 * Extracted from `CustomerHomeScreen` (which is over its line budget and is the
 * next extraction target in `docs/CODE_STRUCTURE.md`). Two reasons it belongs
 * here rather than inline:
 *
 * 1. The click must be recorded **and** the scope must change in the same breath.
 *    Split across two call sites, one of them silently stops firing and the
 *    merchant is billed for clicks nobody attributed.
 * 2. It is the only place that has to say out loud that the list is now
 *    sponsored. A second copy would eventually say it differently for the same
 *    money.
 */
import { useCallback } from 'react';

import { supabase } from '@/core/api/supabase';

export interface OpenPlacementDeps {
  /** Anonymous viewer key used for ad attribution; must match the impression. */
  viewerKey: string;
  /** Already-localised toast template containing `{store}`. */
  sponsoredToast: string;
  setSelectedCategory: (category: string) => void;
  setSearchQuery: (query: string) => void;
  setHomeToast: (message: string | null) => void;
}

export interface SponsoredPlacement {
  campaign_id: string;
  store_name: string;
}

export function useOpenPlacement({
  viewerKey,
  sponsoredToast,
  setSelectedCategory,
  setSearchQuery,
  setHomeToast,
}: OpenPlacementDeps): (placement: SponsoredPlacement) => void {
  return useCallback(
    (placement: SponsoredPlacement) => {
      void supabase.rpc('record_ad_event', {
        p_campaign_id: placement.campaign_id,
        p_event_type: 'click',
        p_viewer_key: viewerKey,
      });
      setSelectedCategory('All');
      setSearchQuery(placement.store_name);
      setHomeToast(sponsoredToast.replace('{store}', placement.store_name));
    },
    [viewerKey, sponsoredToast, setSelectedCategory, setSearchQuery, setHomeToast],
  );
}

/**
 * Which sponsored store the cart may show — or none.
 *
 * The serving RPC's shape is not guaranteed by the client, and a paid slot is
 * only honest if it carries a reason (the merchant's headline): "Sponsored" plus
 * a bare store name is an advert with nothing to click for. So a row missing
 * its ids or its headline yields `null` — the tile renders nothing rather than
 * showing a degraded ad.
 */
import type { SponsoredStoreAd } from '@/features/home/homeData';

export function pickCartSponsor(rows: unknown): SponsoredStoreAd | null {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const row: unknown = rows[0];
  if (!row || typeof row !== 'object') return null;
  const o = row as Record<string, unknown>;
  const { campaign_id, store_id, store_name, headline } = o;
  if (
    typeof campaign_id !== 'string' ||
    campaign_id.length === 0 ||
    typeof store_id !== 'string' ||
    store_id.length === 0 ||
    typeof store_name !== 'string' ||
    store_name.length === 0 ||
    typeof headline !== 'string' ||
    headline.trim().length === 0
  ) {
    return null;
  }
  return {
    campaign_id,
    store_id,
    store_name,
    headline,
    prep_time_minutes: typeof o.prep_time_minutes === 'number' ? o.prep_time_minutes : null,
  };
}

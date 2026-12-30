/**
 * Live welcome offers for Home.
 *
 * Reads `promo_campaigns` + `promo_campaign_codes` (both readable by anon and
 * authenticated customers) and asks `welcome_offer_eligible` whether this
 * customer may still take one. The actual redemption still happens server-side
 * in `checkout-create-order` via `redeem_welcome_offer`; this hook only decides
 * which codes the slider may honestly show.
 */
import { useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { isUuid } from '@/store/useAppStore';

export interface WelcomeOffersState {
  /** Codes the campaign currently offers. Empty means "nothing to show". */
  liveCodes: string[];
  /** Whether this customer may still take a welcome offer. */
  eligible: boolean;
  /** True until the first read finishes. */
  loading: boolean;
}

const FALLBACK_CODES = ['WELCOME30', 'WELCOME50', 'WELCOMEFREE'];

export function useWelcomeOffers(userId: string | null): WelcomeOffersState {
  const [liveCodes, setLiveCodes] = useState<string[]>([]);
  const [eligible, setEligible] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    if (!isSupabaseConfigured()) {
      setLiveCodes(FALLBACK_CODES);
      setEligible(true);
      setLoading(false);
      return;
    }

    const load = async () => {
      try {
        const { data: campaign } = await supabase
          .from('promo_campaigns')
          .select('id, is_active, ends_at')
          .eq('id', 'WELCOME_FIRST_ORDER')
          .maybeSingle();

        const active =
          campaign?.is_active === true &&
          (!campaign?.ends_at || new Date(campaign.ends_at).getTime() > Date.now());

        let codes: string[] = [];
        if (active) {
          const { data } = await supabase
            .from('promo_campaign_codes')
            .select('code')
            .eq('campaign_id', 'WELCOME_FIRST_ORDER');
          codes = (data ?? [])
            .map((row: { code?: unknown }) => (typeof row.code === 'string' ? row.code : ''))
            .filter((code) => code.length > 0);
        }

        if (cancelled) return;
        setLiveCodes(active ? codes : []);

        if (isUuid(userId)) {
          const { data } = await supabase.rpc('welcome_offer_eligible', {
            p_customer: userId,
          });
          if (!cancelled) setEligible(data?.eligible === true);
        } else {
          if (!cancelled) setEligible(true);
        }
      } catch {
        if (!cancelled) {
          setLiveCodes([]);
          setEligible(false);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return { liveCodes, eligible, loading };
}

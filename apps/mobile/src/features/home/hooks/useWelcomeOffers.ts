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
import { WELCOME_BANNERS, WELCOME_OFFERS, type WelcomeOfferSlide } from '@/components/welcomeOffersConfig';
import { buildWelcomeOfferData } from '../logic/welcomeOffers';

export interface WelcomeOffersState {
  /** Codes the campaign currently offers. Empty means "nothing to show". */
  liveCodes: string[];
  /** Whether this customer may still take a welcome offer. */
  eligible: boolean;
  /** True until the first read finishes. */
  loading: boolean;
  /** Live offer slides, with DB discount/threshold/benefit and shipped artwork. */
  offers: WelcomeOfferSlide[];
}

const FALLBACK_CODES = ['WELCOME30', 'WELCOME50', 'WELCOMEFREE'];

export function useWelcomeOffers(userId: string | null): WelcomeOffersState {
  const [liveCodes, setLiveCodes] = useState<string[]>([]);
  const [eligible, setEligible] = useState(false);
  const [loading, setLoading] = useState(true);
  const [offers, setOffers] = useState<WelcomeOfferSlide[]>([]);

  useEffect(() => {
    let cancelled = false;

    if (!isSupabaseConfigured()) {
      setLiveCodes(FALLBACK_CODES);
      setEligible(true);
      setOffers([...WELCOME_OFFERS]);
      setLoading(false);
      return;
    }

    const load = async () => {
      try {
        const { data: rows, error } = await supabase.rpc('get_welcome_offers');
        if (error) throw error;

        if (cancelled) return;

        const list = Array.isArray(rows) ? rows : [];
        const campaignActive =
          list.length === 0 ? true : list[0]?.campaign_active !== false;

        const data = campaignActive
          ? buildWelcomeOfferData(list as any)
          : [];
        const slides: WelcomeOfferSlide[] = data.map((offer) => ({
          ...offer,
          bannerImage:
            WELCOME_BANNERS[offer.id] ??
            WELCOME_BANNERS[offer.code as keyof typeof WELCOME_BANNERS] ??
            0,
        }));

        const finalSlides = slides.length > 0 ? slides : campaignActive ? [...WELCOME_OFFERS] : [];
        setOffers(finalSlides);
        setLiveCodes(finalSlides.map((slide) => slide.code));

        if (isUuid(userId)) {
          const { data: elig } = await supabase.rpc('welcome_offer_eligible', {
            p_customer: userId,
          });
          if (!cancelled) setEligible(elig?.eligible === true);
        } else {
          if (!cancelled) setEligible(true);
        }
      } catch {
        if (!cancelled) {
          // A failed or unavailable read must not blank the slider: keep the
          // shipped artwork and its values instead. Hiding is reserved for an
          // inactive campaign, which the RPC reports via campaign_active.
          setLiveCodes(FALLBACK_CODES);
          setEligible(true);
          setOffers([...WELCOME_OFFERS]);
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

  return { liveCodes, eligible, loading, offers };
}
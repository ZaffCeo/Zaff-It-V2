/**
 * The cart's paid placement — new inventory for Zaff Ads.
 *
 * Until now the highest-intent screen in the app (the basket, one tap from
 * paying) carried no sponsored slot: merchants could only buy home and search.
 * This shows a single sponsored store here, reusing the same serving RPC and the
 * same honest "Sponsored · reason" block as home, so an advert never masquerades
 * as an editorial pick.
 *
 * It is self-contained on purpose: it fetches its own placement and records its
 * own impression/click, so the budgeted checkout screen needs no new props.
 * Guests and unconfigured builds render nothing — ads are an authenticated,
 * best-effort concern and must never block the basket.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { SponsoredBreak } from '@/features/home/components/FeedSlots';
import type { SponsoredStoreAd } from '@/features/home/homeData';
import type { CustomerStackParamList } from '@/navigation/types';
import { useAppStore } from '@/store/useAppStore';
import { pickCartSponsor } from './pickSponsor';

export const CartSponsoredTile: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const userId = useAppStore((s) => s.userId);
  const [viewerKey] = useState(() => `vs-${Math.random().toString(36).slice(2, 10)}`);
  const [ad, setAd] = useState<SponsoredStoreAd | null>(null);

  useEffect(() => {
    let alive = true;
    if (!userId || !isSupabaseConfigured()) return;
    void (async () => {
      const { data, error } = await supabase.rpc('get_sponsored_stores');
      if (!alive || error) return;
      const first = pickCartSponsor(data);
      if (!alive || !first) return;
      setAd(first);
      void supabase.rpc('record_ad_event', {
        p_campaign_id: first.campaign_id,
        p_event_type: 'impression',
        p_viewer_key: viewerKey,
      });
    })();
    return () => {
      alive = false;
    };
  }, [userId, viewerKey]);

  const open = useCallback(() => {
    if (!ad) return;
    void supabase.rpc('record_ad_event', {
      p_campaign_id: ad.campaign_id,
      p_event_type: 'click',
      p_viewer_key: viewerKey,
    });
    navigation.navigate('StoreDetail', { storeId: ad.store_id, storeName: ad.store_name });
  }, [ad, navigation, viewerKey]);

  if (!ad) return null;
  return <SponsoredBreak storeName={ad.store_name} pitch={ad.headline} onPress={open} />;
};

/**
 * The live half of the funnel card.
 *
 * One RPC (`admin_funnel_daily`, migration 250) and the window the card claims to
 * show, in one place, so the title "last 7 days" and the query cannot drift apart.
 * The RPC is admin-gated in Postgres; a non-admin session gets an error, which lands
 * in `error` and draws as a sentence rather than as a zeroed funnel.
 */
import { useCallback } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';
import { useScreenLoad } from '@/shared/hooks/useScreenLoad';
import { buildFunnel, parseFunnelRows, type FunnelModel } from '@/features/admin/funnel';

export const FUNNEL_WINDOW_DAYS = 7;

export type ProductFunnelFeed = {
  model: FunnelModel;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
};

export function useProductFunnel(): ProductFunnelFeed {
  const feed = useScreenLoad<FunnelModel>({
    initial: buildFunnel([]),
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) throw new Error(OFFLINE_MESSAGE);
      const { data, error } = await supabase.rpc('admin_funnel_daily', {
        p_days: FUNNEL_WINDOW_DAYS,
      });
      if (error) throw new Error(error.message);
      return buildFunnel(parseFunnelRows(data));
    }, []),
  });

  return { model: feed.data, loading: feed.loading, error: feed.error, reload: feed.reload };
}

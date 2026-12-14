/**
 * Live COD blocks: who is paused from cash-on-delivery right now, and the lift.
 *
 * `set_cod_restriction()` writes `cod_restricted_until` into `shield_risk_profiles`;
 * `lift_cod_restriction()` clears it. The first runs from the risk engine, the second
 * runs from nowhere — until this hook. Both are admin-only server-side, so the read is
 * a filtered table query under RLS and the write is the RPC.
 *
 * The filter is on the timestamp, not on a status column, because that is what the
 * schema has: a block is live exactly while `cod_restricted_until > now()`. The same
 * rule is applied again in `parseCodBlocks` — once in SQL so the list is small, once in
 * the parser so the rule is testable and so a clock skew between phone and database
 * cannot put an expired row on the screen.
 */
import { useCallback, useState } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';
import { useScreenLoad } from '@/shared/hooks/useScreenLoad';
import { parseCodBlocks, type CodBlock } from '@/features/admin/codBlocks';

const QUEUE_LIMIT = 50;

export type CodBlockFeed = {
  blocks: CodBlock[];
  loading: boolean;
  error: string | null;
  actionError: string | null;
  /** Customer id currently being lifted. */
  busyId: string | null;
  reload: () => Promise<void>;
  lift: (block: CodBlock) => Promise<boolean>;
};

export function useCodBlocks(): CodBlockFeed {
  const [busyId, setBusyId] = useState<string | null>(null);

  const feed = useScreenLoad<CodBlock[]>({
    initial: [],
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) throw new Error(OFFLINE_MESSAGE);

      const { data, error } = await supabase
        .from('shield_risk_profiles')
        .select('subject_id, band, score, cod_restricted_until, restriction_reason, updated_at')
        .eq('subject_type', 'customer')
        .gt('cod_restricted_until', new Date().toISOString())
        .order('cod_restricted_until', { ascending: true })
        .limit(QUEUE_LIMIT);
      if (error) throw new Error(error.message);

      const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
      if (rows.length === 0) return [];

      const ids = rows
        .map((r) => r['subject_id'])
        .filter((id): id is string => typeof id === 'string');
      const names: Record<string, string | null> = {};
      if (ids.length > 0) {
        const { data: people } = await supabase
          .from('profiles')
          .select('id, full_name, phone')
          .in('id', ids);
        for (const p of (people ?? []) as Array<{
          id: string;
          full_name: string | null;
          phone: string | null;
        }>) {
          names[p.id] = p.full_name ?? p.phone ?? null;
        }
      }

      return parseCodBlocks(rows, names);
    }, []),
  });

  const lift = useCallback(
    async (block: CodBlock): Promise<boolean> => {
      setBusyId(block.customerId);
      try {
        const result = await feed.run(async () => {
          const { error } = await supabase.rpc('lift_cod_restriction', {
            p_customer_id: block.customerId,
            p_reason: 'Lifted from COD Vault after support review',
          });
          if (error) throw new Error(error.message);
        });
        if (result.ok) await feed.reload();
        return result.ok;
      } finally {
        setBusyId(null);
      }
    },
    [feed],
  );

  return {
    blocks: feed.data,
    loading: feed.loading,
    error: feed.error,
    actionError: feed.actionError,
    busyId,
    reload: feed.reload,
    lift,
  };
}

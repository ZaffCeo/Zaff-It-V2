/**
 * The live half of the COD shortfall queue.
 *
 * Reads `shield_cod_collections` rows at `status = 'shortfall'` (RLS already scopes
 * them to the rider, the store's merchant or an admin), then fetches the order numbers
 * in a second query rather than embedding `orders ( … )`.
 *
 * ## Why two queries and not one embed
 *
 * PostgREST embeds depend on a relationship name and on the *reader* being able to
 * select the embedded table, and a failed embed fails the whole read with a message
 * about relationships rather than about permissions. A shortfall list is the only
 * place an operator can clear a block, so it must not be the thing an embed breaks.
 * Two small queries and a map is boring and cannot fail that way.
 *
 * Writes go through `resolve_cod_shortfall()`, which re-checks `is_admin()`, validates
 * that the resolution is one of the two allowed values, and is idempotent on a row
 * already reconciled.
 */
import { useCallback, useState } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';
import { useScreenLoad } from '@/shared/hooks/useScreenLoad';
import {
  isResolution,
  parseShortfalls,
  type CodShortfall,
  type ShortfallResolution,
} from '@/features/admin/codShortfalls';

/** A shortfall queue deeper than this is an ops problem, not a scroll problem. */
const QUEUE_LIMIT = 50;

export type CodShortfallFeed = {
  shortfalls: CodShortfall[];
  loading: boolean;
  error: string | null;
  actionError: string | null;
  /** Order id currently being resolved. */
  busyId: string | null;
  reload: () => Promise<void>;
  /** Waive or record as recovered. Returns true when the server accepted it. */
  resolve: (shortfall: CodShortfall, resolution: ShortfallResolution) => Promise<boolean>;
};

export function useCodShortfalls(): CodShortfallFeed {
  const [busyId, setBusyId] = useState<string | null>(null);

  const feed = useScreenLoad<CodShortfall[]>({
    initial: [],
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) throw new Error(OFFLINE_MESSAGE);

      const { data, error } = await supabase
        .from('shield_cod_collections')
        .select(
          'order_id, rider_id, expected_paise, collected_paise, shortfall_reason, collected_at',
        )
        .eq('status', 'shortfall')
        .order('collected_at', { ascending: true })
        .limit(QUEUE_LIMIT);
      if (error) throw new Error(error.message);

      const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
      if (rows.length === 0) return [];

      const ids = rows
        .map((r) => r['order_id'])
        .filter((id): id is string => typeof id === 'string');
      const orderNumbers: Record<string, string | null> = {};
      if (ids.length > 0) {
        const { data: orders } = await supabase
          .from('orders')
          .select('id, order_number')
          .in('id', ids);
        for (const o of (orders ?? []) as Array<{ id: string; order_number: string | null }>) {
          orderNumbers[o.id] = o.order_number;
        }
      }

      /* Who is short matters as much as how much: an operator settles this with a
       * person, not an order id. A failed name read is not fatal — the row still has
       * the id to fall back to. */
      const riderIds = Array.from(
        new Set(
          rows.map((r) => r['rider_id']).filter((id): id is string => typeof id === 'string'),
        ),
      );
      const names: Record<string, string | null> = {};
      if (riderIds.length > 0) {
        const { data: people } = await supabase
          .from('profiles')
          .select('id, full_name, phone')
          .in('id', riderIds);
        for (const p of (people ?? []) as Array<{
          id: string;
          full_name: string | null;
          phone: string | null;
        }>) {
          names[p.id] = p.full_name ?? p.phone ?? null;
        }
      }

      return parseShortfalls(rows, orderNumbers, names);
    }, []),
  });

  const resolve = useCallback(
    async (shortfall: CodShortfall, resolution: ShortfallResolution): Promise<boolean> => {
      /* The value is checked here as well as in the RPC because this hook is the only
       * caller: an invalid resolution would come from a typo in this file, and the
       * server's error text (`Resolution must be waived or recovered`) is not something
       * an operator can act on. */
      if (!isResolution(resolution)) return false;

      setBusyId(shortfall.orderId);
      try {
        const result = await feed.run(async () => {
          const { error } = await supabase.rpc('resolve_cod_shortfall', {
            p_order_id: shortfall.orderId,
            p_resolution: resolution,
            p_note: `Resolved from COD Vault (${resolution})`,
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
    shortfalls: feed.data,
    loading: feed.loading,
    error: feed.error,
    actionError: feed.actionError,
    busyId,
    reload: feed.reload,
    resolve,
  };
}

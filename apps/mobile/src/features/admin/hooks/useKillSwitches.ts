/**
 * Reads the switch state for a zone and flips one.
 *
 * The reads go through `zone_feature_flags_for()` (126: scope + note) because the
 * table itself is deny-all — an operator sees the same rows an admin RPC exposes,
 * nothing more. The write goes through the `admin-set-feature-flag` endpoint, which
 * is the only path granted the service role; this hook never writes a table.
 *
 * `clearFeatureFlagCache` after a successful flip exists because the same device can
 * be signed in as an operator and shop on the same account: the customer-side flag
 * cache is per session, and an operator who just switched COD off should not have to
 * restart the app to see the customer experience agree.
 *
 * State is written only from promise callbacks — never synchronously inside the
 * effect — so a mount renders once, and a response for a zone the operator has
 * already left is dropped rather than displayed.
 */
import { useCallback, useEffect, useState } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { clearFeatureFlagCache } from '@/shared/hooks/useFeatureFlags';

import type { FlagRow, KillSwitchFlag, SwitchChoice } from '../killSwitches';

type ReadResult = { rows: FlagRow[] | null };

export interface KillSwitchFeed {
  rows: FlagRow[];
  load: 'idle' | 'loading' | 'error';
  /** Flag currently being written, so only its own row shows a busy state. */
  saving: KillSwitchFlag | null;
  /** Last failure sentence, cleared on the next successful write. */
  error: string | null;
  refresh: () => Promise<void>;
  setChoice: (flag: KillSwitchFlag, choice: SwitchChoice, note?: string) => Promise<boolean>;
}

const readRows = async (zoneId: string | null): Promise<ReadResult> => {
  if (!isSupabaseConfigured()) return { rows: [] };
  try {
    const { data, error } = await supabase.rpc('zone_feature_flags_for', { p_zone_id: zoneId });
    /* null means "the read failed", which is not the same as "no rows" — an
     * operator about to switch a payment method off must not be looking at a screen
     * that guessed. */
    if (error !== null) return { rows: null };
    return { rows: (data ?? []) as unknown as FlagRow[] };
  } catch {
    return { rows: null };
  }
};

export function useKillSwitches(zoneId: string | null): KillSwitchFeed {
  const [rows, setRows] = useState<FlagRow[]>([]);
  const [load, setLoad] = useState<'idle' | 'loading' | 'error'>('loading');
  const [saving, setSaving] = useState<KillSwitchFlag | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void readRows(zoneId).then((result) => {
      if (cancelled) return;
      if (result.rows === null) {
        setLoad('error');
        return;
      }
      setRows(result.rows);
      setLoad('idle');
    });
    return () => {
      cancelled = true;
    };
  }, [zoneId]);

  const refresh = useCallback(async (): Promise<void> => {
    const result = await readRows(zoneId);
    if (result.rows === null) {
      setLoad('error');
      return;
    }
    setRows(result.rows);
    setLoad('idle');
  }, [zoneId]);

  const setChoice = useCallback(
    async (flag: KillSwitchFlag, choice: SwitchChoice, note?: string): Promise<boolean> => {
      setSaving(flag);
      setError(null);
      try {
        /* `enabled: null` clears the zone row (inherit). The endpoint decides, the
         * database enforces, and the audit trigger records either way. */
        const { data, error: invokeError } = await supabase.functions.invoke(
          'admin-set-feature-flag',
          {
            body: {
              flag,
              enabled: choice === 'inherit' ? null : choice === 'on',
              zoneId,
              note: note?.trim() ? note.trim() : undefined,
            },
          },
        );
        if (invokeError !== null || (data as { ok?: boolean } | null)?.ok !== true) {
          setError(invokeError?.message ?? 'The switch was not changed.');
          return false;
        }
        clearFeatureFlagCache();
        await refresh();
        return true;
      } catch (thrown) {
        setError(thrown instanceof Error ? thrown.message : 'The switch was not changed.');
        return false;
      } finally {
        setSaving(null);
      }
    },
    [refresh, zoneId],
  );

  return { rows, load, saving, error, refresh, setChoice };
}

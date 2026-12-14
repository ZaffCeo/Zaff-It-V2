/**
 * Zone feature flags — the client half of the kill switch.
 *
 * ## The problem this closes
 *
 * `125_zone_feature_flags.sql` exists so that a broken feature can be turned off
 * in sixty seconds without an app-store build. The table, the reader
 * (`is_feature_enabled`), the zone reader and the writer were all deployed — and
 * **nothing in the app ever read a flag**. A switch nobody consults is a comment:
 * flipping it changed nothing, so the launch lever the migration was written for
 * did not exist.
 *
 * ## Absence means on, and so does a failure
 *
 * The migration is explicit that a missing row must not disable anything, and the
 * same reasoning applies one level up: if the read fails (function not deployed in
 * this environment, offline, a 500), the app must behave exactly as it does today
 * rather than hide a payment method or a feature because a network call failed.
 * So every path here returns `true` unless the database says `false`.
 *
 * ## Why one call per flag
 *
 * `zone_feature_flags_for(zone)` returns the zone rows AND the platform rows for
 * the same flag without saying which is which, so a client that resolved
 * precedence itself would be guessing — and the migration's stated rule is zone
 * overrides global. `is_feature_enabled(flag, zone)` applies that rule inside SQL.
 * Four small calls once per session is a fair price for not re-implementing it.
 */
import { supabase, isSupabaseConfigured } from '@/core/api/supabase';

import { ALL_FLAGS, type FlagMap } from './flagNames';

export { ALL_FLAGS, FLAGS, FLAGS_ON, isOn } from './flagNames';
export type { FeatureFlag, FlagMap } from './flagNames';

/**
 * Reads every known flag for a zone, in parallel.
 *
 * Never throws. A rejected call leaves that flag out of the map, which reads as
 * on — the same outcome as a missing row.
 */
export async function fetchFlags(zoneId: string | null): Promise<FlagMap> {
  if (!isSupabaseConfigured()) return {};
  const results = await Promise.all(
    ALL_FLAGS.map(async (flag) => {
      try {
        const { data, error } = await supabase.rpc('is_feature_enabled', {
          p_flag: flag,
          p_zone_id: zoneId,
        });
        if (error) return null;
        return [flag, data === true] as const;
      } catch {
        return null;
      }
    }),
  );
  const map: Record<string, boolean> = {};
  for (const entry of results) {
    if (entry !== null) map[entry[0]] = entry[1];
  }
  return map as FlagMap;
}

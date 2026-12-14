/**
 * Loads the zone's feature flags once per app session.
 *
 * ## Why a module-level cache
 *
 * Flags answer "may I show this here?" and are asked by several screens during a
 * single visit (cart, checkout, home rails). Re-reading them per mount would be
 * four RPCs per screen for a value that changes when an operator flips a switch,
 * not when a customer taps. One read per session, refreshed when the zone changes,
 * is the right granularity for a kill switch — the alternative (polling) buys a
 * faster reaction to a switch that already takes a human to flip.
 *
 * ## Failure is not a switch
 *
 * Every failure path leaves the map empty, which `isOn()` reads as "on". A feature
 * must never disappear because a network call failed; only the database saying
 * `false` may hide it.
 */
import { useEffect, useState } from 'react';

import { fetchFlags } from '@/core/flags/featureFlags';
import { FLAGS_ON, isOn, type FeatureFlag, type FlagMap } from '@/core/flags/flagNames';
import { useAppStore } from '@/store/useAppStore';

/** Session cache, keyed by zone so a zone change re-reads. */
const cache = new Map<string, FlagMap>();
const inFlight = new Map<string, Promise<FlagMap>>();

function load(zoneKey: string, zoneId: string | null): Promise<FlagMap> {
  const ready = cache.get(zoneKey);
  if (ready) return Promise.resolve(ready);
  const running = inFlight.get(zoneKey);
  if (running) return running;
  const promise = fetchFlags(zoneId)
    .catch((): FlagMap => FLAGS_ON)
    .then((map) => {
      cache.set(zoneKey, map);
      inFlight.delete(zoneKey);
      return map;
    });
  inFlight.set(zoneKey, promise);
  return promise;
}

/**
 * Drops the cache.
 *
 * The one caller is the admin console: after an operator flips a switch, the device
 * they are holding may also be signed in as a customer, and it should agree with
 * what they just did rather than with a read from before. Customers never call it —
 * for them a flip arrives on the next cold start, which is the intended reach.
 */
export function clearFeatureFlagCache(): void {
  cache.clear();
  inFlight.clear();
}

export type FeatureFlagsFeed = {
  /** Switch state. Everything on until the read lands. */
  isEnabled: (flag: FeatureFlag) => boolean;
  /** True while the first read for this zone is in flight. */
  loading: boolean;
};

export function useFeatureFlags(): FeatureFlagsFeed {
  const zone = useAppStore((s) => s.zone);
  const zoneId = zone?.id ?? null;
  const zoneKey = zoneId ?? 'platform';

  /*
   * The cache IS the state. Reading it during render means a resolved read is
   * visible without an effect that copies it into `useState` — that copy is the
   * `set-state-in-effect` shape the hooks rule (rightly) rejects, and it also made
   * the first render after a load show stale flags for one frame.
   *
   * `tick` only exists to re-render once a read resolves.
   */
  const [, setTick] = useState(0);
  const flags = cache.get(zoneKey) ?? FLAGS_ON;
  const loading = !cache.has(zoneKey);

  useEffect(() => {
    if (cache.has(zoneKey)) return;
    let alive = true;
    void load(zoneKey, zoneId).then(() => {
      if (alive) setTick((n) => n + 1);
    });
    return () => {
      alive = false;
    };
  }, [zoneId, zoneKey]);

  return { isEnabled: (flag: FeatureFlag) => isOn(flags, flag), loading };
}

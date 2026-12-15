/**
 * `useRiderTrack` — the customer's dot, at the cheapest cadence that is honest.
 *
 * One RPC per poll (`get_order_rider_track`, 157) and nothing else: the rider,
 * the shop, the drop point and both statuses arrive in one small JSON object, so
 * the map costs one request rather than three joins from the client.
 *
 * ## The three rules this hook exists to keep
 *
 *   - **Stop when the order stops.** `pollIntervalMs` returns 0 for delivered and
 *     cancelled orders; the timer is cleared and no further request is made. A
 *     tracking screen left open on a delivered order must not bill anything.
 *   - **Stop when nobody is looking.** Background/foreground is watched through
 *     `AppState`. A phone in a pocket polls nothing; a wake-up takes one
 *     immediate fix so the customer never sees a blank map on return.
 *   - **Back off, do not hammer.** A failing endpoint doubles the interval up to
 *     two minutes (`backoffIntervalMs`), and any success resets it.
 *
 * The last good track is kept when a poll fails — a two-minute-old dot beats an
 * empty card, and the card already labels staleness.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import {
  backoffIntervalMs,
  isStale,
  parseOrderTrack,
  pollIntervalMs,
  type OrderTrack,
} from './riderTrack.ts';

export interface RiderTrackState {
  track: OrderTrack | null;
  /** True when the last ping is older than `TRACK_STALE_SECONDS`. */
  stale: boolean;
  /** True only between the first request and its answer. */
  loading: boolean;
}

const EMPTY: RiderTrackState = { track: null, stale: false, loading: false };

/**
 * `enabled` is the screen's focus state. A tracking card that keeps polling while
 * the customer is on another tab is a request every 15 s for a map nobody can
 * see — the same "stop when nobody is looking" rule as `AppState`, one level up.
 */
export function useRiderTrack(
  orderId: string | null,
  orderStatus: string,
  enabled = true,
): RiderTrackState {
  const [track, setTrack] = useState<OrderTrack | null>(null);
  const [fetchedAt, setFetchedAt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [staleNow, setStaleNow] = useState(false);

  const mounted = useRef(true);
  const busy = useRef(false);
  const failures = useRef(0);
  /** Last successful payload, so a failed poll can keep drawing the old dot. */
  const lastGood = useRef<{ track: OrderTrack; at: number } | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const poll = useCallback(async () => {
    if (orderId === null || busy.current || !isSupabaseConfigured()) return;
    busy.current = true;
    setLoading(lastGood.current === null);
    try {
      const { data, error } = await supabase.rpc('get_order_rider_track', { p_order_id: orderId });
      if (!mounted.current) return;
      if (error) {
        failures.current += 1;
        return;
      }
      const parsed = parseOrderTrack(data);
      if (parsed === null) {
        /* `null` is a real answer: not this customer's order, or no such order.
         * Keep whatever is on screen; do not overwrite a good dot with nothing. */
        failures.current = 0;
        return;
      }
      failures.current = 0;
      lastGood.current = { track: parsed, at: Date.now() };
      setTrack(parsed);
      setFetchedAt(Date.now());
    } catch {
      failures.current += 1;
    } finally {
      busy.current = false;
      if (mounted.current) setLoading(false);
    }
  }, [orderId]);

  const baseInterval = pollIntervalMs(orderStatus);

  useEffect(() => {
    if (!enabled) return;
    if (orderId === null || baseInterval === 0) {
      /* Terminal order: drop the timer and the dot with it. */
      setTrack(null);
      setFetchedAt(0);
      lastGood.current = null;
      failures.current = 0;
      return;
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const schedule = (immediate: boolean) => {
      if (cancelled) return;
      const delay = immediate ? 0 : backoffIntervalMs(baseInterval, failures.current);
      timer = setTimeout(async () => {
        await poll();
        schedule(false);
      }, delay);
    };

    const start = () => {
      if (cancelled || AppState.currentState !== 'active') return;
      if (timer === null) schedule(true);
    };
    const stop = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    start();
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') {
        start();
      } else {
        stop();
      }
    });

    return () => {
      cancelled = true;
      stop();
      sub.remove();
    };
  }, [orderId, baseInterval, poll, enabled]);

  /*
   * Staleness is a clock, not an event: a dot that stops moving must go from
   * "live" to "paused" without waiting for the next poll to notice. Re-checked
   * every 15 s only while a track is on screen (the same beat as a poll, so this
   * adds no requests).
   */
  useEffect(() => {
    if (track === null) {
      setStaleNow(false);
      return;
    }
    const check = () =>
      setStaleNow(
        isStale(track.rider?.ageSeconds ?? Number.POSITIVE_INFINITY, fetchedAt, Date.now()),
      );
    check();
    const timer = setInterval(check, 15_000);
    return () => clearInterval(timer);
  }, [track, fetchedAt]);

  if (track === null) return EMPTY;
  return { track, stale: staleNow, loading };
}

export default useRiderTrack;

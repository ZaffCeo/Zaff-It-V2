/**
 * The funnel's server end: `product_events` (migration 249).
 *
 * Batched, not one request per tap: a 3G customer pays for every round trip twice,
 * in data and in battery. Fire-and-forget, not retried: `createEventBatcher`
 * counts a failed send and moves on, so an offline phone loses a batch instead of
 * growing a queue.
 *
 * Events recorded before this is installed (`app_open` runs at module scope) are
 * replayed from the buffer, otherwise the one event that is always first on any
 * dashboard would be the one that never arrives.
 */
import { Platform } from 'react-native';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';

import { bufferedEvents, setAnalyticsSink } from './analytics.ts';
import { createEventBatcher } from './batcher.ts';
import type { AnalyticsEvent } from './events.ts';

const FLUSH_MS = 15_000;

function rowsFor(events: readonly AnalyticsEvent[], build: string | null) {
  return events.map((event) => ({
    name: event.name,
    payload: event.payload,
    occurred_at: new Date(event.at).toISOString(),
    platform: Platform.OS,
    build,
  }));
}

/** Install the relay; returns an uninstall function (tests, consent toggle). */
export function installAnalyticsRelay(build: string | null = null): () => void {
  if (!isSupabaseConfigured()) return () => {};

  const batcher = createEventBatcher(async (events) => {
    await supabase.from('product_events').insert(rowsFor(events, build));
  });

  for (const event of bufferedEvents()) batcher.add(event);
  setAnalyticsSink((event) => batcher.add(event));

  const timer = setInterval(() => void batcher.flush(), FLUSH_MS);
  return () => {
    clearInterval(timer);
    setAnalyticsSink(null);
    void batcher.flush();
  };
}

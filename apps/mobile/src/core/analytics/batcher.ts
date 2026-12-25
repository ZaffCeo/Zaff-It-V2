/**
 * Collect events and hand them over in batches.
 *
 * Kept apart from the sink so the batching rules can be pinned without a timer or
 * a network: one failed send drops its batch and counts it, because a queue that
 * grows on a phone that has been offline for an hour is memory the customer paid
 * for. `track()` already swallows its own errors; a sink must not escape either.
 */
import type { AnalyticsEvent } from './events.ts';

export interface EventBatcher {
  add: (event: AnalyticsEvent) => void;
  /** Sends whatever is queued. Concurrent callers share one in-flight send. */
  flush: () => Promise<void>;
  pending: () => number;
  dropped: () => number;
}

export function createEventBatcher(
  send: (events: readonly AnalyticsEvent[]) => Promise<unknown>,
  size = 20,
): EventBatcher {
  let queue: AnalyticsEvent[] = [];
  let dropped = 0;
  let inFlight: Promise<void> | null = null;

  const flush = async (): Promise<void> => {
    if (inFlight) return inFlight;
    if (queue.length === 0) return;
    const batch = queue;
    queue = [];
    inFlight = (async () => {
      try {
        await send(batch);
      } catch {
        dropped += batch.length;
      } finally {
        inFlight = null;
      }
    })();
    return inFlight;
  };

  return {
    add: (event) => {
      queue.push(event);
      if (queue.length >= size) void flush();
    },
    flush,
    pending: () => queue.length,
    dropped: () => dropped,
  };
}

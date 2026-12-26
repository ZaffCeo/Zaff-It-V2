/**
 * The tracking seam.
 *
 * Same shape as `core/logging`: one function to call, one hook to swap the destination,
 * and no transport of its own. An app that pretends to send events while dropping them
 * is worse than an app that admits it has none — so the destination is explicit: the
 * app's own `product_events` table (migration 249), installed by `relaySink.ts`. A
 * hosted dashboard (Umami was the standing candidate) can replace that sink without a
 * single call site changing.
 *
 * What it does, and why that is already worth shipping:
 *
 *   - **Record.** Every event is appended to a bounded in-memory buffer, which is also
 *     what makes the boot event (`track('app_open')` at module scope, before the sink
 *     exists) uploadable: `relaySink` replays the buffer when it installs.
 *   - **Refuse to leak.** `query` and payload strings pass through `redactPhone`, so a
 *     customer who searches a phone number does not put it in an analytics table.
 *   - **Stay off when asked.** `setAnalyticsEnabled(false)` stops collection at the
 *     source, which is what a settings toggle or a consent decision needs.
 *   - **Never throw, never block.** Analytics failing is not the app failing.
 */

import { redactPhone } from '../logging/logger.ts';
import { EVENT_NAMES, type AnalyticsEvent, type EventName, type EventPayloads } from './events.ts';

export type AnalyticsSink = (event: AnalyticsEvent) => void;

/** Buffer size. Enough to hold a session's worth; small enough to be free. */
export const BUFFER_LIMIT = 200;

type Stored = AnalyticsEvent;

const buffer: Stored[] = [];
let sink: AnalyticsSink | null = null;
let enabled = true;
let dropped = 0;

/** Swap the destination. `null` keeps buffering only. */
export function setAnalyticsSink(next: AnalyticsSink | null): void {
  sink = next;
}

/** Consent / settings. Turning this off empties the buffer as well as pausing it. */
export function setAnalyticsEnabled(next: boolean): void {
  enabled = next;
  if (!next) buffer.length = 0;
}

export function isAnalyticsEnabled(): boolean {
  return enabled;
}

/** Events currently held in memory. Read by tests and by `relaySink`'s install replay. */
export function bufferedEvents(): readonly AnalyticsEvent[] {
  return buffer;
}

/** How many events fell off the end of the buffer. A silent drop is a lie worth counting. */
export function droppedEventCount(): number {
  return dropped;
}

/** Reset for tests; not called anywhere in the app. */
export function resetAnalyticsForTests(): void {
  buffer.length = 0;
  sink = null;
  enabled = true;
  dropped = 0;
}

function scrub(payload: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    clean[key] = typeof value === 'string' ? redactPhone(value) : value;
  }
  return clean;
}

/**
 * Record one event.
 *
 * Typed so a call site cannot invent a name or forget a field — the payload type is the
 * schema, and there is no runtime validator to keep in sync with it.
 */
export function track<K extends EventName>(name: K, payload: EventPayloads[K]): void {
  if (!enabled) return;
  if (!EVENT_NAMES.includes(name)) return;
  try {
    const event = {
      name,
      payload: scrub(payload as Record<string, unknown>) as EventPayloads[K],
      at: Date.now(),
    } as AnalyticsEvent;
    buffer.push(event);
    if (buffer.length > BUFFER_LIMIT) {
      buffer.shift();
      dropped += 1;
    }
    sink?.(event);
  } catch {
    // A tracker that throws on a screen is a crash the customer caused by scrolling.
  }
}

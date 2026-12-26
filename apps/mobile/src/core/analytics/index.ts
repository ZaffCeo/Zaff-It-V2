/**
 * Public door for product analytics.
 *
 * Call sites import from here, never from `./analytics` or `./events`, so the internals
 * (buffer, sink, redaction) can change without a screen noticing.
 */
export {
  BUFFER_LIMIT,
  track,
  setAnalyticsSink,
  setAnalyticsEnabled,
  isAnalyticsEnabled,
  bufferedEvents,
  droppedEventCount,
  resetAnalyticsForTests,
} from './analytics.ts';
export { EVENT_NAMES } from './events.ts';
export type { EventName, EventPayloads, AnalyticsEvent } from './events.ts';
export type { AnalyticsSink } from './analytics.ts';
export {
  trackAddToCart,
  trackCheckoutStarted,
  trackOrderPlaced,
  trackPaymentFailed,
  trackProductView,
  trackSearch,
} from './productEvents.ts';

/**
 * Observability (audit P0-5).
 *
 * Before this file the app reported nothing: a crash on a device, a failing
 * edge function or a payment that never completed was invisible unless a user
 * called the founder. This is a zero-dependency Sentry reporter — the DSN is a
 * *public* key by design, so the client can POST to Sentry's store endpoint
 * directly. That keeps web and native on one code path and avoids adding a
 * native SDK (and a prebuild) only to ship an event six times.
 *
 * Behaviour:
 *   - `EXPO_PUBLIC_SENTRY_DSN` unset  → events stay in memory and print in dev.
 *     Nothing is sent anywhere, so demo/dev builds never phone home.
 *   - `EXPO_PUBLIC_SENTRY_DSN` set    → events queue (max 40, oldest dropped) and
 *     flush to Sentry; failures keep the queue for the next attempt, so an
 *     offline checkout still reports once connectivity returns.
 *
 * Privacy: callers pass ids and reasons only. Never a token, phone number, OTP,
 * address or card detail — this module does not scrub payloads for you.
 */
import { AppState, Platform } from 'react-native';
import { fetchWithTimeout } from '@/utils/fetchWithTimeout';

/** The six events the audit asked for. Anything else is not worth shipping. */
export type TelemetryEvent =
  | 'checkout_start'
  | 'payment_fail'
  | 'order_place'
  | 'login_fail'
  | 'fn_error'
  | 'screen_slow';

type Props = Record<string, unknown>;

type SentryDsn = { storeUrl: string; publicKey: string };

type SentryEvent = {
  event_id: string;
  timestamp: string;
  platform: string;
  level: 'error' | 'info';
  logger: string;
  environment: string;
  message?: string;
  exception?: { values: { type: string; value: string }[] };
  tags: Record<string, string>;
  extra?: Props;
};

const DSN_RAW = process.env.EXPO_PUBLIC_SENTRY_DSN ?? '';
const QUEUE_MAX = 40;
const FLUSH_BATCH = 10;
const FLUSH_TIMEOUT_MS = 8_000;
/** A route whose screen chunk takes longer than this to load is reported. */
export const SCREEN_SLOW_MS = 2_500;

function parseDsn(dsn: string): SentryDsn | null {
  const match = /^(https?):\/\/([^@/\s]+)@([^/\s]+)\/(\d+)$/.exec(dsn.trim());
  if (match === null) return null;
  const [, protocol, publicKey, host, projectId] = match;
  return {
    storeUrl: `${protocol}://${host}/api/${projectId}/store/`,
    publicKey,
  };
}

const DSN = parseDsn(DSN_RAW);
const ENVIRONMENT =
  process.env.EXPO_PUBLIC_ENV ?? (__DEV__ ? 'development' : 'production');
const buffer: SentryEvent[] = [];
let flushing = false;

function newEventId(): string {
  const cryptoApi = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  const uuid = cryptoApi?.randomUUID?.();
  if (uuid !== undefined) return uuid.replace(/-/g, '');
  let id = '';
  for (let i = 0; i < 32; i += 1) id += Math.floor(Math.random() * 16).toString(16);
  return id;
}

function baseEvent(level: 'error' | 'info'): Omit<SentryEvent, 'tags'> {
  return {
    event_id: newEventId(),
    timestamp: new Date().toISOString(),
    platform: Platform.OS,
    level,
    logger: 'zaff-it-mobile',
    environment: ENVIRONMENT,
  };
}

async function send(event: SentryEvent): Promise<boolean> {
  if (DSN === null) return false;
  try {
    const response = await fetchWithTimeout(
      DSN.storeUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          // Sentry's client-auth header; the DSN key is public by design.
          'X-Sentry-Auth':
            `Sentry sentry_version=7, sentry_client=zaff-it-mobile/1.0, sentry_key=${DSN.publicKey}`,
        },
        body: JSON.stringify(event),
      },
      FLUSH_TIMEOUT_MS,
    );
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Drains the queue oldest-first. Safe to call from anywhere: concurrent calls
 * are ignored, and a network failure leaves the remaining events queued.
 */
export async function flushTelemetry(): Promise<void> {
  if (DSN === null || flushing || buffer.length === 0) return;
  flushing = true;
  try {
    while (buffer.length > 0) {
      const batch = buffer.slice(0, FLUSH_BATCH);
      const results = await Promise.all(batch.map((event) => send(event)));
      const sent = results.filter(Boolean).length;
      if (sent === 0) return;
      buffer.splice(0, sent);
      if (sent < batch.length) return;
    }
  } finally {
    flushing = false;
  }
}

function enqueue(event: SentryEvent): void {
  if (DSN === null) {
    if (__DEV__) {
      console.info(`[telemetry] ${event.message ?? event.exception?.values[0]?.value ?? ''}`, {
        tags: event.tags,
        extra: event.extra,
      });
    }
    return;
  }
  buffer.push(event);
  if (buffer.length > QUEUE_MAX) buffer.splice(0, buffer.length - QUEUE_MAX);
  void flushTelemetry();
}

/** A product milestone (checkout_start, order_place, …). */
export function track(event: TelemetryEvent, props: Props = {}): void {
  enqueue({ ...baseEvent('info'), message: event, tags: { event }, extra: props });
}

/** An exception, with the screen/service name it came from. */
export function captureError(error: unknown, where: string, props: Props = {}): void {
  const err = error instanceof Error ? error : new Error(String(error));
  enqueue({
    ...baseEvent('error'),
    exception: { values: [{ type: err.name, value: err.message }] },
    tags: { event: 'error', where },
    extra: { ...props, stack: err.stack ?? '' },
  });
}

/** A Supabase edge function answered with a non-2xx status. */
export function reportFunctionError(fn: string, status: number, detail?: string): void {
  track('fn_error', { fn, status, detail: detail ?? '' });
}

/**
 * Reports a route whose chunk load (download + evaluation) exceeded
 * `SCREEN_SLOW_MS`. Fed from `lazyScreen()`, never from navigation timestamps:
 * the gap between two navigation state changes is the user's dwell time on the
 * previous screen, not this screen's transition cost.
 */
export function trackScreenSlow(route: string, loadMs: number): void {
  if (!Number.isFinite(loadMs) || loadMs < SCREEN_SLOW_MS) return;
  track('screen_slow', { route, load_ms: Math.round(loadMs) });
}

// A phone that was offline during checkout comes back through here.
AppState.addEventListener('change', (state) => {
  if (state === 'active') void flushTelemetry();
});

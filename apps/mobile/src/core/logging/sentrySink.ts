/**
 * Crash reporting without a dependency.
 *
 * ## Why not `@sentry/react-native`
 *
 * `docs/ops/OPERATIONS_RUNBOOK.md` has named `EXPO_PUBLIC_SENTRY_DSN` for months while
 * the dependency was never installed. Adding it now means a config plugin, a native
 * rebuild, and roughly 300 KB in the bundle — for one capability: post an event when
 * something breaks. Sentry's own envelope endpoint takes a plain JSON POST, so that is
 * what this does: no plugin, no native module, ~1 KB, and it works identically in the
 * web export and on device.
 *
 * If we later want breadcrumbs, transactions or symbolicated native stacks, that is
 * when the official SDK earns its weight — and this file is the only thing to delete.
 *
 * ## Rules it follows
 *
 *   - **Opt-in.** No DSN, no transport, no requests, no crash. The app runs exactly as
 *     it does today.
 *   - **Never throws, never blocks.** Fire-and-forget, one request in flight, and a
 *     logger that breaks the app would be worse than a lost event.
 *   - **PII stripped before the body is built**, using the same `redactPhone` the
 *     console logger uses, so a crash report cannot carry an OTP recipient's number.
 *   - **Capped.** A render loop can produce thousands of errors a second; the rate
 *     limit here is the difference between a report and a bill.
 */

import { redactPhone, type LogSink } from './logger.ts';

interface DsnParts {
  /** `https://o…ingest.us.sentry.io/api/4512588784009216/store/` */
  endpoint: string;
  /** The public key from the DSN's userinfo. */
  key: string;
}

/**
 * Split a DSN into the store endpoint and its public key.
 *
 * Returns `null` for anything malformed — an unparseable DSN must leave the app
 * working, not throw at boot.
 */
export function parseDsn(dsn: string | undefined | null): DsnParts | null {
  if (!dsn) return null;
  try {
    const url = new URL(dsn);
    if (!url.username || !url.hostname) return null;
    const projectId = url.pathname.replace(/^\//, '');
    if (!/^\d+$/.test(projectId)) return null;
    const endpoint = `${url.protocol}//${url.hostname}/api/${projectId}/store/`;
    return { endpoint, key: url.username };
  } catch {
    return null;
  }
}

export interface CrashTransportOptions {
  dsn: string | undefined | null;
  /** `production` / `preview` — only metadata, never personal data. */
  environment: string;
  appVersion: string;
  /** Requests per minute before the transport goes quiet. Default 10. */
  perMinute?: number;
  /** Injected so tests never touch the network. */
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export interface CrashTransport {
  sink: LogSink;
  /** Events actually sent, for tests and the diagnostics screen. */
  sent: () => number;
  /** Errors dropped by the rate limit. */
  dropped: () => number;
}

/**
 * Build a sink that posts `error`-level lines to Sentry and ignores the rest.
 *
 * `warn` stays local on purpose: warnings are developer signal, and shipping them
 * makes the quota disappear in a week of use.
 */
export function createCrashTransport(options: CrashTransportOptions): CrashTransport {
  const parts = parseDsn(options.dsn);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const now = options.now ?? (() => Date.now());
  const limit = options.perMinute ?? 10;

  let windowStart = 0;
  let inWindow = 0;
  let sent = 0;
  let dropped = 0;

  const sink: LogSink = (level, args) => {
    if (!parts || level !== 'error' || typeof fetchImpl !== 'function') return;

    const minute = Math.floor(now() / 60_000);
    if (minute !== windowStart) {
      windowStart = minute;
      inWindow = 0;
    }
    if (inWindow >= limit) {
      dropped += 1;
      return;
    }
    inWindow += 1;

    const message = args
      .map((value) =>
        typeof value === 'string' ? value : value instanceof Error ? value.message : '',
      )
      .filter(Boolean)
      .join(' ')
      .slice(0, 2_000);

    const body = {
      message: redactPhone(message) || 'unknown error',
      // Level mapping is deliberately coarse: the app has no `fatal` distinction yet,
      // and guessing one would make the dashboard lie.
      level: 'error' as const,
      platform: 'javascript' as const,
      environment: options.environment,
      release: options.appVersion,
      timestamp: new Date(now()).toISOString(),
    };

    sent += 1;
    void fetchImpl(parts.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${parts.key}, sentry_client=zaff-it/1.0`,
      },
      body: JSON.stringify(body),
    }).catch(() => {
      // A failed report is not an app failure.
      sent -= 1;
      dropped += 1;
    });
  };

  return { sink, sent: () => sent, dropped: () => dropped };
}

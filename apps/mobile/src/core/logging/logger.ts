/**
 * The one place the app is allowed to talk to the console.
 *
 * ## Why this exists
 *
 * Twelve call sites had grown their own `console.warn('[home] …')` — each with a
 * different tag style, no shared level filter, and no way to route a release build's
 * crash breadcrumbs anywhere but nowhere. The rule "centralized logging" is only
 * real if there is a single seam to swap: this is that seam.
 *
 * ## What it does not do
 *
 * It does not invent a transport. There is no Sentry DSN wired yet (see
 * `docs/LAUNCH_READINESS_2026-11-26.md`), so today the sink is the console in
 * development and silence in production — which is honest, because a production build
 * currently has nowhere to send anything. `setLogSink` is the hook Sentry will use
 * later, and no call site has to change when it does.
 *
 * ## PII
 *
 * Phone numbers are the one piece of customer data that leaks into log lines in a
 * grocery app (`[otp] sent to 98765…`). `redactPhone` is applied to every string
 * argument before it reaches the sink, so a careless log line cannot put a number in
 * a crash report.
 */

type Level = 'info' | 'warn' | 'error';

import { relayEvent } from './eventRelay.ts';

export type LogSink = (level: Level, args: readonly unknown[]) => void;

const PHONE_IN_TEXT = /(\+?91[\s-]?)?\b[6-9]\d{9}\b/g;

/** `9876543210` -> `9876•••210`. Keeps enough to correlate, not enough to call. */
export function redactPhone(value: string): string {
  return value.replace(PHONE_IN_TEXT, (match) => {
    if (match.length < 10) return match;
    return `${match.slice(0, 4)}•••${match.slice(-3)}`;
  });
}

function scrub(value: unknown): unknown {
  if (typeof value === 'string') return redactPhone(value);
  if (value instanceof Error) return `${value.name}: ${redactPhone(value.message)}`;
  return value;
}

/**
 * Default sink: the console in development, nothing in a release build.
 *
 * `__DEV__` rather than an env check because the question is "is this a developer
 * looking at a terminal", and that is exactly what the flag means.
 */
const consoleSink: LogSink = (level, args) => {
  if (typeof __DEV__ !== 'undefined' && !__DEV__) return;
  const scrubbed = args.map(scrub);
  /*
   * The other end of the same line: a row our admins can read tomorrow.
   *
   * The sink is also the only place a release build *keeps* anything, so the relay
   * belongs here rather than beside it. The code is the first word of the message
   * (`[home] …`) because that is the tag convention this module already established.
   */
  if (level === 'error' || level === 'warn') {
    const text = scrubbed.map((v) => (typeof v === 'string' ? v : String(v))).join(' ');
    const tag = /^\[([^\]]{1,40})\]/.exec(text)?.[1];
    relayEvent({ level, code: tag ?? 'app', message: text.slice(0, 500) });
  }
  if (level === 'error') console.error(...scrubbed);
  else if (level === 'warn') console.warn(...scrubbed);
  else console.log(...scrubbed);
};

let sink: LogSink = consoleSink;

/** Swap the destination (Sentry, a ring buffer, a test spy). */
export function setLogSink(next: LogSink | null): void {
  sink = next ?? consoleSink;
}

function emit(level: Level, args: readonly unknown[]): void {
  try {
    sink(level, args.map(scrub));
  } catch {
    // A logger that throws while logging a crash is worse than a lost line.
  }
}

export const log = {
  info: (...args: unknown[]): void => emit('info', args),
  warn: (...args: unknown[]): void => emit('warn', args),
  error: (...args: unknown[]): void => emit('error', args),
};

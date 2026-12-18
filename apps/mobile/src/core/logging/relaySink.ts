/**
 * The logger's other end, wired from the outside.
 *
 * `log.warn` / `log.error` print; this file also sends them to `app_events`, the table
 * migration 185 added so support can read tomorrow what the customer saw today.
 *
 * ## Why it is a separate module
 *
 * Two reasons, and the second one is a bug this split fixed.
 *
 * 1. **The cycle.** `core/api/supabase.ts` imports the logger, and `eventRelay.ts`
 *    imports the Supabase client. When `logger.ts` imported `eventRelay.ts` back, the
 *    three files formed a circle (`no-circular` in `.dependency-cruiser.cjs`), which
 *    Metro can resolve in a different order per platform — a runtime-only failure with
 *    no line number. Here the arrow only points one way:
 *    `relaySink → eventRelay → supabase → logger`.
 * 2. **The early return.** The relay call used to sit inside `consoleSink`, *after*
 *    `if (!__DEV__) return`. A release build — the only build where a row is worth
 *    keeping — printed nothing and relayed nothing. Wrapping the sink instead of
 *    living inside it means the console stays quiet in production while the row is
 *    still written.
 *
 * It installs itself by *wrapping* whatever sink is already there, so Sentry and the
 * `app_events` row can both be on. `App.tsx` calls `installRelaySink()` once, after the
 * crash transport, which is the order that keeps both.
 */
import { relayEvent, type RelayLevel } from './eventRelay.ts';
import { currentLogSink, setLogSink } from './logger.ts';

/** Arguments as the one line an admin will read. Strings already arrive scrubbed. */
function textOf(args: readonly unknown[]): string {
  return args.map((value) => (typeof value === 'string' ? value : String(value))).join(' ');
}

let installed = false;

/** Wrap the current sink so warn/error also reach `app_events`. Safe to call twice. */
export function installRelaySink(): void {
  if (installed) return;
  installed = true;

  const inner = currentLogSink();
  setLogSink((level, args) => {
    inner(level, args);

    // `info` is for the terminal. A log of everything is the same as a log of nothing.
    if (level === 'info') return;

    const text = textOf(args);
    // The tag convention this module already uses: `[home] something went wrong`.
    const tag = /^\[([^\]]{1,40})\]/.exec(text)?.[1];
    relayEvent({
      level: level as RelayLevel,
      code: tag ?? 'app',
      message: text.slice(0, 500),
    });
  });
}

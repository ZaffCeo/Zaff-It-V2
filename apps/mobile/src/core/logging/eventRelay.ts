/**
 * The logger's other end: a scrubbed row in `app_events`.
 *
 * `logger.ts` prints, and printing is not observation — when a customer says "kuch
 * nahi hua" there is nothing to look at afterwards. Migration 185 gives us a table;
 * this is the wire from the app to it.
 *
 * ## Rules this obeys
 *
 * - **Never throws, never blocks.** It is called from the path that is already
 *   reporting a problem; a second failure inside it must not cascade. The promise is
 *   fired and forgotten, and every early return is silent.
 * - **Only `warn` and `error`.** `info` is for the console; a log of everything is
 *   the same as a log of nothing.
 * - **Already scrubbed.** The message arrives from the logger's scrubber, so no phone
 *   number, address or token leaves the device — the table's 500-character CHECK is
 *   the second line of defence, not the first.
 * - **Off unless configured.** No Supabase, no user, no relay. A guest on a broken
 *   connection never pays for this.
 */
/*
 * No static imports.
 *
 * `logger.ts` is imported by nearly everything, including modules that run under plain
 * `node --test` with no React Native. A static import of the Supabase client here would
 * drag the whole runtime into those tests and fail them at import time — so the client is
 * loaded only when an event is actually being sent, which never happens in that harness.
 */

export type RelayLevel = 'warn' | 'error';

/** One in-flight batch at a time; a crash loop must not become a request loop. */
let inFlight = false;

export function relayEvent(input: {
  level: RelayLevel;
  code: string;
  message: string;
  screen?: string;
  build?: string;
}): void {
  if (inFlight) return;
  if (typeof input.message !== 'string' || input.message.length === 0) return;

  inFlight = true;
  void (async () => {
    try {
      const [{ isSupabaseConfigured, supabase }, { withTimeout }] = await Promise.all([
        import('@/core/api/supabase'),
        import('@/core/api/withTimeout'),
      ]);
      if (!isSupabaseConfigured()) return;
      const { data } = await supabase.auth.getSession();
      const userId = data.session?.user?.id ?? null;
      if (!data.session?.access_token || !userId) return;
      await withTimeout(
        supabase.from('app_events').insert({
          level: input.level,
          /* The table CHECKs 1–64 characters; a longer code is a programming error,
             not a reason to drop the row. */
          code: input.code.slice(0, 64) || 'unknown',
          screen: input.screen?.slice(0, 64) ?? null,
          build: input.build?.slice(0, 32) ?? null,
          message: input.message.slice(0, 500),
          user_id: userId,
          platform: 'app',
        }),
        5000,
      );
    } catch {
      /* Reporting a problem must never create one. */
    } finally {
      inFlight = false;
    }
  })();
}

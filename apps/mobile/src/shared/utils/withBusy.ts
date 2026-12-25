/**
 * Run an async action with a busy flag that cannot get stuck.
 *
 * Seven screens and hooks wrote the same three lines — `setBusy(true)`, `await`,
 * `setBusy(false)` — and all seven had the same hole: when the promise *rejected*
 * (offline, DNS failure, a thrown fetch), the idle write was skipped, so the
 * primary button stayed disabled for the rest of the screen's life and the
 * rejection surfaced only as an unhandled error. `core/features/wallet` already
 * documents this exact failure for the coin pill; this is the general fix.
 *
 * `finally` is the point of the helper. The rejection becomes `{ ok: false }` so
 * the caller shows its own copy instead of adding a second failure vocabulary.
 */
export type BusyResult<T> = { ok: true; value: T } | { ok: false };

export async function withBusy<T>(
  setBusy: (busy: boolean) => void,
  work: () => Promise<T>,
): Promise<BusyResult<T>> {
  setBusy(true);
  try {
    return { ok: true, value: await work() };
  } catch {
    return { ok: false };
  } finally {
    setBusy(false);
  }
}

/**
 * COD blocks — customers whose cash-on-delivery is paused, and who can restart it.
 *
 * ## The promise this file is about
 *
 * `084`'s RLS policy carries the sentence **"A subject may see their own band — they
 * need to know COD is unavailable and why (brief §7)"**. The mechanism exists: a
 * customer can read their own `shield_risk_profiles` row, and
 * `set_cod_restriction()` writes an expiry and a reason into it.
 *
 * Neither half was ever used. The app has no `shield_risk_profiles` read anywhere, so
 * a customer whose COD was paused was never told, and `lift_cod_restriction()` — the
 * only way to end a block early — had no caller, so support could do nothing about it
 * even on the phone. `set_cod_restriction` at least has an expiry, which is why this
 * screen only needs "lift": the block lapses on its own, it just cannot be ended early.
 *
 * ## Only blocks that are still running
 *
 * `cod_restricted_until` is a timestamp, not a flag. A row whose timestamp has passed
 * is history and must not be listed as a block: showing an expired restriction would
 * have an operator "lift" something that is already over, and — worse — would teach
 * them that the list is full of stale rows.
 */
export type CodBlock = {
  customerId: string;
  /** Display name when `profiles` was readable; null otherwise. */
  name: string | null;
  band: string | null;
  score: number | null;
  /** ISO timestamp the block lapses. */
  restrictedUntil: string;
  reason: string | null;
  updatedAt: string;
};

/**
 * `shield_risk_profiles` rows → the blocks still in force at `now`.
 *
 * Pure and time-injected so "expired means gone" is testable without waiting a day.
 */
export function parseCodBlocks(
  rows: unknown,
  names: Record<string, string | null> = {},
  now: number = Date.now(),
): CodBlock[] {
  if (!Array.isArray(rows)) return [];
  const out: CodBlock[] = [];

  for (const raw of rows) {
    if (typeof raw !== 'object' || raw === null) continue;
    const r = raw as Record<string, unknown>;
    const customerId = typeof r['subject_id'] === 'string' ? r['subject_id'] : '';
    const until = typeof r['cod_restricted_until'] === 'string' ? r['cod_restricted_until'] : '';
    if (customerId === '' || until === '') continue;

    const untilMs = Date.parse(until);
    /* An unparseable expiry is not a live block: it cannot be shown as "until …", and
     * acting on it would be acting on a date nobody can read. */
    if (Number.isNaN(untilMs) || untilMs <= now) continue;

    const score = Number(r['score']);
    out.push({
      customerId,
      name: names[customerId] ?? null,
      band: typeof r['band'] === 'string' ? r['band'] : null,
      score: Number.isFinite(score) ? score : null,
      restrictedUntil: until,
      reason:
        typeof r['restriction_reason'] === 'string' && r['restriction_reason'].trim() !== ''
          ? r['restriction_reason'].trim()
          : null,
      updatedAt: typeof r['updated_at'] === 'string' ? r['updated_at'] : '',
    });
  }

  /* Soonest to lapse first: those are the ones that need no action at all, which is
   * useful to see before the ones that need a decision. */
  return out.sort((a, b) => Date.parse(a.restrictedUntil) - Date.parse(b.restrictedUntil));
}

/** Whole days until a block lapses on its own. 0 once it is over. */
export function daysLeft(restrictedUntil: string, now: number = Date.now()): number {
  const at = Date.parse(restrictedUntil);
  if (Number.isNaN(at)) return 0;
  return Math.max(0, Math.ceil((at - now) / 86_400_000));
}

export function blockSummary(list: CodBlock[]): { count: number } {
  return { count: list.length };
}

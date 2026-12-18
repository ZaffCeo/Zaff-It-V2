/**
 * "Today", for an app that runs in one timezone and is used from any.
 *
 * ## Why this exists
 *
 * Every business day in this product is an **IST** day: the shop opens, the rider
 * shifts change and the admin's "orders today" counter resets at midnight in Makrana,
 * not at midnight wherever the phone happens to be. `new Date().setHours(0, 0, 0, 0)`
 * answers the *device's* midnight, which is the wrong question in three ordinary cases:
 *
 *   - the founder's laptop is set to UTC (a browser, a CI runner, a screenshot box),
 *     so "today" starts 05:30 late and the first five and a half hours of the day are
 *     filed under yesterday;
 *   - an admin travelling, or reviewing from abroad, shifts the boundary by hours;
 *   - a phone with a manually-set clock does the same silently.
 *
 * India has no daylight saving and one timezone, so IST is a constant offset — the
 * calculation below is arithmetic, not a calendar library.
 *
 * ## What it returns
 *
 * The instant IST's current day began, as an ISO string — exactly what a
 * `.gte('placed_at', …)` wants. At 2026-12-18T20:00Z it is 2026-12-18T18:30Z, because
 * IST is already on the 19th by then and the 19th started at 18:30Z.
 */

/** IST is UTC+05:30, always. */
const IST_OFFSET_MINUTES = 330;

const IST_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The IST calendar date of `now`, as `YYYY-MM-DD`. */
export function istDateKey(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD, which is the shape the arithmetic below needs.
  return IST_DAY.format(now);
}

/** The instant the current IST day started, as an ISO string. */
export function istStartOfDayIso(now: Date = new Date()): string {
  const [year, month, day] = istDateKey(now)
    .split('-')
    .map((part) => Number.parseInt(part, 10));
  // Midnight *in IST* is midnight UTC of the same calendar date minus the offset.
  const istMidnightUtc = Date.UTC(year, (month ?? 1) - 1, day ?? 1) - IST_OFFSET_MINUTES * 60_000;
  return new Date(istMidnightUtc).toISOString();
}

/** The IST calendar day as an integer (days since the epoch) — a stable rotation key. */
export function istDayNumber(now: Date = new Date()): number {
  const [year, month, day] = istDateKey(now)
    .split('-')
    .map((part) => Number.parseInt(part, 10));
  return Math.floor(Date.UTC(year, (month ?? 1) - 1, day ?? 1) / 86_400_000);
}

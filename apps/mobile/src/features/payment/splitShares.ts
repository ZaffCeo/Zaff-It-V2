/**
 * Splitting one bill between friends, in paise, without anyone being a paisa short.
 *
 * Money does not divide evenly: ₹1,000 across 4 is clean, ₹1,000 across 3 is 333.33 each.
 * A split that rounds each share independently loses or invents paise, and the person who
 * notices is the one who paid last. So the rule here is: floor every share, then hand the
 * leftover paise out one at a time to the first shares. The total always adds up to the
 * total, exactly, and no share differs from another by more than one paisa.
 */
export type SplitShare = { index: number; paise: number };

export function splitShares(totalPaise: number, people: number): SplitShare[] {
  const total = Math.max(0, Math.trunc(totalPaise));
  const count = Math.trunc(people);
  if (!Number.isFinite(count) || count < 1) return [];
  const base = Math.floor(total / count);
  const remainder = total - base * count;
  return Array.from({ length: count }, (_, index) => ({
    index,
    paise: base + (index < remainder ? 1 : 0),
  }));
}

/**
 * What one friend owes when the customer wants an exact per-head amount (₹250 × 4) and
 * ZAFF-IT pays the difference — or the last friend does. Returned so the UI can say
 * "₹250 each, ₹250 left for you" instead of quietly rounding.
 */
export function splitEvenly(totalPaise: number, perHeadPaise: number) {
  const total = Math.max(0, Math.trunc(totalPaise));
  const perHead = Math.max(1, Math.trunc(perHeadPaise));
  const heads = Math.floor(total / perHead);
  const covered = heads * perHead;
  return { heads, coveredPaise: covered, uncoveredPaise: total - covered };
}

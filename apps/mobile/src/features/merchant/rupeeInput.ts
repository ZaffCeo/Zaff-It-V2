/**
 * What a shopkeeper types, in the units the database wants.
 *
 * Kept out of `useAddProduct` for one reason: a hook imports the Supabase client
 * through the `@/` alias, which `node --test` cannot resolve, so the rupee
 * conversion — the one piece of arithmetic in this flow that can silently charge
 * the wrong amount — would be untestable there. Pure functions, no imports.
 *
 * `₹30` reaching an `INTEGER` paise column as `30` is a ₹0.30 soap. That is not a
 * hypothetical: it is the exact mistake this file exists to prevent.
 */

/** `₹30` / `30` / `30.50` → 3000 / 3000 / 3050 paise. Empty or junk → null. */
export function rupeesToPaise(raw: string): number | null {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (cleaned === '') return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100);
}

/** Whole units, or 0 for an empty field. `null` means the input was nonsense. */
export function wholeUnits(raw: string): number | null {
  const cleaned = raw.replace(/[^0-9]/g, '');
  if (cleaned === '') return 0;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

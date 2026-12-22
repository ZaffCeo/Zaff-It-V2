/**
 * GTIN-14, or null. The app-side copy of `public.gtin14()` (193).
 *
 * A packet says 8901719101007 (EAN-13), a case label says 08901719101007
 * (GTIN-14) and a US import says 012345678905 (UPC-A). All three are one article,
 * so every barcode is compared in the 14-digit form — the check digit included,
 * because a mis-scan that passes the length test is a wrong product with a right
 * shape.
 *
 * No imports on purpose: this is the one piece of the scan path that can be tested
 * without a Supabase client, a network or a component tree.
 */
export function normaliseGtin(raw: string): string | null {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!/^(?:\d{8}|\d{12,14})$/.test(digits)) return null;
  const body = digits.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < body.length; i += 1) {
    sum += Number(body[body.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  }
  if ((10 - (sum % 10)) % 10 !== Number(digits.slice(-1))) return null;
  return digits.padStart(14, '0');
}

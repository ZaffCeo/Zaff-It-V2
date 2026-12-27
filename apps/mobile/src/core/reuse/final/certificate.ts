/**
 * Zaff ReUse Certified — the inspection certificate for used electronics.
 *
 * A seller (shop or individual) can apply for a certificate on an electronics
 * listing. A Zaff ReUse Inspector visits, tests the device, and issues a
 * certificate that records the condition and the working status of every part.
 * The fee is ₹99 for devices up to ₹10,000 and ₹199 above that — collected
 * before the visit, recorded as platform revenue.
 *
 * These helpers stay language-free and React-free so they can be pinned by tests.
 */

export const CERT_LOW_FEE_PAISE = 9900; // ₹99
export const CERT_HIGH_FEE_PAISE = 19900; // ₹199
export const CERT_VALUE_THRESHOLD_PAISE = 1000000; // ₹10,000

export type CertTier = 'low' | 'high';

export type CertStatus =
  | 'requested'
  | 'assigned'
  | 'inspected'
  | 'issued'
  | 'rejected'
  | 'expired';

export const CERT_STATUSES: readonly CertStatus[] = [
  'requested',
  'assigned',
  'inspected',
  'issued',
  'rejected',
  'expired',
];

/** Which price band a device falls into. No price → the cheaper band. */
export function certificateTier(valuePaise: number | null | undefined): CertTier {
  if (valuePaise === null || valuePaise === undefined || !Number.isFinite(valuePaise)) {
    return 'low';
  }
  return valuePaise <= CERT_VALUE_THRESHOLD_PAISE ? 'low' : 'high';
}

/** The fee in paise for a device of the given value. */
export function certificateFeePaise(valuePaise: number | null | undefined): number {
  return certificateTier(valuePaise) === 'low' ? CERT_LOW_FEE_PAISE : CERT_HIGH_FEE_PAISE;
}

/** Only electronics listings can be certified today. */
export function isCertifiableCategory(slug: string | null | undefined): boolean {
  return slug === 'electronics';
}

export type CertEligibilityReason =
  | 'sign_in'
  | 'not_owner'
  | 'not_electronics'
  | 'already_certified'
  | 'closed'
  | null;

/** May this user apply for a certificate on this listing? */
export function canApplyForCertificate(
  listing: {
    seller_id: string;
    category_slug: string;
    status?: string | null;
    certified?: boolean | null;
  },
  userId: string | null,
): { ok: boolean; reason: Exclude<CertEligibilityReason, null> | null } {
  if (!userId) return { ok: false, reason: 'sign_in' };
  if (listing.seller_id !== userId) return { ok: false, reason: 'not_owner' };
  if (listing.status && listing.status !== 'active') return { ok: false, reason: 'closed' };
  if (!isCertifiableCategory(listing.category_slug)) {
    return { ok: false, reason: 'not_electronics' };
  }
  if (listing.certified === true) return { ok: false, reason: 'already_certified' };
  return { ok: true, reason: null };
}

export function isIssuedStatus(status: string | null | undefined): boolean {
  return status === 'issued';
}

/** A certificate is still valid if issued and not expired. */
export function isCertificateValid(
  status: string | null | undefined,
  expiresAt: string | null | undefined,
  now: number = Date.now(),
): boolean {
  if (status !== 'issued') return false;
  if (!expiresAt) return true;
  const t = Date.parse(expiresAt);
  if (!Number.isFinite(t)) return true;
  return t > now;
}

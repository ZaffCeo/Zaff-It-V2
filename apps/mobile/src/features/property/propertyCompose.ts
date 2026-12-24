/**
 * The owner's side of Property: a draft, its validation, and the row it becomes.
 *
 * A form is where a marketplace's honesty is decided, so three rules live here rather
 * than in the sheet:
 *
 *   * **Bedrooms only exist for homes.** A plot with "2 BHK" is a data bug that becomes
 *     a wrong filter later, so `draftToRow` writes `null` for every non-home type and
 *     `validateDraft` refuses to pretend otherwise.
 *   * **Deposit belongs to a rental.** A sale with a deposit is either a typo or a
 *     demand for token money, and the second one is the fraud the whole vertical is
 *     built to avoid. It is dropped for `sale`.
 *   * **Brokerage is a number the owner types, and zero is a real answer.** The default
 *     is 0 and the form says "0 likho agar broker nahi hai" — the card prints ₹0.
 *
 * Rupees in, paise out, once: every field on screen is typed in rupees (that is how a
 * person talks about rent) and stored as paise (`moneyLines` and the SQL both assume
 * paise). One conversion point means one place to get the ×100 wrong.
 */

export type PropertyDraftIntent = 'rent' | 'sale' | 'commercial';

export const PROPERTY_DRAFT_TYPES = [
  'flat',
  'house',
  'room',
  'pg',
  'shop',
  'office',
  'godown',
  'plot',
  'workshop',
] as const;

export type PropertyDraftType = (typeof PROPERTY_DRAFT_TYPES)[number];

/** Types that can carry bedrooms. Everything else stores `null`, not zero. */
const HOMES = new Set<PropertyDraftType>(['flat', 'house', 'room', 'pg']);

export interface PropertyDraft {
  intent: PropertyDraftIntent;
  propertyType: PropertyDraftType;
  bhk: number | null;
  locality: string;
  /** Free-typed rupees; parsed in `draftToRow`. */
  priceRupees: string;
  depositRupees: string;
  brokerageRupees: string;
  title: string;
}

export const EMPTY_PROPERTY_DRAFT: PropertyDraft = {
  intent: 'rent',
  propertyType: 'flat',
  bhk: 2,
  locality: '',
  priceRupees: '',
  depositRupees: '',
  brokerageRupees: '0',
  title: '',
};

export type DraftErrors = Partial<Record<keyof PropertyDraft, string>>;

/** Rupees as typed → paise, or null when it is not a usable amount. */
export function parseRupees(input: string): number | null {
  const cleaned = input.replace(/[,\s₹]/g, '');
  if (cleaned === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Math.round(Number(cleaned) * 100);
  return Number.isFinite(value) ? value : null;
}

export function isHomeType(type: PropertyDraftType): boolean {
  return HOMES.has(type);
}

/**
 * Field errors, keyed by field so the sheet can put the message under the input that
 * caused it. Empty object means "post it".
 */
export function validateDraft(draft: PropertyDraft): DraftErrors {
  const errors: DraftErrors = {};
  const title = draft.title.trim();
  const locality = draft.locality.trim();

  if (title.length < 3 || title.length > 80) errors.title = 'title_length';
  if (locality.length < 2 || locality.length > 60) errors.locality = 'locality_length';

  const price = parseRupees(draft.priceRupees);
  if (price === null || price <= 0) errors.priceRupees = 'price';
  /* A monthly price above ₹10 lakh or a sale below ₹10,000 is a typo, not a bargain. */
  else if (draft.intent === 'sale' && price < 1000000) errors.priceRupees = 'price_sale';
  else if (draft.intent !== 'sale' && price > 100000000) errors.priceRupees = 'price_rent';

  if (draft.intent !== 'sale' && draft.depositRupees.trim() !== '') {
    const deposit = parseRupees(draft.depositRupees);
    if (deposit === null) errors.depositRupees = 'money';
  }

  if (draft.brokerageRupees.trim() !== '') {
    const brokerage = parseRupees(draft.brokerageRupees);
    if (brokerage === null) errors.brokerageRupees = 'money';
  }

  if (isHomeType(draft.propertyType) && (draft.bhk === null || draft.bhk < 1 || draft.bhk > 10)) {
    errors.bhk = 'bhk';
  }

  return errors;
}

export interface PropertyRowPayload {
  owner_id: string;
  intent: PropertyDraftIntent;
  property_type: PropertyDraftType;
  bhk: number | null;
  locality: string;
  title: string;
  price_paise: number;
  deposit_paise: number | null;
  brokerage_paise: number;
  photo_urls: string[];
}

/** The insert payload. Assumes the draft already passed `validateDraft`. */
export function draftToRow(
  draft: PropertyDraft,
  ownerId: string,
  photoUrls: readonly string[] = [],
): PropertyRowPayload {
  const price = parseRupees(draft.priceRupees) ?? 0;
  const deposit =
    draft.intent === 'sale' || draft.depositRupees.trim() === ''
      ? null
      : parseRupees(draft.depositRupees);
  const brokerage = parseRupees(draft.brokerageRupees) ?? 0;

  return {
    owner_id: ownerId,
    intent: draft.intent,
    property_type: draft.propertyType,
    bhk: isHomeType(draft.propertyType) ? draft.bhk : null,
    locality: draft.locality.trim(),
    title: draft.title.trim(),
    price_paise: price,
    deposit_paise: deposit,
    /* Zero is the honest default: most owners in a small city have no broker. */
    brokerage_paise: brokerage,
    photo_urls: [...photoUrls].slice(0, 4),
  };
}

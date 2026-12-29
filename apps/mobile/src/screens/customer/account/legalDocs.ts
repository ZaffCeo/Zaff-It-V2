/**
 * The three legal documents, as data.
 *
 * ## Why data and not three components
 *
 * Privacy, Terms and Data Safety overlap by about 60%: same parties, same
 * jurisdiction, same retention story. Written as three components they drift
 * until one promises something the other denies — and the one that denies it is
 * always the one nobody updated.
 *
 * Here each document is a list of (headingKey, bodyKey) pairs. The renderer is
 * one file. The copy is in the locale dictionaries, which means:
 *
 * - a missing translation is a `tsc` error, not an English paragraph in the
 *   middle of a Hindi policy;
 * - changing the retention policy is one string in four files, not a hunt
 *   through JSX;
 * - the structure (how many sections, what they are called) is identical in
 *   every language, which matters when a customer screenshots a section and
 *   sends it to support.
 *
 * ## The copy rule
 *
 * Every sentence here has to be **checkable against the code**, because a
 * privacy policy that describes a system we did not build is worse than no
 * policy at all. Concretely:
 *
 * - "we never sell data" → there is no analytics vendor and no ad SDK in
 *   `package.json`; the claim is structural, not aspirational.
 * - "card details are never stored" → `RazorpayCheckoutScreen` never touches a
 *   card field; Razorpay's hosted flow owns them.
 * - "you can delete everything" → `delete_my_account` exists and cascades.
 * - "phone is never shown publicly" → `public_zaffid_lookup` returns a handle,
 *   not a phone number.
 *
 * If a claim stops being true, the sentence must change in the same commit. The
 * test in `__tests__/legal-docs.test.ts` pins the structural half of this (that
 * every key exists in all four locales, and that no document advertises a
 * feature the codebase lacks).
 *
 * ## Sections, and why this order
 *
 * For Privacy: what we collect → why → who sees it → how long → your rights.
 * That is the order a sceptical customer asks the questions in. Leading with
 * "your rights" reads like a marketing brochure and buries the answer they
 * actually want ("do you sell it").
 */
import type { TranslationKey } from '@/i18n';

export type LegalDocId = 'privacy' | 'terms' | 'data';

export interface LegalSectionKey {
  headingKey: TranslationKey;
  bodyKey: TranslationKey;
}

export interface LegalDocMeta {
  id: LegalDocId;
  /** One-line promise shown above the sections — the answer, before the detail. */
  promiseKey: TranslationKey;
  /** Ionicons glyph for the row that opens this document. */
  icon: string;
  /** Which locale key names the doc in the account screen. */
  titleKey: TranslationKey;
}

export const LEGAL_DOCS: Record<LegalDocId, LegalDocMeta> = {
  privacy: {
    id: 'privacy',
    promiseKey: 'legalPrivacyPromise',
    icon: 'document-text-outline',
    titleKey: 'privacyPolicyTitle',
  },
  terms: {
    id: 'terms',
    promiseKey: 'legalTermsPromise',
    icon: 'newspaper-outline',
    titleKey: 'termsOfServiceTitle',
  },
  data: {
    id: 'data',
    promiseKey: 'legalDataPromise',
    icon: 'server-outline',
    titleKey: 'legalDataSafetyTitle',
  },
};

/**
 * Section order per document. Five sections each — enough to be complete, few
 * enough that the sheet does not become a scroll marathon on a 320px phone.
 */
export const LEGAL_KEYS: Record<LegalDocId, LegalSectionKey[]> = {
  privacy: [
    { headingKey: 'legalPriv1Head', bodyKey: 'legalPriv1Body' },
    { headingKey: 'legalPriv2Head', bodyKey: 'legalPriv2Body' },
    { headingKey: 'legalPriv3Head', bodyKey: 'legalPriv3Body' },
    { headingKey: 'legalPriv4Head', bodyKey: 'legalPriv4Body' },
    { headingKey: 'legalPriv5Head', bodyKey: 'legalPriv5Body' },
  ],
  terms: [
    { headingKey: 'legalTerms1Head', bodyKey: 'legalTerms1Body' },
    { headingKey: 'legalTerms2Head', bodyKey: 'legalTerms2Body' },
    { headingKey: 'legalTerms3Head', bodyKey: 'legalTerms3Body' },
    { headingKey: 'legalTerms4Head', bodyKey: 'legalTerms4Body' },
    { headingKey: 'legalTerms5Head', bodyKey: 'legalTerms5Body' },
  ],
  data: [
    { headingKey: 'legalData1Head', bodyKey: 'legalData1Body' },
    { headingKey: 'legalData2Head', bodyKey: 'legalData2Body' },
    { headingKey: 'legalData3Head', bodyKey: 'legalData3Body' },
    { headingKey: 'legalData4Head', bodyKey: 'legalData4Body' },
    { headingKey: 'legalData5Head', bodyKey: 'legalData5Body' },
  ],
};

/** One-line subtitle per document, shown in the account row. */
export const LEGAL_SUBTITLE_KEYS: Record<LegalDocId, TranslationKey> = {
  privacy: 'legalPrivacySubtitle',
  terms: 'legalTermsSubtitle',
  data: 'legalDataSubtitle',
};

const WEB_ORIGIN = 'https://zaff-it-v2.ripplebitceo.workers.dev';

/** Public HTTPS pages hosted by the ZAFF-IT edge worker for Play Console & browsers. */
export const LEGAL_WEB_URLS: Record<LegalDocId | 'accountDeletion' | 'support', string> = {
  privacy: `${WEB_ORIGIN}/privacy-policy`,
  terms: `${WEB_ORIGIN}/terms`,
  data: `${WEB_ORIGIN}/account-deletion`,
  accountDeletion: `${WEB_ORIGIN}/account-deletion`,
  support: `${WEB_ORIGIN}/support`,
};


export interface LegalSection {
  key: LegalSectionKey;
  heading: string;
  body: string;
}

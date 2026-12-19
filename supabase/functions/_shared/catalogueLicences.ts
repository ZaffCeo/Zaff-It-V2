/**
 * The licences our external catalogue rows carry, in one place.
 *
 * Open Food Facts is not a scraped site; it is a licensed database. Two licences
 * apply to two different things, and both require credit:
 *
 *   | what | licence | obligation |
 *   | --- | --- | --- |
 *   | the data (name, brand, pack, barcode, categories) | ODbL-1.0 | attribute, keep the notice, share alike if you publish a derived database |
 *   | the photographs | CC-BY-SA-3.0 | attribute the photographer/contributors, licence derivatives alike |
 *
 * Neither permits implying that Zaff It collected the data, and neither permits
 * stripping the credit from a product card. So the credit is carried *with the
 * row* (`catalogue_master.attribution`, 193) and rendered wherever the row or its
 * photo is shown — not buried in a settings page.
 *
 * Mirrored in `apps/mobile/src/features/catalogue/services/catalogueLicences.ts`
 * and `scripts/catalogue/off-import.mjs`; `catalogue-licences.test.ts` asserts the
 * three agree, because a licence line that drifts is a licence breach.
 */
export const OFF_LICENCES = {
  data: 'ODbL-1.0',
  image: 'CC-BY-SA-3.0',
  attribution: 'Open Food Facts contributors (ODbL-1.0 / CC-BY-SA-3.0)',
  dataUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
  imageUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
  source: 'https://world.openfoodfacts.org',
} as const;

/** What the app puts under a product card that came from Open Food Facts. */
export const OFF_CARD_CREDIT = 'Data + photo: Open Food Facts contributors (ODbL, CC BY-SA)';

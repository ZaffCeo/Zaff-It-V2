/**
 * The licences an external catalogue row carries. App-side copy.
 *
 * Open Food Facts data is ODbL-1.0 and its photos are CC-BY-SA-3.0; both require
 * credit wherever they are shown. The value of this file is that the credit is a
 * *constant*, not a string typed into a screen — a product card cannot render an
 * imported photo without the licence line that goes with it, because the line is
 * what `attributionOf()` returns for that source.
 *
 * The canonical block lives in `supabase/functions/_shared/catalogueLicences.ts`;
 * `catalogue-licences.test.ts` asserts the three copies (function, app, import
 * script) stay identical.
 */
export const OFF_LICENCES = {
  data: 'ODbL-1.0',
  image: 'CC-BY-SA-3.0',
  attribution: 'Open Food Facts contributors (ODbL-1.0 / CC-BY-SA-3.0)',
  dataUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
  imageUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
  source: 'https://world.openfoodfacts.org',
} as const;

/** The line the app must show under a card whose data or photo came from outside. */
export const OFF_CARD_CREDIT = 'Data + photo: Open Food Facts contributors (ODbL, CC BY-SA)';

/**
 * The credit to show for a row, given where it came from.
 *
 * `null` for a row an operator typed, which needs no credit — and that is the
 * point: a curated row and an imported row must not look the same in code either.
 */
export function creditFor(source: string | null | undefined): string | null {
  if (!source) return null;
  if (source === 'openfoodfacts' || source === 'open_food_facts_india') return OFF_CARD_CREDIT;
  if (source === 'openproducts' || source === 'open_products_facts') {
    return 'Data + photo: Open Products Facts contributors (ODbL, CC BY-SA)';
  }
  return null;
}

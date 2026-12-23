/**
 * Veg / non-veg, in one place.
 *
 * Three states, not two. `null` means nobody has recorded the answer, and the
 * distinction is the whole point: a green square on an unchecked item is a claim
 * about what someone is eating, and the product page used to make it from
 * `products.is_veg`, which an import had set to false on four SKUs of poha.
 *
 * `egg` is its own value in the database — a customer deserves to know the
 * difference between a biscuit with egg and a chicken curry — but it is on the
 * brown side of the mark, so `isBrown` folds it back for drawing.
 */
import { parseDietary, type DietaryMark } from '@zaff-it/shared/types';

export type SearchDiet = DietaryMark;

/**
 * Reads a dietary value out of anything a server sent. Anything that is not one
 * of the three known strings becomes `null`: an empty string, a missing column,
 * a value from a future migration. The alternative is inventing a mark.
 *
 * The parser itself lives in `@zaff-it/shared/types` so the catalogue loader —
 * which is bundled without the app's path aliases — can use the same one instead
 * of a second copy that could drift.
 */
export const parseDiet = parseDietary;

/** The brown mark covers non-veg and egg; the green one is veg alone. */
export const isBrown = (dietary: SearchDiet | null): boolean =>
  dietary === 'non_veg' || dietary === 'egg';

/**
 * The filter the customer picks. `'all'` is the default and sends `null`, so the
 * RPC's own default applies rather than the word "all".
 */
export type SearchDietFilter = 'all' | 'veg' | 'non_veg';

/** What `p_diet` gets: null for all, else the two values the RPC accepts. */
export function dietParam(filter: SearchDietFilter): 'veg' | 'non_veg' | null {
  return filter === 'all' ? null : filter;
}

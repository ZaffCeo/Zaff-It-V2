/**
 * What goes in the Zaff Fresh rail, and in what order.
 *
 * ## The rule that makes this a function instead of a `.filter()` in the header
 *
 * Fruits and vegetables share **one** rail — the founder's brief was a mixed
 * counter, not two rows that both say "fresh". Mixing them means the rail has to
 * answer three questions a plain filter cannot:
 *
 *  1. **Which products are produce at all?** The catalogue has a
 *     `category_name` per product, written by each merchant, so the same aisle
 *     arrives as `Fruits`, `Fruit & Vegetables`, `फल और सब्ज़ी` or
 *     `Fresh Vegetables` depending on who typed it. Matching is therefore loose,
 *     and the same loose match the Explore street uses so the two screens agree
 *     on what "produce" means.
 *  2. **Who gets to represent a fruit?** A shop can list "Mango" three times
 *     (500g, 1kg, box). Three mangoes in a row is a worse counter than one mango,
 *     one banana, one apple — so the rail is **deduped by item**, keeping the
 *     cheapest in-stock listing of each. The rest are still on the See-all page,
 *     which lists every listing.
 *  3. **What order?** Alternating fruit and vegetable, so a scroll shows the mix
 *     instead of eight fruits and then, off-screen, the vegetables. Alternation
 *     is capped by whichever side runs out first, then the remainder is appended.
 *
 * ## Prices
 *
 * Nothing here invents a price. Every field is copied off the live
 * `CatalogueProduct`, which the loader builds from seller inventory — a row with
 * no stock is dropped here (an out-of-stock card in the *first* rail on Home is
 * the worst possible first impression) and a row whose price changed a second ago
 * shows the new price on the next fetch, because this function is pure and runs
 * on each render's data.
 */
import type { CatalogueProduct } from '@zaff-it/shared/types';
import { freshMatch } from './freshArtIndex.ts';

/**
 * Does this product's category name mean "produce"?
 *
 * Deliberately loose in both directions, like `filterCatalogue`: merchants type
 * the noun in either language, sometimes with the ampersand, sometimes as
 * "Sabzi". `fruit`/`veg` covers `fruits`, `vegetables`, `Fruit & Veg`; the
 * Devanagari pair covers the two words a Hindi seller types.
 */
export function isProduceCategory(categoryName: string): boolean {
  const c = categoryName.toLowerCase();
  return (
    c.includes('fruit') ||
    c.includes('veg') ||
    c.includes('sabzi') ||
    c.includes('sabji') ||
    c.includes('फल') ||
    c.includes('सब्ज़ी') ||
    c.includes('सब्जी')
  );
}

/**
 * The stable identity of a fresh item, independent of the listing.
 *
 * Two listings of "Mango (Kesar)" and "Kesar Mango 1kg" are the same fruit on the
 * counter, but there is no product id that says so — the only shared thing is
 * the picture. So the art entry *is* the key: if both resolve to the mango photo,
 * they are the same thing to a shopper's eye, which is the eye this rail is
 * built for. Products with no photo fall back to their own id, which means they
 * are never deduped against anything (correct: we cannot know they are the same).
 */
function freshKey(product: CatalogueProduct): string {
  return freshMatch(product.name)?.labelKey ?? product.product_id;
}

/** Fewer paise first — the cheapest live listing of an item represents it. */
function cheaperFirst(a: CatalogueProduct, b: CatalogueProduct): number {
  return a.selling_price_paise - b.selling_price_paise;
}

/** Interleave two lists, fruits first, until one runs out, then append both tails. */
function alternate(fruits: CatalogueProduct[], vegetables: CatalogueProduct[]): CatalogueProduct[] {
  const mixed: CatalogueProduct[] = [];
  const longest = Math.max(fruits.length, vegetables.length);
  for (let i = 0; i < longest; i += 1) {
    if (fruits[i]) mixed.push(fruits[i]);
    if (vegetables[i]) mixed.push(vegetables[i]);
  }
  return mixed;
}

export interface FreshRail {
  /** The mixed counter, fruits and vegetables alternating, one per item. */
  items: CatalogueProduct[];
  /** How many distinct fruit items and vegetable items were found. */
  fruitCount: number;
  vegetableCount: number;
}

/**
 * Build the rail.
 *
 * `limit` is the number of cards, not the number of items: the rail is horizontal
 * and the See-all page is where the full counter lives, so Home shows a taste.
 */
/**
 * Is this row produce — by its category, **or** by its name?
 *
 * The category alone was not enough, and this is the bug the founder reported as
 * "the rail is not showing": the catalogue's `categories` rows are optional, and a
 * product listed without one arrived with an empty `category_name`. Filtering on
 * the category alone dropped every such row, so a godown full of mangoes produced
 * an empty rail and thirteen bundled photographs that never rendered.
 *
 * The name is the better signal anyway, and the file already trusted it for the
 * *identity* of an item (`freshKey`) and for the fruit/vegetable split. A row
 * called "Kela Banana" is a banana whether or not its seller ticked a category.
 *
 * Category matching is kept as the second half because it catches items the art
 * table has never seen — a new vegetable with a generic name still belongs in the
 * rail if its category says produce.
 */
export function isProduceProduct(
  product: Pick<CatalogueProduct, 'name' | 'category_name'>,
): boolean {
  return freshMatch(product.name) !== null || isProduceCategory(product.category_name);
}

export function buildFreshRail(products: readonly CatalogueProduct[], limit = 10): FreshRail {
  const inStock = products.filter((p) => isProduceProduct(p) && p.available_to_sell > 0);

  // One listing per item: sort by price first, so the survivor of each key is
  // the cheapest listing rather than whatever order the query happened to return.
  const seen = new Set<string>();
  const oneEach: CatalogueProduct[] = [];
  for (const product of [...inStock].sort(cheaperFirst)) {
    const key = freshKey(product);
    if (seen.has(key)) continue;
    seen.add(key);
    oneEach.push(product);
  }

  /*
   * A product counts as a vegetable when the *vocabulary* says so; everything else
   * is a fruit. That default is intentional — "फल और सब्ज़ी" is one category in
   * this catalogue, so the split has to come from the item, not from the row it was
   * filed under. A produce item with no match at all (a new listing, a name no word
   * list has seen) is grouped as a fruit because the founder's own rail is
   * fruits-first; it still appears, just not in the alternating half.
   *
   * This reads `kind` from the vocabulary and **not** from the presence of a
   * photograph. It used to be the same thing, back when every vocabulary entry had
   * a bundled file; migration 099 seeded 33 lines of which only ten have art so
   * far, and keying the split off the art would have filed every art-less bhindi
   * and lauki under "fruit" — the half of the rail the customer is not looking at.
   */
  const fruits: CatalogueProduct[] = [];
  const vegetables: CatalogueProduct[] = [];
  for (const product of oneEach) {
    const kind = freshMatch(product.name)?.kind;
    if (kind === 'vegetable') vegetables.push(product);
    else fruits.push(product);
  }

  return {
    items: alternate(fruits, vegetables).slice(0, limit),
    fruitCount: fruits.length,
    vegetableCount: vegetables.length,
  };
}

/**
 * Everything produce, for the **See all** destination.
 *
 * Not deduped and not alternating: a listing page is a catalogue, and hiding a
 * seller's 1kg mango because a 500g one was cheaper is how a listing page loses
 * a seller. Sorted by category then name so the page reads as two shelves even
 * though the rail above it is one counter.
 */
export function allProduce(products: readonly CatalogueProduct[]): CatalogueProduct[] {
  return (
    products
      /*
       * The same predicate as the rail. If See-all used only the category, a
       * customer would tap "See all" from a rail of mangoes and land on a page that
       * does not contain them — the listing would contradict the row that opened it.
       */
      .filter((p) => isProduceProduct(p))
      .sort((a, b) => {
        const byCategory = a.category_name.localeCompare(b.category_name);
        return byCategory !== 0 ? byCategory : a.name.localeCompare(b.name);
      })
  );
}

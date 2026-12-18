/**
 * The home feed, as a plan.
 *
 * ## What this module decides
 *
 * Two things, and they are the two things that make a shop feel alive or cheap:
 *
 *   1. **The schedule** — where a banner, a paid placement, the category strip
 *      and the one "Ask Zaffy" card go between product sections.
 *   2. **The shapes** — a product section is not always the same 2-up grid. A
 *      feed that repeats one card style for forty rows reads as a spreadsheet;
 *      the same feed with a deals block, a one-line restock list, a collection
 *      card and a single featured pick reads as a shop being merchandised.
 *
 * Both live here, as one pure function, because both are sequences — and
 * sequences are the one thing you cannot see in JSX. A screenshot cannot tell
 * you that the eleventh scroll is an advert or that the fourth style repeats the
 * third; a test can.
 *
 * ## The rules (all pinned by `__tests__/feed-plan.test.ts`)
 *
 * - The feed **opens with products**. A customer who opens the app wants goods,
 *   not a billboard.
 * - **No two non-product slots adjacent.** Two breaks back to back read as "this
 *   shop has nothing to sell me".
 * - **Commercial density is capped** at one banner/sponsored per
 *   `COMMERCIAL_EVERY` product sections. This is the anti-Blinkit rule: ours is a
 *   catalogue with adverts in it, not an advert with a catalogue in it.
 * - **Every product appears exactly once.** Styles consume from one cursor, so a
 *   deal tile can never repeat a card the grid already showed — which is the
 *   fastest way to make a merchandised feed look broken.
 * - **Deals are real.** The deals block only exists when there are at least
 *   `DEALS_MIN_DISCOUNTED` products whose MRP is genuinely above their selling
 *   price. No "SPECIAL PRICE" heading over full-price stock.
 * - **The plan is deterministic.** Same catalogue in, same plan out, so nothing
 *   reshuffles under the customer's thumb on a re-render.
 * - **It ends honestly.** The end card appears only when the backend has no
 *   further page.
 */
import type { CatalogueProduct } from '@zaff-it/shared/types';

/** How many product sections before a non-product slot gets a chance. */
export const COMMERCIAL_EVERY = 3;

/** Depth of the first break. Product-first, but not too deep to feel present. */
export const FIRST_BREAK_AFTER_ROWS = 2;

/**
 * Products per grid row. The list is chunked here, not with `numColumns`.
 *
 * ## Two, since round 127 (was three)
 *
 * The founder put the build next to Blinkit, Zepto and Instamart and said the products
 * look small — "premium and big app ke jaisa". They were right, and the arithmetic says
 * why: three columns on a 360 dp phone is a ~106 dp tile, of which the photograph gets
 * ~100 dp. That is a *thumbnail* grid. Two columns is a ~160 dp tile with a ~150 dp
 * photograph, which is the size these apps actually sell at, and it is the size that lets
 * the name breathe to two full lines and the price sit at 17 dp instead of 13.5.
 *
 * The cost is honest and accepted: two fewer products above the fold. The feed is deep,
 * and a customer who can read a name and a price scans faster than one who can see six
 * unreadable thumbnails.
 */
export const GRID_COLUMNS = 2;

/**
 * Offer tiles per deals block — one full row of the grid.
 *
 * Follows `GRID_COLUMNS`: a deals block is one row, so it is two tiles now that the grid
 * is two-up. It was four when the grid was two-up (two rows of two), then three on the
 * three-up grid; a block that leaves a stranded tile reads as a broken section.
 */
export const DEALS_SIZE = 2;

/** How many upcoming products the deals block may look through for real cuts. */
export const DEALS_SCAN = 8;

/** Below this many genuinely discounted items, the deals block is not shown. */
export const DEALS_MIN_DISCOUNTED = 2;

/** One-line rows in the quick-restock list. */
export const COMPACT_SIZE = 3;

/** Mini tiles in a collection card. */
export const COLLECTION_SIZE = 4;

/**
 * The product shapes a feed section can take.
 *
 * Named after what they are, not how they look, so a redesign does not have to
 * rename the plan: `deals` is "stock with a real cut", which stays true whether
 * it renders as tiles, a rail or a list.
 */
export type ProductStyle = 'grid' | 'deals' | 'compact' | 'collection' | 'featured';

/** How many products each style consumes. */
const STYLE_COST: Record<ProductStyle, number> = {
  grid: GRID_COLUMNS,
  deals: DEALS_SIZE,
  compact: COMPACT_SIZE,
  collection: COLLECTION_SIZE,
  featured: 1,
};

/**
 * The rhythm of shapes down the feed.
 *
 * Read it as a merchandising calendar: two plain grid rows (the customer came to
 * browse), then the offers, then a grid row, then the one-line restock list
 * (the customer who is reordering what they already know), then a collection
 * card (a shopping mission), then a single featured pick (a breath before the
 * rhythm starts again).
 *
 * It is a fixed list rather than a random or weighted choice on purpose: a feed
 * whose shapes are unpredictable is a feed you cannot learn to scan, and it makes
 * "where did the deals go" unanswerable. The rhythm repeats, so the fourth block
 * of the feed looks like the first — which is the point of a rhythm.
 */
export const STYLE_RHYTHM: readonly ProductStyle[] = [
  'grid',
  'grid',
  'deals',
  'grid',
  'compact',
  'grid',
  'collection',
  'grid',
  'featured',
  'grid',
];

/**
 * One slot in the feed.
 *
 * `key` is stable across re-plans so React can keep component state (a banner's
 * carousel position, a product's stepper animation) instead of remounting the
 * whole row when the plan is rebuilt.
 */
export type FeedSlot =
  /** A product section. `style` says which shape the section takes. */
  | {
      kind: 'products';
      key: string;
      style: ProductStyle;
      items: CatalogueProduct[];
      /**
       * Set on a `collection` block when every item shares one category — the
       * card then titles itself "Dairy & Breakfast" instead of a generic label,
       * because the products already agree and a made-up heading would be worse
       * than the one they imply.
       */
      sharedCategory?: string;
    }
  /** Full-width promo banners from the ad server / welcome offers. */
  | { kind: 'banner'; key: string; index: number }
  /** A paid store placement. Always rendered with a visible "Sponsored" mark. */
  | { kind: 'sponsored'; key: string; index: number }
  /** Category tiles, brand story, Zaff Fresh — editorial, not paid. */
  | { kind: 'editorial'; key: string; index: number }
  /** The single "Ask Zaffy" offer of help. Appears exactly once. */
  | { kind: 'askZaffy'; key: string }
  /** End of catalogue — honest close, not a loading spinner forever. */
  | { kind: 'end'; key: string; totalProducts: number };

/**
 * What the caller has available to place.
 *
 * Counts, not data: the plan decides *where*, the screen decides *what*. That
 * keeps this module free of ad-server shapes and therefore testable.
 */
export interface FeedInventory {
  /** Banner slots available (0 = none). */
  banners: number;
  /** Sponsored store slots available. */
  sponsored: number;
  /** Editorial slots available. */
  editorial: number;
  /** Whether to offer the Ask Zaffy break at all. */
  includeAskZaffy: boolean;
  /**
   * Whether the backend has another page of products.
   *
   * When true the plan does **not** close with the end card: the feed is still
   * endless, and claiming it has ended while more stock exists is the one lie a
   * scroll feed cannot afford.
   */
  hasMore?: boolean;
}

/** Is this product genuinely on offer — a real MRP above the selling price? */
function isDiscounted(product: CatalogueProduct): boolean {
  return Number(product.mrp_paise) > Number(product.selling_price_paise);
}

/**
 * Take the next offer tiles, if there are enough genuine ones nearby.
 *
 * The scan window is what keeps the deals block honest *and* local: it looks at
 * the next `DEALS_SCAN` products, keeps the ones with a real cut, and leaves the
 * rest in the queue in their original order. A deals block that reaches 200 rows
 * down the catalogue to find a discount would be showing a deal the customer's
 * next scroll would contradict.
 *
 * Returns `null` when the block would be mostly full-price stock, and the caller
 * falls back to a grid row.
 */
function takeDeals(queue: CatalogueProduct[]): CatalogueProduct[] | null {
  const chosen: CatalogueProduct[] = [];
  for (const product of queue.slice(0, DEALS_SCAN)) {
    if (chosen.length >= DEALS_SIZE) break;
    if (isDiscounted(product)) chosen.push(product);
  }
  if (chosen.length < DEALS_MIN_DISCOUNTED) return null;

  const chosenIds = new Set(chosen.map((p) => p.product_id));
  /* Mutate the shared queue in place: the caller owns the array, this is a
     splice with extra steps, and it keeps the remaining products in order. */
  for (let i = queue.length - 1; i >= 0; i -= 1) {
    if (chosenIds.has(queue[i].product_id)) queue.splice(i, 1);
  }
  return chosen;
}

/** The category every item shares, or `undefined` when they disagree. */
function sharedCategoryOf(items: readonly CatalogueProduct[]): string | undefined {
  const first = items[0]?.category_name?.trim();
  if (!first) return undefined;
  return items.every((item) => item.category_name?.trim() === first) ? first : undefined;
}

/**
 * Where the next non-product slot may go.
 *
 * A closure rather than a class on purpose: this module is imported by a
 * `node --test` file, and Node's strip-only TypeScript loader rejects parameter
 * properties. A factory has no syntax the test runner cannot read.
 */
function makePlanner(inv: FeedInventory) {
  const used = { banner: 0, sponsored: 0, editorial: 0 };
  /** The kind of the last break placed — the only adjacency state that matters. */
  let lastKind: FeedSlot['kind'] | null = null;

  const remaining = (kind: 'banner' | 'sponsored' | 'editorial'): number => {
    const total =
      kind === 'banner' ? inv.banners : kind === 'sponsored' ? inv.sponsored : inv.editorial;
    return total - used[kind];
  };

  return {
    /**
     * Pick the next non-product slot, or `null` when nothing should go here.
     *
     * Priority within a break: **banner → sponsored → editorial**.
     *
     * This ordering was the other way round in the first cut — editorial ahead of
     * sponsored, on the reasoning that a customer would rather see categories
     * than an advert. Correct as taste, wrong as scheduling: on a real store's
     * catalogue only two breaks fit, so editorial took the second slot and **the
     * paid placement never ran at all**. The rule now follows who owns the slot:
     * banner and sponsored are money already taken; editorial is ours, so
     * editorial is the one that yields.
     */
    next(sectionsSinceLastBreak: number, isFirstBreak: boolean): FeedSlot | null {
      if (sectionsSinceLastBreak < (isFirstBreak ? FIRST_BREAK_AFTER_ROWS : COMMERCIAL_EVERY)) {
        return null;
      }

      for (const kind of ['banner', 'sponsored', 'editorial'] as const) {
        if (remaining(kind) <= 0) continue;
        /* Never the same kind twice in a row, so two banners are never adjacent. */
        if (lastKind === kind) continue;

        used[kind] += 1;
        lastKind = kind;

        const index = used[kind] - 1;
        return { kind, key: `${kind}-${index}`, index } as FeedSlot;
      }
      return null;
    },
  };
}

/**
 * Build the full feed plan.
 *
 * Deterministic: the same inputs always produce the same plan.
 */
export function buildFeedPlan(
  products: readonly CatalogueProduct[],
  inv: FeedInventory,
): FeedSlot[] {
  const slots: FeedSlot[] = [];

  if (products.length === 0) {
    return [{ kind: 'end', key: 'end', totalProducts: 0 }];
  }

  const planner = makePlanner(inv);
  /** The single cursor every style consumes from — this is what guarantees uniqueness. */
  const queue = [...products];

  const totalProducts = products.length;
  /**
   * The midpoint, in products rather than sections.
   *
   * Sections consume different amounts (a featured pick is one product, a deals
   * block is four), so "halfway down the rows" is no longer "halfway through the
   * catalogue". Counting products keeps the Ask Zaffy card at the point where the
   * customer has genuinely seen half the shelf — the only moment an offer of help
   * makes sense.
   */
  /*
   * Half the shelf, or `Infinity` when the feed has opted out.
   *
   * It used to be `-1` for the opt-out case, and the in-loop test was
   * `consumed >= askAfterProducts` — which is true for every `consumed`, so
   * `includeAskZaffy: false` still placed the card. A sentinel has to be *outside* the
   * range the comparison accepts, not below it.
   */
  const askAfterProducts = inv.includeAskZaffy
    ? Math.max(1, Math.floor(totalProducts / 2))
    : Number.POSITIVE_INFINITY;

  let section = 0;
  let consumed = 0;
  let sectionsSinceBreak = 0;
  let breakCount = 0;
  let askPlaced = false;

  while (queue.length > 0) {
    const wanted = STYLE_RHYTHM[section % STYLE_RHYTHM.length];
    /* A style is used only if the shelf still has enough stock for it. */
    let style: ProductStyle = queue.length >= STYLE_COST[wanted] ? wanted : 'grid';
    let items: CatalogueProduct[];

    if (style === 'deals') {
      const deals = takeDeals(queue);
      if (deals === null) {
        /* Not enough genuine cuts nearby: fall back to a plain grid row rather
           than putting a "SPECIAL PRICE" heading over full-price stock. */
        style = 'grid';
        items = queue.splice(0, STYLE_COST.grid);
      } else {
        items = deals;
      }
    } else {
      items = queue.splice(0, STYLE_COST[style]);
    }

    if (items.length === 0) break;

    const slot: FeedSlot = {
      kind: 'products',
      key: `section-${section}`,
      style,
      items,
    };
    if (style === 'collection') {
      const sharedCategory = sharedCategoryOf(items);
      if (sharedCategory) slot.sharedCategory = sharedCategory;
    }
    slots.push(slot);

    section += 1;
    consumed += items.length;
    sectionsSinceBreak += 1;

    /*
     * The paid/editorial break gets first refusal. The Ask Zaffy card used to be
     * checked first, and on a six-product feed it swallowed the only break the
     * feed had — a merchant's sponsored slot silently never ran because the
     * assistant's card got there a section earlier. Money first, then the offer
     * of help, because the offer of help is ours and can wait one section.
     */
    const next = planner.next(sectionsSinceBreak, breakCount === 0);
    if (next !== null) {
      slots.push(next);
      breakCount += 1;
      sectionsSinceBreak = 0;
      continue;
    }

    if (!askPlaced && consumed >= askAfterProducts) {
      slots.push({ kind: 'askZaffy', key: 'ask-zaffy' });
      askPlaced = true;
      sectionsSinceBreak = 0;
    }
  }

  /*
   * Inventory that never found a home (a small catalogue, or more breaks than the
   * feed can absorb at this density) is *not* force-fitted: dumping the leftovers
   * at the end is the front-loading problem in reverse, and it would put the last
   * banner below the end card. Dropping them is the honest outcome — the ad
   * server asked for 8 placements and the feed earned 2.
   *
   * Only close the feed when it has actually closed. While a next page exists,
   * the last slot stays a product section and the list renders its loading
   * footer — an end card above more products is a lie the user sees immediately.
   */
  /*
   * ── The offer of help is guaranteed, not opportunistic ──────────────────────
   *
   * The in-loop check runs *after* the break check and only on iterations that did not
   * `continue`, so a feed where a paid break wins the slot at every opportunity can
   * reach the end of the catalogue without ever placing the card. That is not
   * hypothetical: with the demo inventory (three banners, two sponsored, one editorial)
   * `askPlaced` stayed false and the assistant's card never rendered — measured by
   * scrolling the exported build to the end of the feed and finding no `Ask Zaffy`.
   *
   * So the card gets one last chance before the end card. It is the same slot, in the
   * same position a customer reaches after the shelf runs out, and it is better than a
   * feed that never offers help at all. `includeAskZaffy` still owns the decision —
   * this only makes a yes mean yes.
   */
  if (!askPlaced && inv.includeAskZaffy) {
    slots.push({ kind: 'askZaffy', key: 'ask-zaffy' });
    /* `askPlaced` is deliberately not set here: nothing below reads it, and a flag that
       is written but never read is the kind of line that later looks load-bearing. */
  }

  if (!inv.hasMore) {
    slots.push({ kind: 'end', key: 'end', totalProducts });
  }
  return slots;
}

/** Count of commercial slots (banner + sponsored) in a plan — for analytics and tests. */
export function commercialSlotCount(slots: readonly FeedSlot[]): number {
  return slots.filter((s) => s.kind === 'banner' || s.kind === 'sponsored').length;
}

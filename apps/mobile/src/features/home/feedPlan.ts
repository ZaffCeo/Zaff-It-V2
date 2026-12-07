/**
 * The home feed, as a plan.
 *
 * ## What this replaces
 *
 * The home screen used to be a header followed by a flat product grid. Every
 * commercial surface — banners, sponsored stores, category tiles, ads — lived
 * *inside the header*, which meant they all fired before the first product and
 * then nothing happened again for as long as the customer scrolled. On a shop
 * with 200 items the last two-thirds of the feed was a wall of identical cards
 * with no break, no context and no reason to keep going.
 *
 * This module produces the opposite: an **interleaved plan** where commercial
 * and editorial surfaces are distributed through the product rows at fixed
 * intervals, the way a well-set magazine alternates body copy with pull quotes
 * instead of stacking all the adverts at the front.
 *
 * ## Why a plan and not "render sections in order"
 *
 * Two reasons, both practical:
 *
 * 1. **Testability.** This is a pure function with no React. The whole schedule
 *    can be asserted in `__tests__/feed-plan.test.ts` — including the rules that
 *    are easy to get wrong in JSX (never two ads adjacent, never a break before
 *    the first product, evenly spread rather than all at the top).
 * 2. **Density control.** The interval is expressed in *rows*, not pixels, so it
 *    survives a card-height change. When the design tightens the card, the
 *    rhythm stays the same instead of drifting.
 *
 * ## The slot vocabulary
 *
 * A feed is made of slots. Each slot knows how to render itself; this module
 * only decides **order and frequency**:
 *
 *   products   — a grid row of 1–2 products (always the majority)
 *   banner     — full-width promo carousel / seasonal banner
 *   sponsored  — a paid store placement, visually marked as sponsored
 *   editorial  — "Shop by category", brand story, Zaff Fresh
 *   askZaffy   — the one CTA that breaks the fourth wall and offers help
 *
 * ## The rules (all pinned by tests)
 *
 * - The feed **never opens with an ad**. Product first: a customer who opens the
 *   app wants to see goods, not a billboard.
 * - **No two identical slot types adjacent.** Two sponsored cards back to back
 *   read as a wall of ads even when they are only 2 of 12 items.
 * - **Even distribution.** Slots are spread by index, not front-loaded. A
 *   sponsored slot that only ever appears at position 3 is wasted on the ninth
 *   screenful, and one that appears at 3, 4 and 5 is the reason people stop
 *   scrolling.
 * - **Commercial density is capped.** At most one commercial slot (banner /
 *   sponsored) per `COMMERCIAL_EVERY` product rows. This is the anti-Blinkit
 *   rule: Blinkit's feed is dense because every tile is a paid placement; ours
 *   is a catalogue with adverts in it, not an advert with a catalogue in it.
 * - **The plan is finite and honest.** It does not invent products to keep
 *   scrolling. When the product rows run out, the feed ends with a real
 *   end-of-feed card that offers a next step.
 */
import type { CatalogueProduct } from '@zaff-it/shared/types';

/** How many product rows before a non-product slot gets a chance. */
export const COMMERCIAL_EVERY = 3;

/** Depth of the first break. Product-first, but not too deep to feel present. */
export const FIRST_BREAK_AFTER_ROWS = 2;

/** Products per grid row. The list is chunked here, not with `numColumns`. */
export const GRID_COLUMNS = 2;

/**
 * One slot in the feed.
 *
 * `key` is stable across re-plans so React can keep component state (a banner's
 * carousel position, a product's stepper animation) instead of remounting the
 * whole row when the plan is rebuilt.
 */
export type FeedSlot =
  /** A grid row of 1–2 products. */
  | { kind: 'products'; key: string; items: CatalogueProduct[] }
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
  /** Number of product rows that will exist (ceil(products / GRID_COLUMNS)). */
  productRows: number;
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
   * scroll feed cannot afford. The list asks for the next page instead, then
   * rebuilds; on the last page this flips to false and the card appears.
   */
  hasMore?: boolean;
}

/**
 * Where the next non-product slot may go.
 *
 * A closure rather than a class on purpose: this module is imported by a
 * `node --test` file, and Node's strip-only TypeScript loader rejects parameter
 * properties (`constructor(private readonly inv: …)`). A factory has no syntax
 * the test runner cannot read, which keeps the schedule testable without a
 * build step — the reason this module exists as a pure function at all.
 *
 * The rules are about *sequence* (never two adjacent, never first), and
 * sequence rules are easier to read — and far easier to test — as constraints
 * than as modular arithmetic.
 */
function makePlanner(inv: FeedInventory) {
  const used = { banner: 0, sponsored: 0, editorial: 0 };
  /** The kind of the last break placed — the only adjacency state that matters. */
  let lastKind: FeedSlot['kind'] | null = null;

  const remaining = (kind: 'banner' | 'sponsored' | 'editorial'): number => {
    const total =
      kind === 'banner' ? inv.banners
      : kind === 'sponsored' ? inv.sponsored
      : inv.editorial;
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
     * catalogue (about six rows of products) only two breaks fit, so editorial
     * took the second slot and **the paid placement never ran at all**. A
     * merchant who bought a sponsored slot saw nothing, and the feed lost the
     * one surface the whole feature exists for.
     *
     * The rule now follows who owns the slot. Banner and sponsored are money
     * already taken; editorial is ours, so it is the one that yields when there
     * is not room for everything.
     */
    next(rowsSinceLastBreak: number, isFirstBreak: boolean): FeedSlot | null {
      if (rowsSinceLastBreak < (isFirstBreak ? FIRST_BREAK_AFTER_ROWS : COMMERCIAL_EVERY)) {
        return null;
      }

      const candidates: Array<'banner' | 'sponsored' | 'editorial'> = [
        'banner',
        'sponsored',
        'editorial',
      ];

      for (const kind of candidates) {
        if (remaining(kind) <= 0) continue;
        /*
         * Never the same kind twice in a row.
         *
         * There used to be a second rule here — "a sponsored slot may not follow
         * a banner" — meant to stop two paid blocks stacking. It was dead code
         * pretending to be a guard: a break is always followed by product rows,
         * so two breaks are never literally adjacent, and the only thing the
         * rule achieved was blocking every sponsored slot that came after the
         * first banner. Removed rather than kept, because a rule that cannot
         * fire the way it reads is worse than no rule.
         */
        if (lastKind === kind) continue;

        used[kind] += 1;
        lastKind = kind;

        const index = used[kind] - 1;
        return { kind, key: `${kind}-${index}`, index } as FeedSlot;
      }
      return null;
    },

    /** Called after a product row so the "since last break" clock advances. */
    productRowsPlaced(): void {
      /* The clock is kept by the caller (`rowsSinceBreak`); nothing to age here. */
    },
  };
}

/**
 * Build the full feed plan.
 *
 * Deterministic: the same inputs always produce the same plan, so the feed does
 * not reshuffle under the customer's thumb on a re-render. That was the single
 * most visible bug class in ad-interleaved feeds — a sponsored slot that appears,
 * disappears and reappears while you scroll reads as a glitch, and users stop
 * trusting the list.
 */
export function buildFeedPlan(
  products: readonly CatalogueProduct[],
  inv: Omit<FeedInventory, 'productRows'>,
): FeedSlot[] {
  const slots: FeedSlot[] = [];
  const planner = makePlanner({ ...inv, productRows: Math.ceil(products.length / GRID_COLUMNS) });

  if (products.length === 0) {
    return [{ kind: 'end', key: 'end', totalProducts: 0 }];
  }

  const totalRows = Math.ceil(products.length / GRID_COLUMNS);
  let rowsSinceBreak = 0;
  let breakCount = 0;
  let askPlaced = false;

  /**
   * The Ask Zaffy break goes at the halfway point of the *product* rows, not at
   * a fixed depth: on a 6-item feed that is row 2, on a 60-item feed row 15.
   * Both are "the moment you have scrolled a while and found nothing", which is
   * the only moment the offer makes sense. The old fixed depth of 4 rows put it
   * after the entire catalogue on most stores.
   */
  const askAtRow = inv.includeAskZaffy ? Math.max(1, Math.floor(totalRows / 2)) : -1;

  for (let row = 0; row < totalRows; row++) {
    // Products first — the feed never opens with an advert.
    const start = row * GRID_COLUMNS;
    slots.push({
      kind: 'products',
      key: `row-${row}`,
      items: products.slice(start, start + GRID_COLUMNS) as CatalogueProduct[],
    });
    planner.productRowsPlaced();
    rowsSinceBreak += 1;

    if (!askPlaced && row + 1 === askAtRow) {
      slots.push({ kind: 'askZaffy', key: 'ask-zaffy' });
      askPlaced = true;
      rowsSinceBreak = 0;
      continue;
    }

    const next = planner.next(rowsSinceBreak, breakCount === 0);
    if (next !== null) {
      slots.push(next);
      breakCount += 1;
      rowsSinceBreak = 0;
    }
  }

  // Anything that never found a home (a small catalogue, or more inventory than
  // the feed can absorb at this density) is *not* force-fitted: dumping the
  // leftovers at the end is exactly the front-loading problem in reverse, and it
  // would put the last banner below the end card. Dropping them is the honest
  // outcome — the ad server asked for 8 placements and the feed earned 2.

  // Only close the feed when it has actually closed. While a next page exists,
  // the last slot stays a product row and the list renders its loading footer —
  // an end card above more products would be a lie the user sees immediately.
  if (!inv.hasMore) {
    slots.push({ kind: 'end', key: 'end', totalProducts: products.length });
  }
  return slots;
}

/** Count of commercial slots (banner + sponsored) in a plan — for analytics and tests. */
export function commercialSlotCount(slots: readonly FeedSlot[]): number {
  return slots.filter((s) => s.kind === 'banner' || s.kind === 'sponsored').length;
}

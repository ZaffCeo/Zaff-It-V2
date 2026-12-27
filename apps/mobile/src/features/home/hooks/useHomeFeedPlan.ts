/**
 * The home feed's schedule, wired to the screen's inputs.
 *
 * ## Why this is a hook and not three `useMemo`s in the screen
 *
 * The screen is already the largest file in the app, and the plan is the part of
 * it most likely to change: it is the thing that decides how often a customer
 * sees an advert. Keeping the derivation here means the screen only passes in
 * what it has and renders what comes out, and it means the densities below are
 * in one place instead of scattered through a 900-line component.
 *
 * ## What it does not do
 *
 * It does not fetch. Inventory counts come from what the screen already loaded
 * (the ad server's answer, if any), and products are the *filtered* catalogue.
 * A hook that fetched would make the plan depend on network timing, and the plan
 * has to be deterministic — that is the whole reason it is testable.
 */
import { useMemo } from 'react';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import type { TranslationDictionary } from '@/i18n';
import { KWICK_CATEGORIES } from '@/features/catalogue/categoryTiles';
import { buildFeedPlan, type FeedSlot } from '@/features/home/feedPlan';
import type { CategoryChip } from '@/features/home/components/FeedSlots';

/**
 * How many of each surface the feed will accept, per session.
 *
 * The ad server can return eight banners for a store with forty products. It is
 * not the server's job to know how the feed feels; it is ours. These caps are
 * the difference between a catalogue with adverts in it and an advert with a
 * catalogue in it.
 */
const MAX_BANNERS = 4;
const MAX_SPONSORED = 3;

export interface UseHomeFeedPlanArgs {
  /** Products after the category chip and the search box. */
  products: readonly CatalogueProduct[];
  banners: number;
  sponsored: number;
  /** True while the backend has another page — the feed must not claim to end. */
  hasMore: boolean;
  /** Only an unfiltered feed may continue into the next page. */
  isUnfiltered: boolean;
  t: TranslationDictionary;
}

export interface UseHomeFeedPlanResult {
  slots: FeedSlot[];
  /** The mid-feed category strip, translated and ready for `CategoryBreak`. */
  categoryChips: CategoryChip[];
}

export function useHomeFeedPlan({
  products,
  banners,
  sponsored,
  hasMore,
  isUnfiltered,
  t,
}: UseHomeFeedPlanArgs): UseHomeFeedPlanResult {
  const categoryChips = useMemo<CategoryChip[]>(
    /*
     * The strip is derived from the very tiles the header grid renders — same
     * ids, same icons, same translated labels. Deriving it (instead of keeping a
     * second hand-written list) means a category added to the catalogue shows up
     * in both places without a second edit, and the two can never drift.
     */
    () =>
      KWICK_CATEGORIES.slice(0, 8).map((tile) => ({
        id: tile.id,
        label:
          (t as unknown as Record<string, string>)[tile.titleKey] ?? tile.title.replace(/\n/g, ' '),
        icon: tile.icon,
        image: tile.image,
        backdrop: tile.backdrop,
      })),
    [t],
  );

  const slots = useMemo<FeedSlot[]>(
    () =>
      buildFeedPlan(products, {
        banners: Math.min(banners, MAX_BANNERS),
        sponsored: Math.min(sponsored, MAX_SPONSORED),
        /* 0: the mid-feed category strip repeated the Shop By Category grid at
           the top of the screen. Removed as a duplicate. */
        editorial: 0,
        includeAskZaffy: products.length > 0,
        // A filtered feed is finite: the customer asked for one category, so the
        // end card is true there even while the unfiltered feed has more pages.
        hasMore: hasMore && isUnfiltered,
      }),
    [products, banners, sponsored, hasMore, isUnfiltered],
  );

  return { slots, categoryChips };
}

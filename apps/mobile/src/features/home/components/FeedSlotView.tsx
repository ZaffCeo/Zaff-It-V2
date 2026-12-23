/**
 * Renders one slot of the home feed plan.
 *
 * ## Why this is not inline in the screen
 *
 * It was — a 120-line switch sitting in a screen that is already the largest in
 * the app. The switch is the *only* place that maps a planned slot to a visual,
 * which makes it the piece most likely to be edited when a break is redesigned,
 * and the piece least likely to fit in the screen's line budget alongside the
 * cart, the sheets, the toast and the header wiring.
 *
 * `feedPlan.ts` decides *order*; this decides *appearance*. Keeping them apart
 * is what lets the schedule be tested with `node --test` and the break styling
 * be changed without touching either.
 */
import React from 'react';
import type { AdBanner, SponsoredStoreAd } from '@/features/home/homeData';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import type { TranslationDictionary } from '@/i18n';
import type { FeedSlot } from '@/features/home/feedPlan';
import type { CartFlight } from '@/core/cart/useCartFlight';
import { GridRow, type CartLineLookup } from '@/features/home/components/HomeRows';
import {
  CollectionBlock,
  CompactBlock,
  DealsBlock,
  FeaturedBlock,
} from '@/features/home/components/FeedStyleSlots';
import { buildAskZaffyCopy } from '@/features/home/components/ask-zaffy/askZaffyCopy';
import {
  AdBannerBreak,
  AskZaffyBreak,
  CategoryBreak,
  EndOfFeed,
  SponsoredBreak,
  type CategoryChip,
} from '@/features/home/components/FeedSlots';

/** Everything a slot needs that the screen owns. Passed as one object. */
export interface FeedSlotViewProps {
  slot: FeedSlot;
  surface: typeof import('@zaff-it/shared/tokens').SURFACE_CREAM;
  t: TranslationDictionary;
  /** Products by id, for the cart stepper and the wishlist heart. */
  cartLine: CartLineLookup;
  wishlistIds: Record<string, boolean>;
  onToggleWishlist: (productId: string) => void;
  onAdd: (product: CatalogueProduct) => void;
  onChangeQuantity: (productId: string, delta: number) => void;
  /** Opens product detail — used by the deal, compact, collection and featured shapes. */
  onOpenDetail: (product: CatalogueProduct) => void;
  cartFlight: CartFlight;
  /** Ad inventory. The plan carries indexes; these are the things behind them. */
  adBanners: readonly AdBanner[];
  sponsoredStores: readonly SponsoredStoreAd[];
  /** Category chips for the editorial break, already translated. */
  categoryChips: readonly CategoryChip[];
  onOpenCategory: (categoryId: string) => void;
  onOpenAllCategories: () => void;
  onOpenAd: (banner: AdBanner) => void;
  onOpenSponsored: (ad: SponsoredStoreAd) => void;
  onAskZaffy: () => void;
  /**
   * Starts the assistant from a chip, with the chip's own label as the question —
   * "Best under ₹500", "Compare deals". Optional, because a screen may not have the
   * assistant wired; the banner then drops the chips rather than showing ones that
   * do nothing.
   */
  onAskPrompt?: (prompt: string) => void;
  /** False on an empty catalogue: there is no feed to have reached the end of. */
  showEndCard: boolean;
}

/**
 * One slot → one element.
 *
 * Every branch has an honest fallback. If the plan places a sponsored slot but
 * the inventory shrank between planning and rendering (an ad campaign ending
 * mid-scroll is normal), the slot renders nothing and the feed closes up. An
 * empty gold shell with no merchant in it is worse than a slightly shorter feed.
 */
export const FeedSlotView: React.FC<FeedSlotViewProps> = ({
  slot,
  surface,
  t,
  cartLine,
  wishlistIds,
  onToggleWishlist,
  onAdd,
  onChangeQuantity,
  onOpenDetail,
  cartFlight,
  adBanners,
  sponsoredStores,
  categoryChips,
  onOpenCategory,
  onOpenAllCategories,
  onOpenAd,
  onOpenSponsored,
  onAskZaffy,
  onAskPrompt,
  showEndCard,
}) => {
  switch (slot.kind) {
    case 'products': {
      /*
       * One product slot, five shapes. The plan decided *which* — this decides
       * only how it looks, so a redesign of the deals block never touches the
       * schedule and never risks a duplicate product appearing in two shapes.
       */
      const styleProps = {
        items: slot.items,
        cartLine,
        wishlistIds,
        onToggleWishlist,
        onAdd,
        onChangeQuantity,
        onOpenDetail,
        cartFlight,
        t,
        surface,
        sharedCategory: slot.sharedCategory,
      };
      switch (slot.style) {
        case 'deals':
          return <DealsBlock {...styleProps} />;
        case 'compact':
          return <CompactBlock {...styleProps} />;
        case 'collection':
          return <CollectionBlock {...styleProps} />;
        case 'featured':
          return <FeaturedBlock {...styleProps} />;
        case 'grid':
        default:
          return (
            <GridRow
              items={slot.items}
              onOpenDetail={onOpenDetail}
              cartLine={cartLine}
              wishlistIds={wishlistIds}
              onToggleWishlist={onToggleWishlist}
              onAdd={onAdd}
              onChangeQuantity={onChangeQuantity}
              cartFlight={cartFlight}
              t={t}
              surface={surface}
            />
          );
      }
    }

    case 'banner': {
      const banner = adBanners[slot.index];
      if (!banner) return null;
      return (
        <AdBannerBreak
          headline={banner.headline}
          storeName={banner.store_name}
          slot={banner.banner_slot}
          onPress={() => onOpenAd(banner)}
        />
      );
    }

    case 'sponsored': {
      const ad = sponsoredStores[slot.index];
      if (!ad) return null;
      return (
        <SponsoredBreak
          storeName={ad.store_name}
          pitch={ad.headline}
          onPress={() => onOpenSponsored(ad)}
        />
      );
    }

    case 'editorial':
      /*
       * The same words as the grid at the top of the page. It used to borrow
       * `homeCategoriesTitle` ("Shop by category") while the grid above said
       * "Shop By Category" — one strip, two spellings of its own name, four
       * rows apart.
       */
      return (
        <CategoryBreak
          title={t.homeShopByCategory}
          categories={categoryChips}
          onOpen={onOpenCategory}
          onSeeAll={onOpenAllCategories}
        />
      );

    // The CTA reuses the founder's established copy rather than inventing a
    // second headline for the same offer — the Ask Zaffy banner and this break
    // must never disagree about what the assistant is for.
    case 'askZaffy':
      return (
        <AskZaffyBreak {...buildAskZaffyCopy(t)} onAskPrompt={onAskPrompt} onPress={onAskZaffy} />
      );

    case 'end':
      if (!showEndCard) return null;
      return (
        <EndOfFeed
          message={t.feedEndMessage}
          ctaLabel={t.feedEndCta}
          onPress={onOpenAllCategories}
        />
      );

    default:
      return null;
  }
};

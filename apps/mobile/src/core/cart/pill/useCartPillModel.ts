/**
 * Everything the pill needs, derived once.
 *
 * ## Why one hook
 *
 * The pill has to answer four questions before it draws anything: what is in the
 * basket, how many of those units can actually be bought, what the total is, and
 * how much of that total it is allowed to vouch for. Those answers already exist in
 * four places — the store, `cart-preview`, the zone, the thumbnail track — and the
 * brief's rule is that the UI must never do its own arithmetic on top of them. So
 * they are joined here, once, and the components below receive finished strings
 * and booleans.
 *
 * This is also the *only* place that compares a quote with a basket. That
 * comparison is the difference between "₹324" and "≈ ₹324", i.e. between an
 * app that is honest about a price and one that is not.
 *
 * ## What it does not do
 *
 * It does not navigate (it returns `onOpenBasket` to the caller instead), and it
 * does not fetch (the navigator mounts `useCartQuoteSync` once). A model hook that
 * fetched would run on every mount of every screen that shows the pill — in this
 * app, all of them.
 */
import { useMemo } from 'react';
import { computeLocalCartTotalsPaise, formatPaise, useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { useCartThumbnails } from '../useCartThumbnails';
import { deriveCartValidity } from '../validity/cartValidity';
import { cartSignature, quoteMatches, unavailableLineCount } from '../quote/cartQuote';
import { useCartQuoteState } from '../quote/cartQuoteStore';
import { useNetworkStatus } from '@/shared/hooks/useNetworkStatus';
import { useCartPillVisibility } from '../visibility/useCartPillVisibility';
import { resolveCartPillMode, type CartPillHiddenReason } from '../visibility/cartPillRules';
import type { StickyCartPillProps } from '../components/StickyCartPill';
import { buildPillLabels, type PillStatus } from './pillCopy';

/** Props the navigator owns because they are about *placement*, not content. */
type NavigatorOwnedProps =
  | 'bottomOffset'
  | 'barHeight'
  | 'reduceMotion'
  | 'pulseKey'
  | 'containerRef'
  | 'translateY'
  | 'density'
  | 'visible';

export type CartPillContentProps = Omit<StickyCartPillProps, NavigatorOwnedProps>;

export interface CartPillModel {
  /** Whether the pill may exist at all. */
  visible: boolean;
  /** `'shown'` or why not — for tests and, later, analytics. */
  reason: 'shown' | CartPillHiddenReason;
  /** `null` when hidden. Ready to spread onto the pill. */
  props: CartPillContentProps | null;
  /** Units the customer could buy right now. Used by the flight layer's target. */
  purchasableUnits: number;
}

export function useCartPillModel(input: {
  routeName?: string | null;
  onOpenBasket: () => void;
}): CartPillModel {
  const cartItems = useAppStore((s) => s.cartItems);
  const zone = useAppStore((s) => s.zone);
  const language = useAppStore((s) => s.language);
  const quote = useCartQuoteState().quote;
  const { offline } = useNetworkStatus();
  const thumbnails = useCartThumbnails();

  const t = useMemo(() => getTranslation(language), [language]);

  /*
   * The quote describes the basket when their signatures agree. Anything else —
   * a quote for a basket the customer has since edited, or no quote at all — is
   * an estimate, and is marked as one.
   */
  const signature = useMemo(
    () => cartSignature(cartItems[0]?.storeId ?? null, cartItems),
    [cartItems],
  );
  const fresh = useMemo(() => (quoteMatches(quote, signature) ? quote : null), [quote, signature]);

  /*
   * The validity pass. The server's per-line facts are folded in when they exist;
   * when they do not, the basket is judged on what the phone can see (a sane
   * quantity at a sane price) and `verified` stays false.
   */
  const validity = useMemo(() => {
    const serverLines = new Map(fresh?.lines.map((line) => [line.productId, line]) ?? []);
    return deriveCartValidity(
      cartItems.map((item) => {
        const server = serverLines.get(item.productId);
        return {
          productId: item.productId,
          storeId: item.storeId,
          quantity: item.quantity,
          unitPricePaise: server?.unitPricePaise || item.unitPricePaise,
          ...(server ? { inStock: server.inStock, availableToSell: server.availableToSell } : {}),
        };
      }),
      { minOrderPaise: fresh?.minOrderPaise ?? zone.minOrderPaise },
    );
  }, [cartItems, fresh, zone.minOrderPaise]);

  /** Units in the basket, buyable or not — the count the customer is watching. */
  const totalUnits = useMemo(
    () => cartItems.reduce((sum, item) => sum + Math.max(0, Math.trunc(item.quantity)), 0),
    [cartItems],
  );

  const unavailable = unavailableLineCount(fresh);

  const localTotals = useMemo(
    () => computeLocalCartTotalsPaise(cartItems, zone),
    [cartItems, zone],
  );
  const totalPaise = fresh ? fresh.totalPaise : localTotals.grandTotalPaise;

  /*
   * Free delivery, measured against the *item subtotal*: that is the number the
   * customer is adding to in their head, and the delivery fee itself must not count
   * towards the threshold that removes it. Absent threshold (some zones deliver free
   * always) means no promise is made at all.
   */
  const freeDelivery = useMemo(() => {
    const threshold = zone.freeDeliveryThresholdPaise ?? null;
    if (!threshold || threshold <= 0) return undefined;
    const subtotalPaise = fresh?.subtotalPaise ?? localTotals.subtotalPaise;
    const remaining = threshold - subtotalPaise;
    return remaining > 0
      ? { unlocked: false, remainingLabel: formatPaise(remaining, { trimZeros: true }) }
      : { unlocked: true };
    /* `formatPaise` is a module-level pure function imported at the top of this file,
     * not a prop or a store value — listing it as a dependency told React to rebuild the
     * memo when a binding that cannot change "changed", which is why the lint ratchet
     * flagged it as unnecessary. */
  }, [zone.freeDeliveryThresholdPaise, fresh, localTotals]);

  /*
   * Three layers, in this order:
   *   1. connectivity / checkoutability — `resolveCartPillMode`, the same rule the
   *      rest of the app uses, so the pill cannot disagree with the basket screen;
   *   2. whether the server has confirmed *this* basket (`validity.verified`);
   *   3. everything else is "checking", which is the only honest word for a total
   *      nobody has vouched for.
   */
  const mode = resolveCartPillMode({ offline, checkoutReady: validity.checkoutReady });
  const status: PillStatus =
    mode === 'offline'
      ? 'offline'
      : mode === 'blocked'
        ? 'blocked'
        : validity.verified && fresh
          ? 'verified'
          : 'syncing';

  const labels = useMemo(
    () =>
      buildPillLabels({
        copy: {
          itemsInCart: t.itemsInCart,
          itemsInCartOne: t.itemsInCartOne,
          navBasket: t.navBasket,
          cartPillVerified: t.cartPillVerified,
          cartPillSyncing: t.cartPillSyncing,
          cartPillOffline: t.cartPillOffline,
          cartPillUnavailable: t.cartPillUnavailable,
          cartPillFreeDelivery: t.cartPillFreeDelivery,
          cartPillAddForFree: t.cartPillAddForFree,
          cartPillMinShort: t.cartPillMinShort,
          cartPillReview: t.cartPillReview,
          a11yOpenBasket: t.a11yOpenBasket,
        },
        itemCount: totalUnits,
        /* The store's formatter is the app's only currency formatter: the pill
           receives a finished string and never does rupee arithmetic.
           `trimZeros` is the app's documented price-tag form — "₹202", not
           "₹202.00" — which is also 24dp of pill width the count needs. */
        totalLabel: formatPaise(totalPaise, { trimZeros: true }),
        status,
        unavailableCount: unavailable,
        freeDelivery,
        /* The shortfall is a fact the pill can name: a ₹30 single item under a
         * ₹99 minimum said "Checking prices…", which asks the customer to wait
         * for something that will never arrive. */
        minShortfallLabel:
          validity.belowMinimum && validity.shortfallPaise > 0
            ? formatPaise(validity.shortfallPaise, { trimZeros: true })
            : undefined,
      }),
    [
      t,
      totalUnits,
      totalPaise,
      status,
      unavailable,
      freeDelivery,
      validity.belowMinimum,
      validity.shortfallPaise,
    ],
  );

  const decision = useCartPillVisibility({
    routeName: input.routeName,
    purchasableItems: validity.items,
  });

  const props = useMemo<CartPillContentProps | null>(() => {
    if (!decision.visible || totalUnits <= 0) return null;
    return {
      itemCount: totalUnits,
      totalLabel: formatPaise(totalPaise, { trimZeros: true }),
      labels,
      verifiedTotal: status === 'verified',
      thumbnails: thumbnails.visible,
      overflowCount: thumbnails.overflow,
      onPressCta: input.onOpenBasket,
      onPress: input.onOpenBasket,
    };
  }, [decision.visible, labels, totalPaise, thumbnails, totalUnits, status, input.onOpenBasket]);

  return {
    visible: decision.visible && props !== null,
    reason: decision.reason,
    props,
    purchasableUnits: validity.items,
  };
}

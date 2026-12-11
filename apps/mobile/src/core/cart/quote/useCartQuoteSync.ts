/**
 * Keeps the basket quote in step with the basket.
 *
 * Mounted **once**, by the customer navigator. Everything else reads
 * `useCartQuoteState()` — a hook that fetches would have been mounted by the pill,
 * the basket and the checkout screen, and three pollers for one price is how a
 * basket ends up quoted three times and displayed two different ways.
 *
 * ## Debounce, and why 450ms
 *
 * A stepper held down produces an update per tap. Each one changes the basket's
 * signature, so each one would be a request; 450ms is long enough to fold a burst
 * of taps into one quote and short enough that a single add feels instant (the pill
 * shows "checking prices" in the meantime, which is the honest intermediate state).
 *
 * ## Foreground
 *
 * Prices change while the app is backgrounded. Coming back to the foreground
 * re-asks, because a quote from this morning is not a price — and it is exactly the
 * situation where a customer would otherwise check out at last night's total.
 */
import { useEffect, useMemo } from 'react';
import { AppState } from 'react-native';
import { useAppStore } from '@/store/useAppStore';
import { cartSignature } from './cartQuote';
import { refreshCartQuote } from './cartQuoteStore';

/** How long a burst of basket changes waits before it becomes one quote. */
export const CART_QUOTE_DEBOUNCE_MS = 450;

export function useCartQuoteSync(): void {
  const cartItems = useAppStore((s) => s.cartItems);
  const addressId = useAppStore((s) => s.selectedAddressId);

  /*
   * The signature, not the array: `cartItems` is a fresh array on every store
   * write (including writes that do not touch the basket), and depending on it
   * directly would re-quote on an unrelated re-render.
   */
  const signature = useMemo(
    () => cartSignature(cartItems[0]?.storeId ?? null, cartItems),
    [cartItems],
  );
  const storeId = cartItems[0]?.storeId ?? null;

  useEffect(() => {
    if (!signature || !storeId) {
      /* Empty basket: drop the quote rather than leaving a total for a basket that
         no longer exists. */
      void refreshCartQuote({ storeId: null, items: [] });
      return;
    }
    const timer = setTimeout(() => {
      void refreshCartQuote({ storeId, items: cartItems, addressId });
    }, CART_QUOTE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    /* `cartItems` is intentionally read through `signature`: the identity of the
       basket is the signature, and adding the array would defeat the memo. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, storeId, addressId]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active' || !storeId) return;
      void refreshCartQuote({ storeId, items: cartItems, addressId, force: true });
    });
    return () => subscription.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId, addressId]);
}

/**
 * The pill's one visibility selector.
 *
 * ```ts
 * const { visible, reason } = useCartPillVisibility(focusedRouteName, purchasableItems);
 * ```
 *
 * Six inputs decide whether the pill exists — route, keyboard, overlays, the
 * basket's contents, whether those contents can be bought, and whether a quote is
 * pending — and all six change independently, often in the same frame (a modal
 * opens while the keyboard dismisses and the last item is removed). Putting that
 * decision in the component that draws the pill would mean the rule lives in a
 * render pass nobody can test, in the one place where a wrong answer is a floating
 * checkout button over a payment screen.
 *
 * So it lives here: one hook, one boolean, one reason. The rules themselves are
 * pure (`cartPillRules.ts`) and are tested without React; this file is only the
 * wiring between those rules and the three signals the app already has.
 *
 * ## Why the inputs are arguments, not reads
 *
 * The route is not readable from here (it belongs to the navigator) and the basket
 * has already been summarised by the caller. Taking both as arguments keeps the
 * hook honest: it cannot drift towards reading a second, slightly different basket.
 */
import { useKeyboardHeight } from '@/core/platform/useKeyboardHeight';
import { useOverlayCount } from '@/core/overlays/overlayPresence';
import {
  resolveCartPillVisibility,
  type CartPillDecision,
  type CartPillHiddenReason,
} from '../visibility/cartPillRules';

export interface UseCartPillVisibilityArgs {
  /** Deepest focused route name, or null/undefined on a tab root. */
  routeName?: string | null;
  /** Units the customer could actually buy (see `deriveCartValidity`). */
  purchasableItems: number;
}

export type { CartPillDecision, CartPillHiddenReason };

export function useCartPillVisibility({
  routeName,
  purchasableItems,
}: UseCartPillVisibilityArgs): CartPillDecision {
  const { keyboardHeight } = useKeyboardHeight();
  const overlayCount = useOverlayCount();

  return resolveCartPillVisibility({
    routeName,
    keyboardOpen: keyboardHeight > 0,
    overlayCount,
    purchasableItems,
  });
}

/**
 * The one place that decides whether the floating basket pill exists.
 *
 * ## Why a pure resolver
 *
 * The pill's visibility has six inputs (route, keyboard, overlays, what is in the
 * basket, whether the basket can be checked out, and whether a cart write is in
 * flight) and four of them can change in the same frame — a modal opens while the
 * keyboard closes and the last item is removed. Every one of those combinations
 * is a rule, and rules that live inside a component's render are rules nobody can
 * test. So the answer is computed here, from plain data, and the component only
 * paints it:
 *
 * ```ts
 * const { visible } = resolveCartPillVisibility(input);
 * ```
 *
 * ## Precedence, and why it is in this order
 *
 * 1. **Empty basket** wins over everything. There is nothing to summarise, so no
 *    screen, keyboard or dialog can make the pill correct.
 * 2. **Route.** Basket, checkout, payment, login/OTP, the product detail sheet
 *    and the Zaffy composer all show it a pill that either duplicates the screen
 *    or fights it. Route is checked before the transient inputs because it is
 *    stable — if the pill is not allowed on this screen, a closing keyboard must
 *    not flash it into view.
 * 3. **Keyboard.** A pill that floats above the keyboard either covers the
 *    field or is covered by it; both read as a bug on any phone.
 * 4. **Overlay.** A dialog dims the app and asks a question; a gold checkout
 *    shortcut on top of it is the brightest thing on a screen the customer is
 *    not allowed to leave.
 *
 * The resolver returns the *reason* as well as the boolean, so a test (and a
 * future analytics event) can say why the pill is missing instead of guessing.
 */

/**
 * Routes that must never show the pill.
 *
 * Compared against the focused route *name*, from the deepest navigator. Tab
 * routes are included: `CartTab` is a tab, not a stack route, and the rule is
 * identical.
 *
 *   - **Basket / Cart** — the pill is a shortcut to the basket; on the basket it
 *     duplicates the screen's own totals and CTA.
 *   - **Checkout / Razorpay / Payment / OrderSuccess / OrderTracking** — the flow
 *     owns its own bottom CTA. A second "Basket →" is a way to leave a
 *     half-finished payment.
 *   - **LoginOtp / Auth / SignUp** — no session yet; the pill's CTA would
 *     navigate into a screen that requires the session being created.
 *   - **ZaffyChat** — the composer owns the bottom of the screen.
 *   - **ProductDetail** — the product sheet is full-height and carries its own
 *     add-to-cart bar (`ProductDetailScreen`'s `bottomBar`). Two add controls for
 *     the same product on one screen is the duplicate-quantity bug waiting to
 *     happen, so the pill stands down while that bar is on screen.
 */
export const CART_PILL_HIDDEN_ROUTES: readonly string[] = [
  'LoginOtp',
  'Auth',
  'SignUp',
  'ZaffyChat',
  'CartTab',
  'Cart',
  'Checkout',
  'CartCheckout',
  'RazorpayCheckout',
  'Payment',
  'OrderSuccess',
  'OrderTracking',
  'ProductDetail',
  /* The kitchen-partner onboarding page owns its bottom CTA. */
  'FoodPartner',
];

/** Everything the decision depends on. All plain data. */
export interface CartPillVisibilityInput {
  /** Deepest focused route, or undefined when the tabs themselves are focused. */
  routeName?: string | null;
  /** Soft keyboard is up. */
  keyboardOpen: boolean;
  /** Full-screen dialogs/sheets currently mounted above the app. */
  overlayCount: number;
  /** Units the customer could actually buy — see `deriveCartValidity`. */
  purchasableItems: number;
}

export type CartPillHiddenReason =
  /** Nothing (buyable) in the basket. */
  | 'empty'
  /** The current screen owns the bottom of the display. */
  | 'route'
  /** The keyboard owns the bottom of the display. */
  | 'keyboard'
  /** A dialog is covering the app. */
  | 'overlay';

export interface CartPillDecision {
  visible: boolean;
  /** `'shown'` when visible, otherwise why not. */
  reason: 'shown' | CartPillHiddenReason;
}

/**
 * The route the customer is actually looking at, from a stack's top route.
 *
 * The parent stack only knows that `CustomerTabs` is focused — which tab is
 * selected lives one navigator deeper, in the route's nested `state`. Reading
 * only the top route's name is how the pill came to sit permanently over the
 * basket and its checkout steps: `CartTab` was in the hidden list and never
 * matched, because the name the pill received was `CustomerTabs`.
 *
 * A nested navigator that has not rendered yet has no `state`, and then the top
 * route's own name is the honest answer.
 */
export interface NavigableRouteLike {
  name: string;
  state?: {
    index?: number;
    routes: readonly { name: string; state?: NavigableRouteLike['state'] }[];
  };
  params?: unknown;
}

export function deepestFocusedRouteName(
  route: NavigableRouteLike | null | undefined,
  depth = 0,
): string | undefined {
  if (!route) return undefined;
  // Guard against a malformed/self-referencing state object: a navigator deeper
  // than this is not one of ours, and a recursion here would crash the app shell.
  if (depth > 8) return route.name;
  const nested = route.state;
  if (!nested || !Array.isArray(nested.routes) || nested.routes.length === 0) return route.name;
  const active = nested.routes[nested.index ?? nested.routes.length - 1];
  return deepestFocusedRouteName(active as NavigableRouteLike, depth + 1) ?? route.name;
}

/** Whether the pill may render on `routeName`. Unknown routes are allowed. */
export function isCartPillRouteAllowed(routeName: string | null | undefined): boolean {
  if (!routeName) return true;
  return !CART_PILL_HIDDEN_ROUTES.includes(routeName);
}

/**
 * Resolves the pill's visibility.
 *
 * Hiding is the exception and showing is the default, except for the empty
 * basket: a new route is far more likely to be another product surface than a
 * payment flow, and a missing pill on a shopping screen is a worse bug than an
 * extra one somewhere obscure.
 */
export function resolveCartPillVisibility(input: CartPillVisibilityInput): CartPillDecision {
  if (input.purchasableItems <= 0) return { visible: false, reason: 'empty' };
  if (!isCartPillRouteAllowed(input.routeName)) return { visible: false, reason: 'route' };
  if (input.keyboardOpen) return { visible: false, reason: 'keyboard' };
  if (input.overlayCount > 0) return { visible: false, reason: 'overlay' };
  return { visible: true, reason: 'shown' };
}

/**
 * How the pill should present the basket, once it is visible.
 *
 * Separate from visibility on purpose: "can the customer check out?" changes what
 * the CTA says, never whether the pill exists. Hiding the pill because a basket
 * is ₹1 short of the shop minimum would leave the customer with no way to reach
 * the basket that explains the shortfall.
 */
export type CartPillMode =
  /** Ready to check out; CTA opens the basket. */
  | 'ready'
  /** Something is wrong with the basket (invalid line, short of the minimum). */
  | 'blocked'
  /** The device is offline; totals are cached and checkout is not claimed. */
  | 'offline';

export function resolveCartPillMode(input: {
  offline: boolean;
  checkoutReady: boolean;
}): CartPillMode {
  if (input.offline) return 'offline';
  return input.checkoutReady ? 'ready' : 'blocked';
}

/**
 * Compact (summary only) versus full (with thumbnails).
 *
 * The pill shrinks to a single line while the customer is reading forward — the
 * same gesture that moves the dock out of the way. It never disappears on scroll:
 * the basket is the customer's own progress, not chrome.
 */
export function resolveCartPillDensity(input: {
  barHidden: boolean;
  itemCount: number;
}): 'compact' | 'full' {
  return input.barHidden ? 'compact' : 'full';
}

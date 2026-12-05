/**
 * Which routes the floating cart pill is allowed to appear on.
 *
 * ## Why a rule table and not a hook in every screen
 *
 * The pill is owned by the tab bar, which only knows about the *tab* the user
 * switched to. It cannot see that a full-screen route was pushed on top of the
 * tabs (login, payment, Zaffy chat) — those render in the stack navigator above
 * it. So the pill hides itself by asking what the *deepest focused route* is, and
 * this module holds the one answer to "is that a route where a cart belongs".
 *
 * ## Why some routes hide it
 *
 *   - **Login / OTP** — the user is not signed in yet; a cart summary above a
 *     "verify your number" keyboard is clutter, and tapping it would navigate
 *     into a screen that requires the very session being created.
 *   - **Zaffy chat** — the composer owns the bottom of the screen. A pill over an
 *     input is the classic keyboard-occlusion bug.
 *   - **Basket** — the pill *is* a shortcut to the basket. Showing it on the
 *     basket screen is a button that navigates to where you already are, and it
 *     duplicates the totals the screen already displays.
 *   - **Checkout / payment / order tracking** — the flow owns its own totals and
 *     its own bottom CTA; a second "Basket →" is a way to leave a half-finished
 *     payment.
 *
 * Everything else (home, explore, category, search, product detail, store,
 * orders, account) shows it whenever the basket is non-empty.
 */

/**
 * Routes that must never show the pill.
 *
 * Compared against the focused route *name*, from the deepest navigator. Nested
 * tab route names are listed too: `CartTab` is a tab, not a stack route, and the
 * rule is the same for it.
 */
const HIDDEN_ROUTES = new Set<string>([
  /* Session */
  'LoginOtp',
  'Auth',
  'SignUp',
  /* Chat */
  'ZaffyChat',
  /* Basket and the payment flow */
  'CartTab',
  'Cart',
  'Checkout',
  'RazorpayCheckout',
  'Payment',
  'OrderSuccess',
  'OrderTracking',
]);

/**
 * Whether the pill may render on `routeName`.
 *
 * Unknown routes are allowed: a new screen is far more likely to be another
 * product surface than a payment flow, and a missing pill on a shopping screen is
 * a worse bug than an extra one somewhere obscure. Hiding is the exception, so it
 * is modelled as a deny-list.
 */
export function isCartVisibleOn(routeName: string | undefined | null): boolean {
  if (!routeName) return true;
  return !HIDDEN_ROUTES.has(routeName);
}

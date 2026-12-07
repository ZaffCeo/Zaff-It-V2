/**
 * Build variant — which app is this bundle for?
 *
 * ## Why this file exists
 *
 * The repository shipped **one** Android package (`com.zafftechnology.zaffit`)
 * containing all four roles. That had two costs:
 *
 *   1. **Code that should not ship.** `RootNavigator` statically imported
 *      `AdminTabs`, `MerchantTabs` and `RiderTabs`, so every customer's APK
 *      carried the admin screens — 2,711 lines of them — plus the merchant and
 *      rider trees. RLS protected the *data*; nothing protected the *code*.
 *   2. **Weight.** A rider needs three screens. They were being asked to
 *      download twenty thousand lines of customer UI to make a 25-minute
 *      delivery on a 4G phone.
 *
 * ## How a variant is chosen
 *
 * `APP_VARIANT` is a **build-time** constant, inlined by the bundler. It is not
 * read at runtime and it is not user-controllable: a customer APK does not
 * contain the merchant or rider roots at all, so there is no flag to flip, no
 * deep link to craft, and no bundle to unpick.
 *
 * That distinction is the whole point. A runtime check
 * (`if (role === 'admin') …`) hides code; it does not remove it. Someone can
 * still read it, and a mistake in the check exposes it. A build-time variant
 * removes it.
 *
 * Defaults to `customer` so an unset environment produces the *least* privileged
 * app rather than an omnibus one.
 *
 * ## What this file is NOT
 *
 * It is not an authorization mechanism. The database decides what a role may
 * read or do, through RLS and `is_admin()`. This only decides which *screens*
 * are compiled in. If a variant were somehow built wrong, the customer would
 * still be unable to act as an admin — they would just be able to look at a
 * screen that refuses everything.
 */

export type AppVariant = 'customer' | 'seller' | 'rider' | 'web';

/**
 * The variant for this build.
 *
 * `process.env.APP_VARIANT` is replaced with a string literal at bundle time by
 * Metro/Expo, so in a production bundle this becomes e.g. `'customer'` and the
 * surrounding branches fold away.
 */
export const APP_VARIANT: AppVariant = ((): AppVariant => {
  const raw = (process.env.APP_VARIANT ?? '').trim().toLowerCase();
  if (raw === 'seller' || raw === 'merchant') return 'seller';
  if (raw === 'rider') return 'rider';
  if (raw === 'customer' || raw === '') return 'customer';
  /*
   * `web` is the only multi-role variant, and it is not an APK. The Cloudflare
   * Worker serves it, and it is where admins work until `apps/admin` exists —
   * see `src/variants/web/index.tsx` for why that exception is recorded rather
   * than avoided.
   */
  if (raw === 'web') return 'web';
  /*
   * An unknown value is a build error, not a silent fallback.
   *
   * Falling back to 'customer' would be safe, but it would also mean a typo in
   * CI (`APP_VARANT`) produces a customer APK under the seller's package name —
   * a duplicate package ID and a confusing Play submission. Throwing here fails
   * the build in the first second instead.
   */
  throw new Error(
    `Unknown APP_VARIANT '${raw}'. Expected 'customer', 'seller' or 'rider'.`,
  );
})();

/** Human-facing product name for this variant. Used in headers and About. */
export const VARIANT_LABEL: Record<AppVariant, string> = {
  customer: 'ZAFF-IT',
  seller: 'ZAFF-IT Seller',
  rider: 'ZAFF-IT Rider',
  web: 'ZAFF-IT',
};

export default APP_VARIANT;

/**
 * The strings that prove a role's screens are in a bundle — and nothing else.
 *
 * ## Why this is a module and not a literal inside the gate
 *
 * The gate greps built Hermes bytecode for these, so a marker that also exists in
 * shared code is found in *every* bundle and the gate reports a leak that is not
 * there. That is exactly what happened: `'Verifications queue'` was listed as an
 * admin marker, but it is an accessibility string in the shared i18n catalogue
 * (`src/i18n/locales/en.ts`), so all three variants "contained admin".
 *
 * The fix is not to delete the marker and move on — it is to make the mistake
 * impossible to repeat. `apps/mobile/__tests__/role-markers.test.ts` imports this
 * list and asserts every marker is a screen identifier that appears nowhere in
 * `src/i18n` or `packages/shared`. A marker added here that is also translatable
 * copy now fails a one-second test instead of a 100-second export.
 */

/**
 * Strings that belong to exactly one role.
 *
 * Each must be a literal the role's screens render or register. `LoginOtpScreen`
 * copy is deliberately absent: it is shared by all three apps, so it would make
 * every bundle look contaminated. Same for anything in `src/components`,
 * `src/core` or `packages/shared`.
 */
export const ROLE_MARKERS = {
  merchant: [
    'MerchantDashboardScreen',
    'MerchantKhataScreen',
    'MerchantInventoryScreen',
    'MerchantStoreScreen',
  ],
  rider: [
    'RiderDeliveryOtpScreen',
    'RiderShiftKycScreen',
    'RiderTasksScreen',
    'rider_accepted_partial',
  ],
  admin: [
    'AdminVaultScreen',
    'AdminOpsBoardScreen',
    'AdminApprovalsScreen',
    'AdminCoinVaultScreen',
    'AdminMerchantsScreen',
    'AdminZonesScreen',
    'CatalogReviewScreen',
  ],
  /*
   * 'ZaffCoins' was here and matched nothing: the component is `CoinBalance`, and
   * a marker that cannot match is a marker that cannot fail. The three below are
   * route names and screen identifiers that exist in the customer tree.
   */
  customer: ['HomeTab', 'CustomerHomeScreen', 'ShopByCategoryScreen'],
};

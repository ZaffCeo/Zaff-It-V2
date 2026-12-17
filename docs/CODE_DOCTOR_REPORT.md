# Code doctor report

_Generated 2026-12-17T06:02:44.695Z by `scripts/code-doctor.mjs` over 489 files._

A report, not a gate: run `node scripts/code-doctor.mjs --fail-on=error` to make the
error rules block. Counts are the point — a fix is provable, a regression is a number
that went up.

| rule | severity | findings | files |
| ---- | -------- | -------- | ----- |
| A loading state with no bound on the request | warn | 0 | 0 |
| Branches on `isSupabaseConfigured` (inventory) | info | 99 | 69 |
| A failure nobody sees | warn | 0 | 0 |
| A console call in shipped code | warn | 0 | 0 |
| An `any` that switches the compiler off | info | 0 | 0 |
| An async effect with no cancellation | info | 15 | 13 |
| An icon-only control a screen reader cannot name | warn | 0 | 0 |
| An export nothing imports | info | 164 | 92 |
| English typed straight into the UI | info | 0 | 0 |

## · Branches on `isSupabaseConfigured` (inventory) — 99

_An inventory, not a verdict. The repo uses this guard deliberately for guest browsing — an unconfigured build shows fixtures instead of an error — so it is counted rather than condemned. It is listed because the shape hides a real failure behind an empty screen whenever it is used to skip a *call* rather than to choose a *source*, and that is worth reading one file at a time._

**Fix:** Leave guest-mode guards alone; delete the ones that skip a fetch the screen needs.

- `core/api/supabase.ts:121` — if (!isSupabaseConfigured()) {
- `core/cart/quote/cartQuoteStore.ts:146` — if (!isSupabaseConfigured()) {
- `core/flags/featureFlags.ts:43` — if (!isSupabaseConfigured()) return {};
- `features/address/useSavedAddresses.ts:121` — if (!isSupabaseConfigured() || userId === null || !UUID.test(userId)) {
- `features/admin/hooks/useCodBlocks.ts:41` — if (!isSupabaseConfigured()) throw new Error(OFFLINE_MESSAGE);
- `features/admin/hooks/useCodShortfalls.ts:53` — if (!isSupabaseConfigured()) throw new Error(OFFLINE_MESSAGE);
- `features/admin/hooks/useKillSwitches.ts:39` — if (!isSupabaseConfigured()) return { rows: [] };
- `features/admin/hooks/useOpsBoard.ts:170` — if (!isSupabaseConfigured()) {
- `features/admin/hooks/useShieldAdmin.ts:74` — if (!isSupabaseConfigured()) return;
- `features/admin/hooks/useShieldReviews.ts:43` — if (!isSupabaseConfigured()) throw new Error(OFFLINE_MESSAGE);
- `features/admin/hooks/useVerticalOrders.ts:54` — if (!isSupabaseConfigured()) throw new Error(OFFLINE_MESSAGE);
- `features/customer/hooks/useItemReviews.ts:64` — if (!isSupabaseConfigured() || target.lines.length === 0) {
- …and 87 more

## · An async effect with no cancellation — 15

_A response that lands after the screen unmounted still calls setState — a leak, and in dev a warning._

**Fix:** Keep a `cancelled` flag in the effect and check it before every setState.

- `features/merchant/components/SellerPlanSheet.tsx:97` — useEffect(() => {
- `screens/admin/AdminApprovalsScreen.tsx:185` — useEffect(() => {
- `screens/admin/AdminApprovalsScreen.tsx:318` — useEffect(() => {
- `screens/admin/AdminVaultScreen.tsx:103` — useEffect(() => {
- `screens/customer/account/AccountComplianceScreen.tsx:201` — useEffect(() => {
- `screens/customer/account/AccountComplianceScreen.tsx:206` — useEffect(() => {
- `screens/customer/account/ProScreen.tsx:93` — React.useEffect(() => {
- `screens/customer/account/WalletScreen.tsx:249` — React.useEffect(() => {
- `screens/customer/merchant/MerchantRegistrationScreen.tsx:63` — useEffect(() => {
- `screens/customer/services/ServiceJobsScreen.tsx:91` — useEffect(() => {
- `screens/customer/services/ServicesScreen.tsx:258` — useEffect(() => {
- `screens/customer/support/ZaffyChatScreen.tsx:154` — useEffect(() => {
- …and 3 more

## · An export nothing imports — 164

_A function nobody calls is a promise nobody keeps — usually a half-finished feature._

**Fix:** Wire it, or delete it.

- `components/ErrorBoundary.tsx:0` — export reportClientError
- `components/ErrorBoundary.tsx:0` — export recentClientErrors
- `components/ErrorBoundary.tsx:0` — export installGlobalErrorHooks
- `components/welcomeOffersConfig.ts:0` — export WELCOME_CAMPAIGN_ID
- `components/welcomeOffersConfig.ts:0` — export WELCOME_TRANSITION_MS
- `core/api/supabase.ts:0` — export environmentVerdict
- `core/api/supabase.ts:0` — export isWebStorageBlocked
- `core/api/supabase.ts:0` — export SUPABASE_ANON_KEY
- `core/api/withTimeout.ts:0` — export SCREEN_LOAD_TIMEOUT_MS
- `core/auth/otpAuth.ts:0` — export activeOtpChannelLabel
- `core/cart/cartFlightMath.ts:0` — export ADD_SCALE
- `core/cart/cartFlightMath.ts:0` — export REMOVE_SCALE
- …and 152 more

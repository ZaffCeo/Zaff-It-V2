# Code doctor report

_Generated 2026-12-17T03:39:20.652Z by `scripts/code-doctor.mjs` over 488 files._

A report, not a gate: run `node scripts/code-doctor.mjs --fail-on=error` to make the
error rules block. Counts are the point — a fix is provable, a regression is a number
that went up.

| rule | severity | findings | files |
| ---- | -------- | -------- | ----- |
| A loading state with no bound on the request | warn | 50 | 20 |
| Branches on `isSupabaseConfigured` (inventory) | info | 99 | 69 |
| A failure nobody sees | warn | 0 | 0 |
| A console call in shipped code | warn | 0 | 0 |
| An `any` that switches the compiler off | info | 0 | 0 |
| An async effect with no cancellation | info | 15 | 13 |
| A control a screen reader cannot name | warn | 79 | 27 |
| An export nothing imports | info | 164 | 92 |
| English typed straight into the UI | info | 0 | 0 |

## ▲ A loading state with no bound on the request — 50

_The file shows a loading state and awaits a network call with no bound. If the host never answers, nothing resolves: a spinner that never stops, or a screen that quietly keeps showing yesterday’s data. This is the class of bug the ReUse hub shipped with. A hit is a question, not a verdict — some of these files render a fixture while they wait, which is a fine answer._

**Fix:** Wrap the call in `withTimeout` from `core/api/withTimeout` and give the screen the third state it is missing.

- `features/customer/hooks/usePasskeys.ts:54` — const { data, error } = await supabase.auth.passkey.list();
- `features/customer/hooks/usePasskeys.ts:91` — const { error } = await supabase.auth.registerPasskey();
- `features/customer/hooks/usePasskeys.ts:121` — const { error } = await supabase.auth.passkey.delete({ passkeyId });
- `features/customer/hooks/useShieldCodStatus.ts:74` — const { data, error } = await supabase.rpc('my_cod_status');
- `features/customer/hooks/useShieldCodStatus.ts:119` — const { data, error } = await supabase.rpc('file_appeal', {
- `features/merchant/components/MerchantKhataCard.tsx:31` — const { data, error } = await supabase.rpc('merchant_khata_summary');
- `features/merchant/components/MerchantSettlementCard.tsx:81` — const { data, error } = await supabase.rpc('my_seller_settlements');
- `features/persona/useHeldRoles.ts:106` — const { data, error } = await supabase.rpc('my_roles');
- `screens/admin/AdminApprovalsScreen.tsx:170` — const { data, error } = await supabase.rpc('admin_list_returns');
- `screens/admin/AdminApprovalsScreen.tsx:194` — const { data, error } = await supabase.rpc('decide_return_request', {
- `screens/admin/AdminApprovalsScreen.tsx:209` — await loadReturns();
- `screens/customer/account/ProScreen.tsx:58` — const { data, error } = await supabase.rpc('my_pro_status');
- …and 38 more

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
- `screens/admin/AdminApprovalsScreen.tsx:184` — useEffect(() => {
- `screens/admin/AdminApprovalsScreen.tsx:315` — useEffect(() => {
- `screens/admin/AdminVaultScreen.tsx:103` — useEffect(() => {
- `screens/customer/account/AccountComplianceScreen.tsx:201` — useEffect(() => {
- `screens/customer/account/AccountComplianceScreen.tsx:206` — useEffect(() => {
- `screens/customer/account/ProScreen.tsx:85` — React.useEffect(() => {
- `screens/customer/account/WalletScreen.tsx:249` — React.useEffect(() => {
- `screens/customer/merchant/MerchantRegistrationScreen.tsx:63` — useEffect(() => {
- `screens/customer/services/ServiceJobsScreen.tsx:88` — useEffect(() => {
- `screens/customer/services/ServicesScreen.tsx:255` — useEffect(() => {
- `screens/customer/support/ZaffyChatScreen.tsx:154` — useEffect(() => {
- …and 3 more

## ▲ A control a screen reader cannot name — 79

_A Pressable with an onPress and no accessibilityLabel is announced as "button" and nothing else._

**Fix:** Add `accessibilityLabel` (translated) and `accessibilityRole`.

- `components/WelcomeOffersSlider.tsx:524` — <Pressable
- `features/admin/components/RejectReasonDialog.tsx:64` — <Pressable style={styles.modalBackdrop} onPress={onClose}>
- `features/admin/components/RejectReasonDialog.tsx:65` — <Pressable
- `screens/admin/AdminOpsBoardScreen.tsx:214` — <TouchableOpacity
- `screens/admin/AdminOpsBoardScreen.tsx:235` — <TouchableOpacity
- `screens/admin/AdminOpsBoardScreen.tsx:347` — <TouchableOpacity
- `screens/admin/AdminOpsBoardScreen.tsx:404` — <TouchableOpacity
- `screens/admin/AdminOpsBoardScreen.tsx:411` — <TouchableOpacity
- `screens/admin/AdminOpsBoardScreen.tsx:543` — <TouchableOpacity
- `screens/admin/AdminOpsBoardScreen.tsx:571` — <TouchableOpacity
- `screens/admin/AdminOpsBoardScreen.tsx:578` — <TouchableOpacity
- `screens/customer/account/AccountComplianceScreen.tsx:627` — <Pressable
- …and 67 more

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

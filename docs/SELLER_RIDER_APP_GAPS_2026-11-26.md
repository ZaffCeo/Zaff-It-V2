# Seller app + Rider app — what is actually left

Status of the three-app split on **2026-11-26**, measured against the repo and
against **production** (`mglypwlmwzktxnvlomke`), not against intent.

Read with `docs/THREE_APPS.md` (the packaging rules, which already hold) and
`docs/FRONTEND_AUDIT_2026-11-26.md` §2 (the seller-app finding, still open).

---

## TL;DR

- **Packaging is done.** Three identities build from one codebase, each with its
  own package id, versionCode base, permissions and EAS profile. Variant
  isolation is a real gate, not a comment.
- **The rider loop now exists on production.** `089` and `092` were applied on
  2026-11-26 (`respond_to_delivery_offer`, `delivery_offer_declines`,
  `rider_accept_task`, `rider_confirm_pickup`, and the allocator's
  decline-exclusion). `091`'s write guard is still unapplied — defence in depth,
  not the thing that blocks the loop. See §2.1.
- **The seller app cannot add a product photo on production.** `095`/`096`/`097`
  are also missing: no `media_assets`, no `media_upload_sessions`, no
  `attach_store_product_photo`.
- **The seller APK cannot shop.** `src/variants/seller/index.ts` still points at
  `SellerApp` (6 merchant tabs). The round-30 requirement was the opposite. The
  fix is one line, but it contradicts the variant gate, so it is a **product
  decision**, not a patch — see §5.
- **Neither app has an Expo project.** `EAS_PROJECT_ID_SELLER` /
  `EAS_PROJECT_ID_RIDER` are unset, so `eas build --profile seller-production`
  has no project to belong to and OTA is disabled for both. This is an account
  action (create 2 projects), not code.
- **Push is single-project.** `device_tokens.expo_project_id` exists but nothing
  writes it, and `notify-sweep` sends through one `EXPO_PROJECT_ID` env. Tokens
  from a second project can be rejected and then **deleted** by the receipt pass
  as `DeviceNotRegistered`. Decide heads (§6.2) before the first seller build.

Nothing in this document was applied. No migration was run, no code changed.

---

## 1. What already works (do not rebuild)

| Piece | Where | Evidence |
|---|---|---|
| Three manifest identities | `apps/mobile/app.config.ts` | `customer` / `seller` / `rider` names, package ids, versionCode bases 1M/2M/3M |
| Build-time variant switch | `metro.config.js` → `src/variants/<v>/index.ts` | unknown `APP_VARIANT` throws; no runtime role branch in the APKs |
| Isolation gate | `scripts/check-variant-isolation.mjs`, 13th gate in `npm run verify` | probes Hermes bytecode for foreign-role markers |
| EAS profiles | `apps/mobile/eas.json` | `seller-production` (AAB), `rider-production` (APK, internal), previews |
| Seller navigator | `src/navigation/SellerApp.tsx` | Today · Orders · Inventory · Khata · Ads · Store + `LinkShop` for a shop with no auth user |
| Seller backend | prod: `merchant_my_stores`, `merchant_create_product`, `merchant_set_order_status`, `merchant_khata_summary/detail`, `get_merchant_daily_insights`, `store_plan_state`, `start_seller_trial`, `request_seller_plan`, `my_seller_settlements`, `create_ad_booking`, `submit_ad_campaign`, `my_ad_campaigns`, `my_ad_transactions`, `get_ad_pricing` | all present |
| Rider navigator | `src/navigation/RiderApp.tsx` | Duty (task feed) · Handover (OTP) · Earnings · KYC |
| Rider backend that exists | prod: `rider_set_duty`, `my_rider_earnings`, `my_cash_position`, `submit_cod_deposit`, `rider_trigger_sos`, `verify_delivery_otp`, `rider_has_overdue_cod` | all present |
| Role-scoped RLS | prod policies `delivery_tasks_select_scoped`, `orders_select_scoped`, `orders_merchant_or_admin_update` | a rider/merchant cannot read another's rows |
| KYC plumbing | `submit_verification_request`, `my_verification_requests`, `admin_list_verification_requests`, `admin_decide_verification`; `AdminApprovalsScreen` handles kinds `seller` **and** `rider` | admin side is ready |

**Verdict:** the shells are real. What is missing is (a) database objects on
production, (b) two Expo projects, (c) the handful of surfaces below.

---

## 2. P0 — blocks a usable seller or rider APK

### 2.1 Production was missing the rider transition block (089/091/092) — 089 and 092 now applied

Probed on prod on 2026-11-26:

```text
respond_to_delivery_offer   MISSING     -- 089
delivery_offer_declines     MISSING     -- 089
guard_delivery_task_write   MISSING     -- 091
rider_accept_task           MISSING     -- 092
rider_confirm_pickup        MISSING     -- 092
```

`useRiderTask.ts` calls `respond_to_delivery_offer` and `rider_confirm_pickup`
directly. On prod both are `function not found`, so the rider can receive an
offer and press nothing that works: `accepted` is never reached, `picked_up` is
never reached, and `RiderDeliveryOtpScreen` is unreachable because there is no
picked-up task to hand over.

**Applied 2026-11-26** (three connector migrations):
`respond_to_delivery_offer` + `delivery_offer_declines` + the allocator body that
skips a rider who already declined, then `rider_accept_task` +
`rider_confirm_pickup`. Verified in production: all four functions exist, are
`SECURITY DEFINER`, `anon` cannot execute them, `authenticated` can, and
`auto_assign_delivery_task` is still service-role only.

**Still open:** `091_financial_authority_and_client_write_guards.sql` — its
`guard_delivery_task_write` trigger is the belt to the RPCs' braces. Without it a
future client-write policy on `delivery_tasks` would go straight past the status
allow-lists. Nothing can write there today (the rider update policy is still
dropped), so this is defence in depth rather than a blocker.

### 2.2 Production is missing the media block (095/096/097)

```text
media_assets                MISSING     -- 095
media_upload_sessions       MISSING     -- 096
attach_store_product_photo  MISSING     -- 097
detach_store_product_photo  MISSING     -- 097
```

`useMerchantInventory.attachPhoto()` calls `attach_store_product_photo`, and the
asset id it passes comes from the media registry. On prod a seller can create a
product (`merchant_create_product` is present) but **cannot give it an image**.
`store_products.primary_image_asset_id` is also absent, so the column the whole
photo path hangs off does not exist.

Fix: apply `095`, `096`, `097` — but they are only useful once R2 keys exist
(`docs/LAUNCH_KEYS.md` §C item 7: `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`,
`R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL`). Applying the schema
first is safe; the UI path stays closed until the keys land.

### 2.3 No Expo project for seller or rider

`app.config.ts` reads `EAS_PROJECT_ID_SELLER` / `EAS_PROJECT_ID_RIDER`; both are
undefined everywhere (no `.env`, no `eas.json` env, nothing in CI). Two
consequences today:

1. `slug` becomes `zaff-it-seller` / `zaff-it-rider` with **no** `projectId`, so
   `eas build` has nothing to attach the build to and `updates.url` is omitted →
   `updates.enabled` is false → no OTA for either app.
2. Play/Expo credentials, signing keys and update channels are per project. A
   seller AAB signed by the customer project's key is not publishable.

Fix (account action, ~10 min): create two Expo projects under
`zaffmind-technology`, put the ids in the EAS build environment as
`EAS_PROJECT_ID_SELLER` / `EAS_PROJECT_ID_RIDER`, then build both previews and
confirm `npx expo config --type public` shows the right `slug` + `updates.url`.

### 2.4 Rider app dead-ended a non-rider account — fixed

**Fixed 2026-11-26.** Two bugs, one screen:

1. The gate read `role` (the JWT value), which never carries a granted role, so
   `role === 'rider'` was false for every actual rider. It now reads
   `roles` from `my_roles()` — the same source `CustomerApp` uses for its
   Business tab. `SellerApp` had the identical bug (`role === 'merchant'`) and
   the identical fix.
2. Signed in without the role now lands on `RiderApplicationScreen`: apply
   (name, vehicle, last 4 of DL), see pending/rejected state with the admin's
   note, re-check status (re-reads the request **and** `my_roles()`, so approval
   unlocks the tabs without a restart), or sign out.

The backend already supported this and did not need a new table:
`submit_verification_request(kind='rider')` files the request, and
`admin_decide_verification` **grants the `rider` role** on approval. The screen
collects no Aadhaar/PAN and only the last four characters of the DL.

### 2.5 Rider KYC is read-only

`useRiderKyc` reads `my_verification_requests` and `rider_duty_state`. Nothing in
the app calls `submit_verification_request` for `kind='rider'`, so a rider cannot
upload a DL/RC/Aadhaar from the app; the documents have to be created for them.
The selfie is honestly disabled pending R2 (`docs/LAUNCH_KEYS.md` §C item 7) —
that part is correct behaviour, not a bug.

Fix: a KYC submit step reusing `submit_verification_request` (`p_kind: 'rider'`)
with `p_payload` carrying `dl_no`, `vehicle_no`, `zone`; the screen already reads
those fields back out of the payload. File capture waits for R2.

### 2.6 A seller cannot register a shop from the seller app

`LinkShopScreen` is one RPC, `merchant_claim_account()` — it claims a shop that
already exists and is keyed to the OTP-verified phone. If the number matches no
shop it returns `no_shop` and there is nowhere to go. Registration
(`register_as_merchant` + `submit_verification_request`) lives only in the
customer app's `MerchantRegistrationScreen`.

So: an existing seeded shop owner can use the seller APK; a *new* shopkeeper
cannot. Fix: from `LinkShopScreen`'s `no_shop` state, route into the same
registration screen (lift `MerchantRegistrationScreen` out of `screens/customer/`
into a shared location both variants may import, or add the form to the seller
stack), then land on `SellerTabs`.

---

## 3. P1 — thin, but shippable without

| Gap | Current state | Why it matters |
|---|---|---|
| Seller payouts | `145_seller_payouts.sql` held; `payouts_enabled` false; UI is `MerchantSettlementCard` on dashboard + khata | A seller can see what he earned and no way it reaches his bank. Sell-side trust dies here. |
| GST invoices | `144_gst_invoice_engine.sql` held | Seller cannot issue a bill with GST; B2B customers will ask in week one. |
| Seller returns/refunds | `request_order_return` is customer-side only; `record_seller_refund_debit` has no seller surface | A seller learns about a refund from his settlement number, not the app. |
| Rider live location | `rider_locations` is still never written — **no RPC anywhere**. The app now *knows* the rider's position (ZAFFMAP dot via `useRiderPosition`), but the server does not | Customer "where is my order" and admin Radar both read a table nobody fills. The one true hole in rider tracking. |
| Rider batch | `delivery_batches` missing on prod, no rider UI at all | Multi-order runs will be manual. Fine for 3 riders, not for 30. |
| Rider payout ledger | earnings are computed (`calc_rider_payout` + `ops_rider_payout_config`); COD tracked via `rider_cod_deposits`/`my_cash_position`; **no rider payout table** | Settlement is arithmetic done by a human. Write down who does it and how often. |
| Notifications | seller/rider have no notification centre or support entry (`NotificationCenterScreen`, `ZaffyChatScreen` exist but only in the customer stack) | A rejected order and a customer complaint both reach the seller as a push that opens the wrong app. |
| Seller "new order" push | `notify-sweep` is the only sender | Verify a seller token actually gets `new_order`; see §6.2. |
| E2E coverage | `.maestro/customer_checkout.yml` is the only flow | Neither app has a single scripted happy path. Rider handover is money-adjacent. |
| Per-app identity | all three share `assets/icon.png`, `splash-logo.png` | Three identical icons on one phone; a rider taps the wrong one and gets a login loop (§2.4). |
| Deep links | one scheme `zaffit` for all three | Android shows a chooser; `zaffit://order/123` cannot know which app it is for. Documented in `app.config.ts` as a deliberate choice — revisit when the rider app is public. |
| iOS | not built | Nothing structural blocks it; `ios.bundleIdentifier` already varies. |

---

## 3.5 Rider map (ZAFFMAP) — added 2026-11-26

`apps/mobile/src/features/map/` now owns the map: ZAFFMAP branding on the
attribution strip, Makrana–Borawar bounds, a dashed route line, the rider's own
dot, and a single environment variable that points it at self-hosted tiles. The
licence credit stays next to the brand — see `docs/ZAFFMAP.md` for why that is not
negotiable while the data is OpenStreetMap's, and for the tile pipeline.

## 4. What stays shared

`packages/shared` is the only cross-app package and should stay that way:

- `@zaff-it/shared/tokens` — colours, spacing (used by rider `mapHtml.ts` too)
- pricing / fee helpers, order-status vocabulary, Zise types
- nothing in `packages/shared` may import from `apps/mobile/src/features/*`

Per-app but shared by copy, not by package: `LoginOtpScreen` (all three),
`core/api/supabase`, `core/auth`, `core/errors`, `useScreenLoad`, `StaffDock`.
That is acceptable — the variant gate already proves no *console* leaks between
APKs, and the login screen is identical by design.

The one boundary that will hurt later: `MerchantRegistrationScreen` and
`NotificationCenterScreen` live under `screens/customer/` but are needed by the
seller variant (§2.6, §3). Move them to `src/screens/shared/` (or a
`features/account/`) rather than duplicating them.

---

## 5. Decision needed: what is the seller APK *for*?

Today the seller APK is a lean merchant console that cannot shop. The round-30
requirement — *"a seller keeps browsing and buying from other stores while
running his shop"* — is therefore unmet, and `FRONTEND_AUDIT_2026-11-26.md` §2
already records it. Three ways out, and they are not equivalent:

**A. Seller APK = the customer app + Business tab (one line).**
`src/variants/seller/index.ts` → `@/navigation/CustomerApp`. The Business tab
already exists in `CustomerApp` and appears only for accounts holding the
merchant role (`my_roles()`, server-authoritative).
Cost: one line. But the variant gate asserts the opposite — `__tests__/variant-isolation.test.ts` expects seller root `SellerApp` and forbids `CustomerApp` in the seller bundle — so the gate rule has to be rewritten to "seller must *contain* the shopping stack, must *not* contain rider/admin".
Honest consequence: the seller APK then differs from the customer APK only by
name, icon and package id. **If nothing else is added, do not ship it** — two
listings with identical behaviour is a support cost with no upside.

**B. Keep `SellerApp` and add the shopping stack to it.** Same end state as A
with more code and two navigators to maintain. Only worth it if the seller home
must be merchant-first (orders on top) rather than shop-first.

**C. Keep the split and make it earn itself.** A pays out because each app has
surfaces the other does not: seller gets payouts (145), GST invoices (144),
returns, a "new order" alert that actually rings, printing; rider gets location,
batching, COD ledger. This is the only version where three APKs are justified —
and it depends on the held migrations, not on more screens.

**Recommendation:** do **B only for the pilot** (add the shopping stack into
`SellerApp` as a tab, keep the merchant-first home), ship **A** instead of B if
speed matters more than layout, and pursue **C** before the seller listing goes
public. Whatever is chosen, the gate needs a "must contain" rule — the current
gate can only prove what does *not* leak, which is exactly how the seller app
shipped correctly-gated and unusable.

Rider is different: a separate app is justified today (background location,
duty state, handover OTP, COD in hand). Do not fold it into the customer app.

---

## 6. Cross-app plumbing

### 6.1 Deep links
One scheme (`zaffit`) for all three. Fine while rider is sideloaded; before the
seller listing, either give each variant its own scheme (and have the backend
know which app a link is for) or accept the Android chooser.

### 6.2 Push routing — decide before the first seller build
- `device_tokens.expo_project_id` exists (063f) and **nothing writes it**: no
  client code sets it, no RPC takes it.
- `notify-sweep` sends with a single `EXPO_PROJECT_ID` (`index.ts:239`) and the
  receipt pass **deletes** tokens that come back `DeviceNotRegistered`.

Two options, pick one explicitly:

1. **One Expo project for all three apps.** Then the single env var is correct,
   and nothing in the DB changes. Cost: shared update channels and credentials;
   OTA must be branched per variant to avoid shipping one app's JS to another.
2. **One project per app.** Then `device_tokens.expo_project_id` must be written
   at registration and the sweeper must group tokens by project (or use a
   per-project access token), otherwise seller/rider tokens get retired within
   24h of their first failed send.

Before either, prove it: register a seller device, trigger a `new_order` push,
and read `notification_dispatches.status` for that token.

### 6.3 Sessions
All three apps use the same Supabase session and the same `useAppStore.role`.
A user who is both customer and merchant gets `role='merchant'` in the seller
app (correct) and the Business tab in the customer app (correct) — but the seller
app's gate is `role === 'merchant'` from the local store, so a stale local role
can reach the tabs. RLS still refuses the data; the gate is cosmetic, as
documented in `SellerApp.tsx`. Do not "fix" it with a client check — if it is
worth hardening, harden `my_roles()` read on mount.

---

## 7. Ordered checklist

**Now (database, ~1 hour, no money):**
- [ ] Apply `089_rider_offer_response.sql`, `091_financial_authority_and_client_write_guards.sql`, `092_rider_task_transition_rpcs.sql` to prod; probe for `respond_to_delivery_offer`, `rider_accept_task`, `rider_confirm_pickup`, `delivery_offer_declines`, `guard_delivery_task_write`.
- [ ] Re-run `npm run gen-parity` + `scripts/test-sql-*` gates; the rider suites (`rider-offer-response.test.ts`, `financial-authority-guards.test.ts`) should then match prod.
- [ ] Probe: as a `rider`-role test user, `select public.respond_to_delivery_offer(<task>, 'accept')` succeeds and the task moves `assigned → accepted`.

**Now (account, ~1 hour):**
- [ ] Create the two Expo projects; set `EAS_PROJECT_ID_SELLER`, `EAS_PROJECT_ID_RIDER`; build `seller-preview` + `rider-preview`; confirm `updates.url` appears.
- [ ] Decide §6.2 (push) and write the decision in `THREE_APPS.md`.

**Before the first seller install (~1–2 days):**
- [ ] §2.6 registration entry point from `LinkShopScreen`'s `no_shop`.
- [ ] §5 decision applied; variant gate learns "must contain".
- [ ] Distinct icon + splash per variant (§3).
- [ ] Apply `095`/`096`/`097` once R2 keys exist; then verify a photo uploads via the media pipeline.

**Before the first rider shift (~1 day):**
- [ ] §2.4 `NotARiderScreen` (sign out + apply) replacing the OTP loop.
- [ ] §2.5 KYC submit via `submit_verification_request` (`kind='rider'`).
- [ ] Rider location writer: one RPC (`rider_report_location`) + background task; the table exists, nothing fills it.
- [ ] One Maestro flow: duty on → offer accept → pickup → OTP handover → earnings.

**Before money is real:**
- [ ] `145` (seller payouts) — held, needs approval; sellers will otherwise see earnings with no bank path.
- [ ] `144` (GST invoices) — held.
- [ ] Rider payout ledger (§3) — currently arithmetic by hand.
- [ ] Notification centre + support entry in both apps.

---

## 8. How to re-verify everything in this document

```sql
-- production, read-only
select n, case
         when to_regclass('public.'||n) is not null then 'table'
         when exists (select 1 from pg_proc p join pg_namespace s on s.oid=p.pronamespace
                      where s.nspname='public' and p.proname=n) then 'fn'
         else 'MISSING' end
from unnest(array['respond_to_delivery_offer','rider_accept_task','rider_confirm_pickup',
                  'delivery_offer_declines','guard_delivery_task_write','media_assets',
                  'media_upload_sessions','attach_store_product_photo','delivery_batches']) n;
```

```bash
npm run variant:isolation          # what each APK contains
npx expo config --type public      # per-variant manifest (needs APP_VARIANT=…)
grep -rn "rider_locations" apps/mobile/src   # expect: no writer, still true
```

---

## 9. What this document does not claim

- It does not claim prod is otherwise in sync. The probe covers the objects this
  audit needed; a full numbered-migration drift audit (file-by-file against
  `supabase_migrations.schema_migrations`) has **not** been run.
- It does not claim the rider app is close to shippable: with §2.1 unapplied, the
  loop does not close on production regardless of what the app renders.
- It does not claim push works for a second app. Nothing has been sent to a
  seller or rider device yet; §6.2 is a hypothesis with a named probe.

# Production parity — what the deployed database is missing

Checked live against the project the app actually ships with: `zaff-it-prod`
(`mglypwlmwzktxnvlomke`, ap-south-1), the same ref inlaid in
`apps/mobile/.env.production`. Not inferred from the repo — every row below came
back from the live catalogue (`pg_proc`, `information_schema.tables`), the live
edge-function list, or `get_auth_config`.

The repo is at migration **129**. The deployed schema is a patchwork: it has
`082`–`088` and `121`–`123`, and is missing most of `089`–`129` in between. A
client that calls one of those RPCs gets `PGRST202 … function not found`, which
the app shows as a generic failure — the feature looks broken, not unshipped.

## 1. RPCs the app calls that do not exist in production

| Migration | Missing function | Called from | User impact today |
| --- | --- | --- | --- |
| 089 | `respond_to_delivery_offer` | `features/rider/hooks/useRiderTask.ts` | **A rider cannot accept or refuse a delivery offer.** |
| 092 | `rider_accept_task`, `rider_confirm_pickup` | same | **A rider cannot move `assigned → accepted → picked_up`.** |
| 093 | `claim_order_refund`, `complete_refund`, `record_seller_refund_debit` | `razorpay-create-refund`, `razorpay-webhook` | **Refunds are created in Razorpay but never recorded**; seller reversal never happens. |
| 090 | `zaffcoin_summary`, `zaffcoin_issue_coins`, `sum_lot`, `coin_lot_outstanding` | `core/api/zaffcoin.ts`, `AdminCoinVaultScreen` | Coin engine absent; cart preview silently drops the redemption quote. |
| 095/096/097 | `media_is_servable`, `media_owner_usage`, `attach_store_product_photo`, `detach_store_product_photo` | `zise-media-gateway`, `useMerchantInventory` | **Merchant product photos cannot be attached**; media gateway 500s. |
| 125/126 | `is_feature_enabled`, `zone_feature_flags_for`, `clear_zone_feature_flag`, `guard_cod_payment_flag` | `core/flags/featureFlags.ts`, `useKillSwitches` | **The kill switch is inert** — every flag reads as on (fail-open by design), so a broken feature cannot be turned off. |
| 124 | `place_order`, `delivery_fee_for_cart` | `core/api/orders.ts` (**no importer — dead code**) | none yet; do not wire it until 124 is deployed. |
| 091/101 | `guard_delivery_task_write`, `assert_payment_allocations_balance` | triggers only | no client impact; 091 is a write guard worth having. |
| 129 | `platform_house_campaign`, `zaffcoin_issue_coins` | coin funding | blocked on the house-campaign budget decision anyway. |

`get_z_coin_summary` (128), `ledger_health` (122), `tables_without_rls` (123),
`search_products` (088), `record_cod_collection` / `resolve_cod_shortfall` (083),
`compute_cod_risk` / `lift_cod_restriction` (084), `verify_delivery_otp` (085),
`file_appeal` / `my_cod_status` / `resolve_review` (086) and `my_cash_position`
(087) **are deployed** — the Shield work and the COD Vault panels are live.

## 2. Tables the migrations create that do not exist in production

`cancellation_reasons`, `checkout_groups`, `coin_campaigns`, `coin_funding_lots`,
`coin_platform_config`, `delivery_batch_stops`, `delivery_batches`,
`delivery_offer_declines`, `dispatch_decisions`, `dispatch_plans`,
`fulfillment_items`, `fulfillment_packages`, `media_access_logs`, `media_assets`,
`media_legal_holds`, `media_upload_sessions`, `media_variants`,
`payment_allocations`, `zone_feature_flags`.

Referenced by shipped code: `media_assets`, `media_*` (media gateway),
`coin_campaigns` (admin coin vault), `zone_feature_flags` (flags). The rest
(`payment_allocations`, `fulfillment_*`, `checkout_groups`, `dispatch_*`,
`delivery_*`, `cancellation_reasons`) have no caller in `apps/mobile/src` or
`supabase/functions` — dead schema for now, but they are the parents of functions
that reference them, so they still have to be applied as a block.

## 3. Edge-function drift

Deployed but **not in the repo**: `auth-otp-guard` (v7, `verify_jwt: true`).
Unknown code running with the project's secrets — either adopt it into
`supabase/functions/` or delete it.

In the repo but **not deployed**: `admin-set-feature-flag`. That is the writer
behind the admin kill-switch screen, so even once 125/126 land, the console still
cannot flip a flag until this is deployed.

## 4. Configuration gaps that keep users out

- **Online payment is off in the shipped build.** `EXPO_PUBLIC_RAZORPAY_KEY_ID`
  is deliberately unset in `apps/mobile/.env.production`, so the checkout helper
  refuses to open Razorpay and every order is COD. The server side already holds
  `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET`. Enabling
  it is one line plus a rebuild — the public key id is the only missing input.
- **Phone OTP works.** `external_phone_enabled: true`, and the Send SMS hook
  points at `send-sms-hook` with `FAST2SMS_API_KEY` + `SEND_SMS_HOOK_SECRET`
  present. Twilio's own credentials are empty and irrelevant: the hook replaces
  delivery, Supabase still generates and verifies the code.
- **`sms_test_otp` is `123456` for one number, valid to 2026-12-30.** A fixed,
  known code that signs in as that account. Fine for a founder test number, not
  fine as a permanent setting — clear it before launch.
- **No payment provider is configured for e-mail**, which is fine: phone is the
  only channel the app offers.

## 5. Data

`stores` 4 · `store_products` 19 · `profiles` 40 · `orders` 11 ·
`laundry_orders` 2 · `medicine_orders` 0 · `service_zones` 2 · `coupons` 1 ·
`flash_sales` 0 · `shield_reviews` 0.

Software-ready, catalogue-empty. A customer opening the app in Makrana sees four
shops and nineteen SKUs; nothing in this document changes that.

## 6. Re-running this check

The numbers above were read once. To read them again — after the next deploy, or
before the next launch — paste one file into the Supabase SQL editor:

**`infrastructure/audit/prod-parity.sql`** (24 KB, read-only, generated by
`npm run parity:sql`). Every row it returns is an object the repo defines and the
database lacks, tagged with the migration that introduced it. Empty result set =
parity.

It is generated, not written, so it cannot go stale quietly:
`npm run parity:sql:check` runs inside `quality:check` and fails if the committed
query no longer matches the migrations on disk.

Why a paste instead of a CI job: a REST probe cannot tell "no such function" from
"wrong argument list" without risking a call that executes something. A SELECT
against `pg_proc` cannot.

## 7. Apply plan

Order matters — `089` … `097`, then `101`, then `124` … `129`. Every file is
applied as its own transaction (`create_migration` rolls back on failure), so a
bad file stops the run without leaving a half-applied migration behind.

Run the whole block from the repository, not by hand — the exact bytes are the
point:

```bash
npx supabase link --project-ref mglypwlmwzktxnvlomke   # once
npx supabase db push                                    # applies what is pending
npm run functions:deploy                                # then the functions above
```

1. `089` rider offer response → unblocks the rider app.
2. `090` coin funding engine (tables + `zaffcoin_*`) — skip if the house-campaign
   budget is still undecided; nothing else depends on it.
3. `091` write guards, `092` rider task transitions → completes the rider flow.
4. `093` refund execution → money that already left Razorpay gets recorded.
5. `094`–`097` catalogue descriptions, media registry, upload sessions, photo
   attachment.
6. `098`–`104` catalogue intake + checkout groups (data/columns; safe).
7. `121`–`123` already applied — re-running is a no-op only if the files are
   idempotent; skip them rather than re-apply.
8. `124` `place_order` (only if the dead wrapper is about to be wired).
9. `125`–`126` zone flags + enforcement, then deploy `admin-set-feature-flag`.
10. `127`–`129` ledger sequence, wallet expiry visibility, coin credit paths.

Verification after each block:

```sql
-- no client-called function may be missing
select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in
  ('respond_to_delivery_offer','rider_accept_task','rider_confirm_pickup',
   'claim_order_refund','complete_refund','attach_store_product_photo',
   'is_feature_enabled','media_is_servable');

-- and nothing is left without RLS
select * from public.tables_without_rls();
```

## 8. What is genuinely ready

Login (OTP over Fast2SMS), browse, store catalogue, cart, `cart-preview`,
`checkout-create-order`, COD placement, COD Vault, Shield risk/OTP/reviews,
laundry, medicine orders, seller settlements, Zaffy, the admin console, the web
export (`apps/mobile/dist`, `verify:export` green), and the whole 129-migration
repo replayed against real Postgres (143 SQL assertions).

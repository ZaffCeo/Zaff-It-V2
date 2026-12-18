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

| Migration   | Missing function                                                                                     | Called from                                        | User impact today                                                                                                      |
| ----------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 089         | `respond_to_delivery_offer`                                                                          | `features/rider/hooks/useRiderTask.ts`             | **A rider cannot accept or refuse a delivery offer.**                                                                  |
| 092         | `rider_accept_task`, `rider_confirm_pickup`                                                          | same                                               | **A rider cannot move `assigned → accepted → picked_up`.**                                                             |
| 093         | `claim_order_refund`, `complete_refund`, `record_seller_refund_debit`                                | `razorpay-create-refund`, `razorpay-webhook`       | **Refunds are created in Razorpay but never recorded**; seller reversal never happens.                                 |
| 090         | `zaffcoin_summary`, `zaffcoin_issue_coins`, `sum_lot`, `coin_lot_outstanding`                        | `core/api/zaffcoin.ts`, `AdminCoinVaultScreen`     | Coin engine absent; cart preview silently drops the redemption quote.                                                  |
| 095/096/097 | `media_is_servable`, `media_owner_usage`, `attach_store_product_photo`, `detach_store_product_photo` | `zise-media-gateway`, `useMerchantInventory`       | **Merchant product photos cannot be attached**; media gateway 500s.                                                    |
| 125/126     | `is_feature_enabled`, `zone_feature_flags_for`, `clear_zone_feature_flag`, `guard_cod_payment_flag`  | `core/flags/featureFlags.ts`, `useKillSwitches`    | **The kill switch is inert** — every flag reads as on (fail-open by design), so a broken feature cannot be turned off. |
| 124         | `place_order`, `delivery_fee_for_cart`                                                               | `core/api/orders.ts` (**no importer — dead code**) | none yet; do not wire it until 124 is deployed.                                                                        |
| 091/101     | `guard_delivery_task_write`, `assert_payment_allocations_balance`                                    | triggers only                                      | no client impact; 091 is a write guard worth having.                                                                   |
| 129         | `platform_house_campaign`, `zaffcoin_issue_coins`                                                    | coin funding                                       | blocked on the house-campaign budget decision anyway.                                                                  |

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

## 5. Data (read live)

`stores` 4 (all active) · `store_products` 19, all with stock ·
`profiles` 40 · `orders` 11 (3 delivered, 8 cancelled, **0 open**) ·
`laundry_orders` 2 (1 `pending_pickup`, 1 cancelled) · `medicine_orders` 0 ·
`service_zones` 2 · `coupons` 1 (`ZAFFFIRST`, active to 2027-01-26) ·
`promo_campaigns` 1 (`WELCOME_FIRST_ORDER`, active) · `flash_sales` 0 ·
`shield_reviews` 0 · `shield_config` 1 row · `payment_pending` 0.

Roles: 1 admin, 2 merchants, 1 rider, 2 customers, 4 service_providers — so a
delivery _can_ be assigned; it cannot be accepted until 089/092 are deployed.
Vertical delivery fees: grocery 0, laundry 0, medicine ₹69, medicine-at-night ₹99.

Two things a real customer would notice that only the founder can fix:

- **`QA Test Store` is active** and therefore in the customer catalogue next to
  the three real shops.
- **One laundry order has sat at `pending_pickup`** — the ops queue can advance
  it (`set_laundry_status` is deployed); nothing in the app is blocking it.

Software-ready, catalogue-empty: four shops and nineteen SKUs. Nothing in this
document changes that.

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
point. **`npx supabase db push` does not work here**: the CLI applies
`supabase/migrations/`, and this repository keeps its 130 files in
`infrastructure/database/`. The directory is deliberately not a stamp — the
files are numbered and repeatable, and `scripts/check-migration-drift.mjs` reads
them from there. `db push` on this repo would report "nothing to apply" and look
like success.

Two paths that do apply them, both from the repository root:

```bash
# a) one file at a time through psql, each in its own transaction and stopping
#    on the first error (`-1` = single transaction, `ON_ERROR_STOP` = no half-file)
for f in infrastructure/database/{089,092,093,094,095,096,097,101,124,125,126,127,128,129}_*.sql; do
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f "$f" || break
done

# b) one file at a time through the Management API / SQL editor, same order.
#    `create_migration` wraps the statement in a transaction and rolls back on
#    failure, which is why the ReSha seed (§9) went in that way.

npm run functions:deploy   # then the edge functions above
```

`DATABASE_URL` is the pooler connection string from the dashboard (Project
Settings → Database). Ten minutes in the SQL editor, no local toolchain.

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

## 8. Needs the founder, not another commit

| Gap                                                                | Owner action                                                                                                     |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| ~40 pending migrations (rider, refunds, media, coins, kill switch) | apply them one file at a time — `db push` no-ops in this repo, see §7                                            |
| `admin-set-feature-flag` not deployed                              | `npm run functions:deploy`                                                                                       |
| Online payment disabled in the shipped build                       | paste the `rzp_live_…` / `rzp_test_…` **public** key id into `EXPO_PUBLIC_RAZORPAY_KEY_ID`, then `npm run build` |
| `sms_test_otp` = `123456` for one number valid to 2026-12-30       | clear it in Auth → Phone before launch                                                                           |
| `auth-otp-guard` deployed with no source in the repo               | adopt or delete                                                                                                  |
| ~~`QA Test Store` visible to customers~~                           | **done in `135`** — deactivated, `is_demo`, unreachable                                                          |
| House shop registration (`ZAFF-IT Fresh`)                          | sign in as admin with the shop's real number, run `select public.claim_house_store('zaff-fresh-godown');`, then set the real address / GSTIN / FSSAI (still the seed godown's) |
| Catalogue depth (19 SKUs on the house shelf, 10 at ReSha)          | data entry / catalogue ingest — the demo shelves that padded it are gone                                         |
| 3 past orders sit on demo shops                                    | they are history, not trade; leave them or ask support to void them                                              |

## 9. What is genuinely ready

Login (OTP over Fast2SMS), browse, store catalogue, cart, `cart-preview`,
`checkout-create-order`, COD placement, COD Vault, Shield risk/OTP/reviews,
laundry, medicine orders, seller settlements, Zaffy, the admin console, the web
export (`apps/mobile/dist`, `verify:export` green), and the whole 129-migration
repo replayed against real Postgres (143 SQL assertions).

## 10. ReSha Fashion — live, from the founder's own pack

Applied 2026-11-26 as `resha_store_130` (the pack's own five items) and
`resha_refreshments_131` (the prices the founder sent afterwards); the files are
`infrastructure/database/130_resha_store.sql` and `131_resha_refreshments.sql`,
pinned by `apps/mobile/__tests__/resha-store-seed.test.ts` and
`resha-refreshments.test.ts`.

| | |
| --- | --- |
| Store | `resha-fashion` · ReSha Fashion · Makrana Central zone · pincode 341505 |
| Merchant | `+91 92513 61400`, `kyc_status = verified`, no auth user yet |
| Shelf | 10 products, ₹10–₹2,899, all visible through `get_store_catalogue` |
| Categories | Burqa · Abayas · Naqab · Ethnic Wear · Skincare & Home · Mouth Freshener & Supari |
| Policy | Only female visit or contact; home trial in Makrana via a ZAFF-IT rider, rider charges apply |

What the pack did **not** give, and what that costs:

1. **Three prices.** Facial Wipes, Winter Chappal and Pocha Liquid Cleaner are
   still in the pack with `+ Add` and no amount — they stay out, because
   `store_products` refuses a row without a price and a guessed price is what the
   customer is charged. One insert each when the numbers arrive (template in the
   130 header). Soap, saunf and supari were priced by the merchant on
   2026-11-26 and are live: ₹30 / ₹100 (4-pack) · ₹10 · ₹20 / ₹50 — the four-pack
   is the only strike-through in the store, and only because four singles really
   do cost ₹120 on the same screen. Chikni supari is listed as food, so its pack
   needs the FSSAI intake warning and no tobacco/pan-masala variant can be added
   (banned in Rajasthan).
2. **Product photographs for the five sellable items.** The pack has 5 MB design
   renders for the still-unpriced three; the fashion items only exist inside the
   mockup screenshots. Bundling them would put brand photography in the app bundle when
   the media registry (`094`–`097`) is the thing that was built to serve it.
3. **The merchant account.** `owner_user_id` was null; migration 132 makes it
   self-serve — see §11. They sign in with `+91 92513 61400` and tap *Link my
   shop*; nobody should create a second merchant row for them, or the store is
   orphaned from its own catalogue.
4. **Coordinates.** `lat/lng` is the zone centre, not the shop door. Refine from
   the map before quoting delivery distances against it.

## 10a. The handling fee starts as a shadow, not a charge

Applied 2026-11-26 as `handling_fee_shadow` (`infrastructure/database/133_handling_fee_shadow.sql`),
design in `docs/product/handling-fee.md`, approvals in §7 of that file.

Both zones now carry the approved numbers — `handling_fee_paise 900`,
`small_cart_threshold_paise 14900`, `small_cart_fee_paise 1500`,
`handling_waived_for_pro true`, `peak_surcharge_paise 0` — and every order from
this point appends one row to `order_fee_shadow`: what the approved rule would
have charged beside what it actually charged. `order_fee_shadow` is admin-read
only, and the trigger swallows its own errors, so a logging bug cannot drop a
customer's order.

**Nothing is charged yet.** The live fee is still the old ₹5/₹10 block inside
`place_order`. The charge flips on after (a) a week of shadow rows, and (b) the
cart and product page showing the fee as a line, because a fee that first
appears at payment is drip pricing under the CCPA's 2023 guidelines — the
conduct a close rival was fined ₹7 lakh for in December 2025. It also waits on
collapsing the three copies of that fee block (`023`, `025`, `027`) into one
`compute_order_fees()`, so `cart-preview` and the charge cannot disagree.

## 10b. Sellers who do not subscribe now pay per order

Applied 2026-11-26 as `seller_commission` (`infrastructure/database/134_seller_commission.sql`),
design in `docs/product/seller-subscriptions.md` §14.

The rule replaces a flat ₹7 with **5% of the item subtotal, capped at ₹250, plus
18% GST** on the commission — the founder's "₹5 per ₹100". Applied to all four
merchants; `merchants.commission_bps` (the schema's 1000 default and ReSha's 800)
was decorative and is now null, which means "use the 5% rule" and leaves an admin
override available.

| | |
| --- | --- |
| Live from | **2026-12-21** (`charged_from`) — seven days' notice |
| Until then | the flat ₹7 still accrues, so no delivered order goes un-billed |
| Paid plans | `store_has_paid_plan()` returns false for every store today and 0% the moment `seller_subscriptions` has an active row |
| ₹30 order | ₹1.77 total deduction |
| ₹100 order | ₹5.90 |
| ReSha's ₹2,899 suit | ₹171.04 |
| ₹10,000 order | ₹295.00 (cap) |
| Where the seller sees it | the Settlements card: rate, cap, GST, this month's commission on this month's sales, and the date a new rate starts |

The ledger gained no new construct: one `order_credit` per delivered order with
`gross − commission = net`, exactly as before, and a `seller_commission_charges`
row beside it for the GST split the invoice will need.

## 10c. The demo sellers are out; the shelf is not (2026-11-26)

Applied 2026-11-26 as `demo_sellers_out` (`infrastructure/database/135_demo_sellers_out.sql`).

Four of the five storefronts were seed data, and the home screen was telling
customers "5 verified partners in Makrana" when exactly one seller has onboarded.
Deleting the seed data would have emptied the shelf; leaving it would have kept
the lie. So the catalogue stayed and the sellers left:

| | Before | After |
| --- | --- | --- |
| Storefronts a customer can reach | 5 | **2** |
| Real sellers | ReSha + 4 seeds | **ReSha Fashion** (10 items) |
| House shop | `Zaff Fresh — Apna Fruits Godown` (8 produce) | **ZAFF-IT Fresh**, own merchant row, 16 live items merged from the demo shelves |
| "Verified partners in Makrana" | 5 | **1** (`count_verified_partners()`) |
| Demo shop rows | active | `is_demo`, inactive, products retired (`is_available = false`) |

Three things are worth knowing:

1. **Orders were not edited.** `order_items.store_product_id` references the
   store-product rows, so the demo rows were *retired*, not deleted — the first
   production attempt failed on exactly that foreign key. The 3 past orders on
   demo shops keep their lines, and the `stores` RLS policy now lets a customer
   read a shop **they have ordered from**, even after it is closed, so history
   says what it said when the order was placed.
2. **The house shop is not a partner.** It has its own merchant row
   (`ZAFF-IT Store`), `is_house = true`, and is excluded from the partner count
   and the "stores near you" rail. Its placeholders are on the founder list.
3. **The offline fallback stopped inventing shops.** `FALLBACK_STORES` used to
   list three demo storefronts (one of them a name that never existed anywhere
   else); it now lists the two that do.

Frontend: the partner rail filters `is_demo = false and is_house = false`, the
admin merchant list shows `HOUSE` and `DEMO` chips, and the bundle moved by
−1 KB.

## 10d. No invented phone number, and Zaff Fresh is a seller we register (2026-11-26)

Applied 2026-11-26 as `no_placeholder_phone` (`infrastructure/database/136_no_placeholder_phone.sql`).

Migration 135 had given the house shop `+919999900000` to satisfy a `NOT NULL`
column. That is a fake number on a real business — the kind of placeholder that
later gets dialled by a rider or printed on an invoice. The founder's call: *no
number*, and **Zaff Fresh is our own fruits business, to be operated on this
platform as a seller after we register**.

| | Before | After |
| --- | --- | --- |
| House shop phone (merchant + store) | `+919999900000` | **NULL** |
| `merchants.phone` / `stores.phone` | `NOT NULL` | nullable — NULL means "not registered yet", never a placeholder |
| `is_house` means | "the platform's shop" | **"ours, not yet registered"** — no partner count, no rail, no phone |
| Registering it | nobody could | `select public.claim_house_store('zaff-fresh-godown');` |

**What the handoff does** (admin-only, because a shop with no phone cannot be
claimed by phone matching, and "first person to ask" is how a platform loses its
own storefront): takes the phone from the **signed-in admin's verified
`auth.users` row** — the caller cannot type a number — refuses if that phone
belongs to another shop, sets `owner_user_id`, flips `is_house` off, and writes
an audit row. From that moment ZAFF-IT Fresh is an ordinary seller: it counts as
a partner (`count_verified_partners` → 2), appears in the stores rail, and is on
the ordinary 5% commission rule. No special case for a shop we happen to own —
the ledger and the payout report must not need to know who owns a shop.

Verified against real PG: placeholder count 0, both columns nullable, claim
attaches the account and phone, second claim refused (`not_a_house_store`), a
taken phone refused (`phone_taken`), partners 1 → 2 after claiming.

**To do it:** sign in on the founder account (needs the `admin` role), then run
The one line above. After that, set the shop's real address, GSTIN and FSSAI —
those are still the seed godown's.

## 11. How a shop puts its own products up

Applied 2026-11-26 as `merchant_self_serve_catalog_132`
(`infrastructure/database/132_merchant_self_serve_catalog.sql`). Three blockers
were in the way, and only the last one was a screen:

| Blocker | Before | Now |
| --- | --- | --- |
| Nobody owned a shop | `merchants.owner_user_id` null, so `is_merchant_owner_of_store()` was false for every human | `merchant_claim_account()` links the account whose **OTP-verified phone** matches `merchants.phone` |
| `products` was admin-only | a merchant could not create a product at all | `merchant_create_product()` does find-or-create with the shared product row |
| No form | `MerchantInventoryScreen` only stepped stock | **+ Add product** on the inventory screen, and a *Link my shop* door in the seller build |

### What Rehana and Shabana do

1. Install the seller build (or switch to the shop workspace) and sign in with
   **+91 92513 61400** — the number on the merchant row.
2. Tap **Link my shop**. The app calls `merchant_claim_account()`; the server
   matches the verified phone, writes `owner_user_id`, adds the `merchant` role
   and leaves every other role alone. One shot: a second account cannot take it.
3. **Inventory → + Add product**: name, MRP, selling price, unit, stock,
   category. Prices are typed in rupees and stored in paise (`rupeeInput.ts`),
   and the shelf row gets its `inventory` row in the same call, because a store
   product without stock is invisible in `get_store_catalogue`.

### What the model refuses, on purpose

- **No merchant INSERT policy on `products`.** It is one shared table; a policy
  could not reuse an existing row, could not stop a shop editing another shop's
  product, and would let duplicate SKUs in. Hence the SECURITY DEFINER function.
- **No duplicate names per shop** (`name_already_on_shelf`) — two "Silk Naqab"
  rows at different prices is a support ticket, not a feature. Same name at a
  *different* shop reuses the shared row, which is what keeps cross-shop price
  comparison honest.
- **No price above MRP**, no negative stock, no unexplained CHECK-constraint
  error: each refusal is a sentence the shop can act on.
- **No photo upload yet.** `primary_image_asset_id` and
  `attach_store_product_photo()` are in 097, still undeployed. The form says a
  photo can come later rather than shipping an upload that cannot be served.
- **No new categories.** A category is a platform taxonomy; a blank field lands
  in `Other`, created once and shared.

### Bundle cost

The sheet and the link screen are `React.lazy` (a shop opens them twice a week;
a customer must not parse them on cold start). The four-language dictionary for
the ~31 new strings is *not* splittable — the customer build can reach the
merchant persona — so the entry budget moved 6566 → 6580 KB and the dist budget
7420 → 7444 KB, each with the reason written beside it in `verify-export.mjs`.

---

## 10e. A seller can register, try Pro free for 14 days, and see the ladder (2026-11-26)

The last piece the founder asked for in *"seller registration and 14 days free
trial and plan sector wagera catalogue etc sab banao"*. Registration already
existed (`register_as_merchant`, 037); migration **137** adds everything after
it.

### What the seller now sees

1. Register → merchant persona → the dashboard opens with a **Plan card**:
   *"Start 14-day free trial"* when the trial is untouched, *"13 days left in
   trial"* while it runs, *"On Growth"* once paid, each with the shop's item
   count against its ceiling and the live commission line (5% → 0%).
2. The card opens **Plan & trial** (lazy sheet): the four tiers, a 1/3/6/12-month
   selector, GST-inclusive totals, and one honest CTA per tier — *"Request
   Growth"*, followed by *"we send a payment link; the plan starts the day it is
   paid"*.
3. Starting the trial is one tap: `start_seller_trial` writes a Pro `trialing`
   row, and `store_has_paid_plan` makes commission 0% for fourteen days from that
   same row. A second trial is impossible — the database holds an `EXCLUDE`
   constraint, so no client and no future admin screen can hand one out.

### Why a request instead of a checkout

There is no Razorpay Autopay mandate in this build — no live key, no webhook, no
subscription product. A "Subscribe ₹649" button that collected nothing would be
worse than a queue: the seller pays by link, an admin calls
`activate_seller_plan(request_id)`, and the `active` row starts. When Autopay
lands it becomes the webhook's last step; the seller-facing flow does not change.

### The ceiling, and why it is a trigger

`trg_store_products_plan_limit` counts a shop's items before every insert and
refuses the one past its plan: free 30, Starter 30, Growth 150, Pro 500, Elite
unlimited. Verified against a real Postgres (`scripts/test-sql-seller-plans.mjs`,
now part of `npm run test:sql`): a Growth shop lists 40 items without complaint,
a free shop stops exactly at 30, and **ZAFF-IT Fresh keeps its 151 seeded items**
because the trigger gates inserts, never deletes. Nothing sweeps a live catalogue
away because a price card says 30.

### Cost

The 32 new strings × 4 locales ride in the entry bundle (the customer build can
reach the merchant persona); the sheet itself is `React.lazy`. Budget raised
6566 → 6620 KB entry with the reason beside it in `verify-export.mjs`.

---

## 10f. A browser cannot move money (2026-11-26, migration 138)

The founder's rule — *"koi browser se manipulate ya fraud ya cheat na kar sake,
har paise wali cheez server side"* — was **not** true in production when this
started. Full model and reasoning: `docs/security/SERVER_AUTHORITATIVE_MONEY.md`.

**The hole.** `073` granted `INSERT, UPDATE, DELETE` on every public table to
`authenticated`, and the `orders` RLS policy scopes the *row*, never the
*columns*. Amounts were frozen; `status` was not. So:

```
PATCH /rest/v1/orders?id=eq.<the shop's own order>   {"status": "delivered"}
```

fires `trg_settle_on_delivered` and `trg_seller_earnings` — a settlement for a
delivery that never happened, from a merchant's ordinary session. `091` had
revoked that UPDATE once; a later blanket grant restored it. **A revoke is a
snapshot, a trigger is a rule.**

Two smaller ones of the same shape: `rider_tips` accepted a direct INSERT (any
amount, any rider, skipping the ₹10–₹2,000 bound and the ownership check) and
`return_requests` accepted one, skipping the return window and dedupe rules.

**The fix.**

| Change | Effect |
| --- | --- |
| `merchant_set_order_status()` | The shop's only door to an order: transition table, timestamps, `release_inventory()` per line on cancel. `delivered` is not in its vocabulary. |
| `trg_orders_client_write_guard` | Refuses any `orders` write whose session role is `authenticated`/`anon`. A future blanket `GRANT` cannot reopen it. |
| Revokes on 18 tables | `orders`, `order_items`, `rider_tips`, `return_requests`, `payments`, `refunds`, `wallet_ledger`, settlements, coin/ad/subscription tables — clients read, functions write. |
| `guard_store_product_price_ceiling` | A shelf price can no longer exceed its own MRP (on INSERT as well as UPDATE) — "MRP ₹999, yours ₹499" is a claim about someone else's product. |

**Found while proving it:** the merchant app sent `status='packing'`, which the
`orders_status_check` CHECK constraint rejects — so the shop's "Packing" button
had *never* worked. The RPC now names `preparing` and the app maps
`packing → preparing` in one place.

**Proven:** `scripts/test-sql-client-cannot-move-money.mjs` (22 assertions, in
`npm run test:sql`) runs the attacks as the real `authenticated` role and the
shop's legitimate flow beside them, including a re-granted `UPDATE` still being
refused by the trigger. `apps/mobile/__tests__/client-cannot-move-money.test.ts`
guards the client half. Applied to prod and verified: `has_table_privilege` is
false for every write on those tables, the RPC is executable, both triggers
exist, and the 11 live orders are untouched.

**Deployment order matters this once:** the database and this build ship
together. If the migration lands first, an old app's Accept/Ready buttons fail
(they were writing `orders` directly); the new build is already in this branch.

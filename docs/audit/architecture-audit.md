# Architecture audit — 2026-11-26 (`b901aa2`)

Classification is by _evidence in the code_, not by what a screen looks like. `UI_ONLY`
means a screen exists and the behaviour behind it does not.

## Module map

| Module                     | Status                  | Evidence / why                                                                                                                                                               |
| -------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication (phone OTP) | **PARTIAL**             | Supabase Auth + `send-sms-hook` implements Fast2SMS (route, sender, template, dry-run). Blocked on DLT registration, not code                                                |
| Users / profile            | IMPLEMENTED             | profile screens, `zaffIdTheme`, RLS-scoped reads                                                                                                                             |
| Products & catalogue       | IMPLEMENTED             | 136 tables incl. offers per store, intake queue, `catalog-ingest`/`catalog-enrich`                                                                                           |
| Categories                 | IMPLEMENTED             | tiles navigate to real listing pages (#275)                                                                                                                                  |
| Search                     | IMPLEMENTED             | `search_products` RPC, trigram + synonyms (015/016), store scoping, sponsored slots, cursor paging                                                                           |
| Cart                       | **PARTIAL**             | local state + `cart-preview` + tested multi-store planner; **UI is single-store** — the "different seller" dialog still exists                                               |
| Checkout                   | IMPLEMENTED             | `checkout-create-order` + pro/ad siblings, idempotent, `checkout_groups`                                                                                                     |
| Pricing                    | IMPLEMENTED (server)    | totals come from `cart-preview`; fee/discount logic is SQL. Client never computes a payable                                                                                  |
| Inventory                  | **PARTIAL**             | `available_to_sell` per offer; "reservation" appears in 7 migration files, but there is **no explicit reserve/release RPC pair** and no expiry sweep for abandoned checkouts |
| Orders                     | IMPLEMENTED             | `orders`, `order_items`, status CHECK constraint at DB level, `order-lifecycle` function, tracking + invoice + rating screens                                                |
| Payments                   | **PARTIAL**             | Razorpay create/refund/webhook all exist and verify signatures; no live key, and no automated reconciliation job                                                             |
| Refunds                    | PARTIAL                 | `razorpay-create-refund` + `ReturnRequestModal` + disputes table; refund _engine_ (eligibility, partial, status ladder) is not a module                                      |
| Seller                     | IMPLEMENTED             | merchant screens, approvals, store editing partially                                                                                                                         |
| Rider                      | PARTIAL                 | delivery OTP + task lists; rider app is a variant, not a separate product                                                                                                    |
| Delivery                   | PARTIAL                 | two tiers (Kwick / Same Day) are real and distinct; assignment is manual-ish, no routing engine (ETAs are not invented — correct)                                            |
| Wallet / ZaffCoin          | PARTIAL                 | `core/api/zaffcoin.ts` + ledger references; no UI-level ledger view, no expiry policy visible                                                                                |
| Notifications              | PARTIAL                 | order SMS via `notify-sweep`; no preference centre, no push                                                                                                                  |
| Support                    | IMPLEMENTED             | support tickets + Zaffy chat                                                                                                                                                 |
| Serviceability             | **PARTIAL**             | zones + pincode tables exist; no `Serviceability` module, no explicit "can this basket be delivered now" resolver                                                            |
| Marketing                  | PARTIAL                 | welcome offers, sponsored search slots, ads checkout; no campaign scheduling                                                                                                 |
| **Analytics**              | **IMPLEMENTED (new)**   | `core/analytics`, 6 events, 4 wired. No backend transport yet — by design                                                                                                    |
| **Settlements**            | **MISSING as a module** | "settlement" appears in 15 migrations; there is no seller payable statement, no commission run, no reconciliation report                                                     |
| **Double-entry ledger**    | **PARTIAL**             | 36 files reference a ledger; entries are written by checkout/refund paths, but there is no enforced balance invariant test                                                   |
| Feature flags              | MISSING                 | not needed at this scale; a `zone_flags` table is the cheap version                                                                                                          |
| **E2E tests**              | **BROKEN (never run)**  | `.maestro` flows exist; the workflow says nothing has ever run them — no `EXPO_TOKEN`                                                                                        |

## Duplication and size

| Finding                                        | Number                                                       |
| ---------------------------------------------- | ------------------------------------------------------------ |
| Giant files over 800 lines (budgeted)          | 2: `CustomerHomeScreen` (808), `UniversalSearchScreen` (821) |
| `LoginOtpScreen`                               | 1,118 lines — largest file, next extraction target           |
| Colour literals outside theme files            | 191 in 53 files — ratcheted, cannot grow                     |
| `any` / `@ts-ignore`                           | 6 / 10 — not CI-enforced                                     |
| Compiler warnings (`set-state-in-effect` etc.) | 70 — non-blocking, but they are real render-cost signals     |

## Security review

**Holds:** service-role key never imported into the app; RLS on every real table;
`grant-hygiene` (no anon EXECUTE on money RPCs); webhook signature verification; no
secrets in the repo (the Sentry DSN is absent by design and read from env); phone numbers
redacted before any log or analytics sink.

**Open risks, ranked:**

1. **No rate limiting on OTP send beyond the function's own guard** — SMS pumping is a
   real cost attack vector in India. Verify the per-number window before launch.
2. **`/health` is public and unauthenticated** — intentional (a monitor has no token),
   low value to an attacker, but it should be excluded from any WAF blocklist confusion.
3. **Ledger invariants are not tested.** A double-entry system whose balance is not
   asserted in a test is a spreadsheet. Highest-value database work available.
4. **Inventory reservation has no expiry sweep** — an abandoned checkout can hold stock
   indefinitely if any path writes a reservation.
5. **No dependency-update automation** — supply-chain drift is silent.

## Verification limits (stated, not hidden)

Local: typecheck, 1,014 node assertions, 77 component tests, structure/lint/format/i18n/
theme guards, web export — all run. **Not run here:** SQL tamper suites and deno checks
(they run in CI with Postgres 16 and Deno available); Maestro E2E (needs an APK + token);
and no live Supabase project was touched.

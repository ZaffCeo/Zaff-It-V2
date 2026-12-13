# Feature gap report — the eight engines, 2026-11-26

Status names are the founder's prompt's own: IMPLEMENTED / PARTIAL / UI_ONLY / MISSING /
BROKEN / NOT_REQUIRED_YET.

## A. Serviceability engine — MISSING as a module, PARTIAL as data

Data exists: zones, pincode ranges (26 migrations reference zones, 11 pincode). There is
no single resolver that answers _"can this basket go to this address, in this tier, right
now, from these stores"_. Today the question is answered in pieces: store `is_open`, zone
membership, and per-product `available_to_sell`.

**Gap:** one SQL function `resolve_serviceability(address, basket)` returning
`{ok, tier, stores, blockers[]}`. **Effort:** 1–2 days. **Why first:** every checkout bug
report ("order nahi ho raha") is this question asked in the dark.

## B. Inventory engine — PARTIAL

`available_to_sell` is authoritative and server-side, which is the hard part and it is
done. Missing: atomic reservation with expiry, release on cancel, and a movement history.

**Gap:** `reserve_stock(order)` / `release_stock(order)` with `FOR UPDATE`, a
`stock_reservations` table with `expires_at`, and a sweep in `notify-sweep`. **Effort:**
3–4 days. **Blocker for:** concurrent ordering on high-demand SKUs (milk, eggs) on a
Sunday morning.

## C. Pricing engine — IMPLEMENTED server-side, one gap

Totals are computed once, in SQL, in paise. No screen duplicates the maths. Missing:
platform-funded vs seller-funded discount attribution in the totals row (needed for
settlement), and coupon stacking rules if more than one coupon ever applies.

## D. Order engine — IMPLEMENTED, one soft spot

Statuses are constrained in the database and moved by `order-lifecycle`. Missing: a
single transition table (allowed from → to) so an invalid transition fails loudly rather
than being guarded by scattered `if`s. **Effort:** 1 day, mostly tests.

## E. Payment engine — PARTIAL (credentials, not code)

Create / refund / webhook exist; signature verified; webhook is idempotent. Missing: live
keys (KYC), reconciliation job (daily: Razorpay settlements vs `payments` rows), and
failed-payment retry UX.

## F. Refund & cancellation engine — PARTIAL

`ReturnRequestModal`, `disputes` table, refund function. Missing: eligibility rules in one
place, partial refunds, refund status ladder surfaced to the customer, inventory
restoration on refund.

## G. Settlement engine — MISSING

No seller payable statement, no commission run, no period close. This is the engine that
decides whether a shopkeeper trusts Zaff-It with their month. **Effort:** 4–5 days
(includes the ledger work below). **Cannot ship to a second city without it.**

## H. Financial ledger — PARTIAL

Entries are written on the checkout and refund paths. Missing: balance invariant tests,
reversal entries for adjustments, COD collection and ZaffCoin liability rows.

**Gap:** a `ledger_entries` invariant test (sum of debits == sum of credits per order,
per day) run in the SQL suite. **Effort:** 2 days including tests. **Highest value per
hour in this document**, because it converts "we think the money is right" into "the
database refuses to be unbalanced".

## Cross-cutting gaps

| Item                 | Status                                                                          |
| -------------------- | ------------------------------------------------------------------------------- |
| E2E (Maestro)        | BROKEN — flows exist, never executed (no `EXPO_TOKEN`)                          |
| Analytics transport  | MISSING (events collected, nowhere to send — intentional until Umami/GlitchTip) |
| Multi-store cart UI  | PARTIAL — planner + checkout_groups ready, UI single-store                      |
| Notifications        | PARTIAL — transactional SMS only                                                |
| Rate limiting on OTP | UNVERIFIED — verify before launch                                               |

## Prioritised plan (next commits, in order)

1. **`resolve_serviceability`** — one question, one answer; unblocks honest checkout errors.
2. **Ledger invariant test** — no new feature, just proof the money balances.
3. **Reservation + expiry sweep** — concurrency safety on the SKUs that matter.
4. **Multi-store cart wiring** — planner is ready; this is the founder's biggest promise.
5. **Order transition table** — small, prevents a class of support tickets.
6. **Settlement statement** — required before city two.
7. **Maestro in CI** — one journey, `EXPO_TOKEN` in secrets.

Items 1–3 are database work and are **not** startable without a Postgres to test against;
the repository's SQL suites run in CI, so each ships with its migration + test in one PR.

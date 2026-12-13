# Zaff-It — system architecture (as built, 2026-11-26)

Every number below was counted from the repository at `b901aa2`, not remembered.

## Shape: modular monolith, three deployables

```
apps/mobile            Expo RN (customer | seller | rider variants) + web export
  src/features/*       feature-first: home, cart, search, orders, services, seller, rider…
  src/core/*           seams: api, auth, cart, errors, logging, analytics, navigation, theme
  src/screens/*        screen composition (customer, merchant, admin, rider)
packages/shared        tokens, palette/theme engine, shared pure helpers
supabase/
  functions/*          17 edge functions (Deno) — the only server we own
  ../infrastructure/database/*.sql   120 migrations, 136 tables, ~200 SQL functions
```

The mobile app never computes money, never trusts a stock number, and never decides
fulfilment. Those three rules are enforced by _where the code lives_, not by convention:
`cart-preview` and `checkout-create-order` are the only paths that produce a payable
amount, and the feed's `available_to_sell` comes from the server.

## Request flows

**Catalogue → feed.** One RPC (`get_store_catalogue`-family) returns product + offer +
`available_to_sell`; the client pages it with a cursor, dedupes per page, and plans slot
styles locally (`features/home/feedPlan.ts`). Ranking below the store level happens
client-side over rows already in memory — deliberately, because it costs one query
instead of N.

**Cart.** Local state (`store/useAppStore`), server quote (`cart-preview`), and a planner
(`features/cart/logic/multiStorePlan.ts`) that decides single-ride vs split delivery.
The planner is pure and tested; the cart is still single-store at the UI level, which is
the largest open functional gap.

**Checkout.** `checkout-create-order` (and its pro / ad siblings) validates eligibility,
lines, stock and totals server-side, is idempotent by key, and writes `checkout_groups`
for multi-store baskets.

**Payments.** `razorpay-create-refund` + `razorpay-webhook`. The webhook verifies the
signature with `RAZORPAY_WEBHOOK_SECRET` and is the only thing that may mark an order
paid — a client-side success callback is treated as a hint, never proof.

**Observability.** `core/logging` (one seam, phone redaction, Sentry-protocol transport),
`core/analytics` (six typed events, bounded buffer, no transport yet), and a `/health`
edge function for uptime checks.

## Data layer

| Fact                          | Count                                                                                                             |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Migrations                    | 120 (versioned, forward-only)                                                                                     |
| Tables                        | 136                                                                                                               |
| Tables with RLS enabled       | 132 of 136 created names; the 4 apparent misses are regex artefacts (`if`, `private`, …) — verified by inspection |
| SQL functions/RPCs            | ~200 unique definitions                                                                                           |
| Edge functions                | 17                                                                                                                |
| Idempotency references in SQL | 42                                                                                                                |
| Ledger references             | 36 files                                                                                                          |

Money is integer paise end to end; formatting is centralised in `packages/shared`.

## What this architecture deliberately is not

- **Not microservices.** One Postgres, one function runtime. Correct for one city.
- **No Cloudflare Workers in the commerce path.** Cloudflare carries the web export and
  R2 presigning; orders must not depend on it.
- **No client-side pricing, ever.** If a screen needs a number, it asks the server.

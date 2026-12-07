# ZAFF-IT ARCHITECTURE BOUNDARY POLICY

**Mandatory repository-wide engineering standard. Applies to all current and future development.**

Enforced by `scripts/check-boundaries.mjs` (gate `boundaries` in `npm run verify`).
Written 2026-11-26. Every rule below is either machine-checked or explicitly marked
`MANUAL` with the review step that covers it.

---

## Why this document exists

Every serious incident in this repo so far has been a **layer violation**, not a bug:

| Incident | Layer violated | Consequence |
|---|---|---|
| `?role=admin` demo session | AuthN/AuthZ in frontend | Any browser could become an admin |
| Rider screen accepted any 4 digits | Delivery verification in frontend | Undelivered orders marked complete |
| `cod_cash_collected: true` | Financial assertion from client | Riders had to lie or abandon orders |
| COD totals computed in the cart | Pricing in frontend | Client-supplied money reached the server |
| Service-role key in app code | Secrets in a shipped bundle | Full database compromise |

None of these were typos. Each was a **decision made in the wrong layer**, and each
survived review because nothing in the build enforced the boundary. This policy is
that enforcement.

---

## 1. Frontend responsibilities

Frontend is responsible **exclusively** for:

- UI and presentation
- User interaction
- Navigation
- Local UI state
- Input collection
- Basic UX validation (format, required-ness, length)
- API communication
- Displaying server-authoritative responses

Frontend is **NEVER** the authority for:

| Domain | Authoritative owner |
|---|---|
| Product pricing | Database (`compute_cart_totals`, price tables) |
| Final payable amounts | Database (`create_checkout_order`) |
| Discounts and coupons | Database (`apply_promo`, coupon tables) |
| GST calculations | Database (money module, server) |
| Wallet transactions | Database (`wallet_*` RPCs, append-only ledger) |
| ZaffCoin transactions | Database (`zaffcoin_*` RPCs) |
| COD eligibility | Database (`my_cod_status`, `compute_cod_risk`) |
| Fraud risk decisions | Database (`compute_cod_risk`, `shield_*`) |
| Authentication authorisation | Supabase Auth + `user_roles` + RLS |
| Merchant/admin permissions | `is_admin()` / `has_role()` + RLS |
| Payment verification | Edge function + gateway webhook |
| Inventory reservation | Database (`reserve_stock` and triggers) |
| Delivery verification | Database (`verify_delivery_otp`) |
| Financial settlements | Database (`settle_*`, `shield_cod_collections`) |

**The test for any frontend value that influences money or access:**
*If this number were changed by a hostile client, what would break?*
If the answer is "money" or "access", the number must come from the server.

---

## 2. Backend responsibilities

Backend owns:

- Authentication and authorisation enforcement
- Business rules
- Pricing and checkout
- Fraud detection
- COD risk decisions
- Order lifecycle
- Payment processing
- Inventory reservations
- Delivery verification
- Wallet and ZaffCoin transactions
- COD ledger and reconciliation
- Merchant settlements
- Audit logging
- Rate limiting and abuse prevention

Backend must **NEVER** contain:

- React components
- UI rendering logic
- CSS and screen styling
- Client navigation
- Device-only presentation state

---

## 3. Database responsibilities

The database owns persistent authoritative records:

- Users and roles
- Products and prices
- Inventory
- Orders and order snapshots
- Payments
- Wallet ledger
- COD ledger
- Fraud events
- Audit history

All sensitive tables must be protected by the combination of:

1. **RLS** — row visibility (who may see which rows)
2. **SQL privileges** — table/function grants (`GRANT`/`REVOKE`, including `PUBLIC`)
3. **Constraints** — `CHECK`, `UNIQUE`, foreign keys, generated columns
4. **Transaction controls** — `SECURITY DEFINER` where needed, advisory locks for
   serialisation, `FOR UPDATE` for read-modify-write

A table with RLS but open grants is protected only by convention. A view has **no
RLS** in PostgreSQL — it must gate itself with a `WHERE` predicate (see §7).

**Views re-grant PUBLIC on create.** `drop view` followed by `create view` restores
Postgres' default `GRANT SELECT TO PUBLIC`. A migration that creates a view and
revokes in two separate transactions leaves the window open — this happened during
Shield deployment and was caught only by re-querying `has_table_privilege` after the
fact. Always issue `create view` and `revoke … from public` together, and verify the
grant afterwards rather than assuming the revoke landed.

---

## 4. Shared package policy

`packages/shared` may contain:

- Pure functions
- TypeScript types
- API contracts
- Request/response schemas
- Currency formatting
- Non-sensitive constants

Never place in shared packages:

- Secrets, keys, tokens
- Privileged security decisions
- Anything that must differ between client and server

**`packages/shared` is bundled into the client.** Treat every byte as public.

---

## 5. Timezone policy (India)

Zaff-It operates in India. **All business-day boundaries are IST (`Asia/Kolkata`,
UTC+05:30), never UTC.**

- **Database:** `(ts AT TIME ZONE 'Asia/Kolkata')::date` — never bare
  `ts::date = current_date`. A `timestamptz` cast to `date` uses the session
  `TimeZone`, which is UTC on Supabase, so "today" would begin at 05:30 IST and
  every order between midnight and 05:30 would be counted against the previous day.
  Established in migrations 024, 031, 032, 033, 069; enforced by this gate.
- **Application code:** display in IST; store `timestamptz` (never naive
  `timestamp`). Date formatting goes through the shared money/date helpers, not
  ad-hoc `toLocaleString` in a screen.
- **Settlement and deposit cut-offs:** IST, with the cut-off hour configurable
  (`ops_rider_payout_config.cod_deposit_hour_ist`).

Reference implementation:

```sql
-- Correct
where (placed_at AT TIME ZONE 'Asia/Kolkata')::date
    = (now()      AT TIME ZONE 'Asia/Kolkata')::date

-- Wrong: UTC day, off by 5h30m
where placed_at::date = current_date
```

---

## 6. Enforcement — for every new feature

1. **Identify the correct architectural layer.**
2. **Keep business logic server-authoritative.**
3. **Validate all untrusted client inputs** (Zod at the edge, constraints in the DB).
4. **Apply database permissions** (RLS + explicit grants, revoking from `PUBLIC`).
5. **Add automated security tests** (static invariant + live tamper block).
6. **Prevent duplicate implementations** (reuse the canonical module).
7. **Review frontend bundles for secret leakage.**
8. **Document intentional exceptions** (in this file, §9).

### Before merging, verify:

> **No critical business or financial decision has moved into the frontend.**

That sentence is the gate. The automated checks below catch the mechanical cases;
the sentence catches the rest.

---

## 7. What the automated gate checks

`scripts/check-boundaries.mjs` runs on every `npm run verify`. It fails the build on:

| ID | Rule |
|---|---|
| `BND-1` | No service-role / `SUPABASE_SERVICE_ROLE_KEY` material in app or shared code |
| `BND-2` | Mobile code must not import from `infrastructure/` or compute price totals locally |
| `BND-3` | Screens must not call privileged RPCs (`resolve_*`, `set_*_config`, `verify_cod_deposit`, …) |
| `BND-4` | No React/JSX/CSS in `supabase/functions/` |
| `BND-5` | Shared package must not import from `apps/` or `supabase/` |
| `BND-6` | SQL migrations must not use bare `::date = current_date` (IST rule) |
| `BND-7` | Views exposed to `authenticated` must gate with a `WHERE` predicate, not a projected column |
| `BND-8` | Every `GRANT` of a privileged RPC must be paired with a `REVOKE … FROM public` |
| `BND-9` | Client code must not send money fields the server re-derives (amount/total/price/discount) |
| `BND-10` | No hard-coded business thresholds in the client (e.g. `150000` COD limit) |
| `BND-11` | Every `create view` in a migration must be paired with `revoke … from public` |

Rules that cannot be machine-checked are `MANUAL` and listed in §9.

---

## 8. Layer map

```
apps/mobile/src/
├── screens/          UI only. No business rules, no money arithmetic.
├── features/         Hooks that CALL the server. No authority.
├── components/       Presentation. Pure.
├── core/api/         Supabase client + config. No secrets beyond the anon key.
└── store/            UI state (cart, language). Not a source of truth for money.

supabase/functions/   Trusted server. Validates input, calls DB, never renders.
infrastructure/database/  Authority. Constraints, RLS, RPCs, triggers, ledgers.

packages/shared/      Pure functions and types. Bundled into the client — public.
```

**Data flows one way:** screen → hook → edge function or RPC → database → response.
The response is rendered, never re-derived. If a screen needs a number the server
did not send, the fix is a new server field, not client arithmetic.

---

## 9. Intentional exceptions (documented)

| Exception | Where | Why it is safe |
|---|---|---|
| `PaymentSelector` compares cart total to a server-supplied threshold | `PaymentSelector.tsx` | The threshold comes from `my_cod_status`; the comparison only decides whether to show a hint. `create_checkout_order` re-decides. |
| Client shows COD disabled state | `PaymentSelector.tsx` | Cosmetic. The order RPC is the gate; a modified client still cannot place a restricted COD order. |
| `formatPaise` used in UI | `packages/shared/money` | Pure formatting. Never used to derive an amount that is sent back. |
| Riders type a cash amount | `RiderDeliveryOtpScreen` | It is a *report* of what was physically collected, validated against immutable `orders.total_paise`. The client never states what is owed. |
| Rate-limit thresholds in edge functions | `supabase/functions/*` | Server-side. Not shipped to the client. |

Anything not in this table is a violation, not an exception. Adding a row here
requires a reviewer to agree the client value cannot influence money or access.

---

## 10. Reviewing a pull request against this policy

1. Does it introduce a number that influences money or access? Where does it come from?
2. Is any privileged RPC called from a screen? (Should be a hook, gated server-side.)
3. Does new SQL have RLS **and** explicit grants revoking `PUBLIC`?
4. Are day boundaries IST?
5. Do new views gate with `WHERE`, not a column?
6. Is there a static test asserting the invariant?
7. Is there a live tamper test if the change touches money, OTP, or permissions?
8. Did anything get duplicated that already exists (order, payment, ledger, OTP)?

If any answer is uncomfortable, the change is not ready.

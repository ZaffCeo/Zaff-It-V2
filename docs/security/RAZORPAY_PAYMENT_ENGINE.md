# Razorpay payment, refund & reconciliation engine

Status: **built and proven locally; not applied to production.**
Scope: the live Razorpay integration only — no second gateway, no replacement of
a working path. Every change extends the functions and tables that already exist.

Written against the eight requirement groups of the payment task, in order. Each
row says what the code does **today**, where the evidence is, and what the
review found missing. "Existed" means it was already correct and was re-proved,
not rebuilt.

---

## 0. What was already there (recon, before any change)

| Piece | Where | Verdict |
| --- | --- | --- |
| Webhook signature | `razorpay-webhook` — HMAC-SHA256 over the **raw** `req.text()` with `RAZORPAY_WEBHOOK_SECRET`, hex→bytes, constant-time compare | Correct |
| Webhook idempotency | `webhook_events (provider, event_type, entity_id)` unique + `payload_hash` + `status` (`processing`/`processed`); a replay returns `{deduplicated:true}` | Correct |
| Capture amount check | `payment.captured` compares `entity.amount`/`entity.currency` with `payments.amount_paise`/`currency` before any write | Correct |
| Monotonic capture | `.not('status','in',…)` guard so a late or replayed event cannot overwrite a refund | Correct (one dead filter — see S12) |
| Late capture | Capture for an order no longer open sets `late_capture_reconciliation` + `order_status_at_capture` | Correct |
| Refund claim-first | `razorpay-create-refund` inserts the `refunds` row (unique `idempotency_key`) **before** the network call; a crash leaves a visible `pending` claim | Correct |
| Refund completion | `complete_refund` (093) marks refund processed, payment refunded, order refunded, closes a `ret_<uuid>` return, writes one seller `refund_debit`, audits | Correct for full refunds |
| COD | `083`/`084`: `shield_cod_collections` (read-only to clients, scoped policy), `record_cod_collection` (rider-own or admin), `resolve_cod_shortfall`, `set_cod_restriction`/`lift_cod_restriction`, `compute_cod_risk` (RTO/cancellation/unreachable signals + configurable caps) | Already implemented — no change made |
| Key hygiene | Key id is public (`EXPO_PUBLIC_RAZORPAY_KEY_ID`, test-key default, production refuses to open without it); key secret and webhook secret exist only in Edge Function env | Correct |

---

## 1. Server-side payment creation

**Required:** start from a validated server quote; verify customer, quote
ownership + expiry; verify/recalculate the payable; create the Razorpay order
server-side; persist local payment rows; store Razorpay order id, exact paise,
INR; return only what Checkout needs; never expose secrets; never trust a
client amount.

**Implementation (existed, 139 + `checkout-create-order`):**
`create_checkout_quote` prices and stores a 15-minute quote; `create_checkout_order`
accepts `p_quote_id` and either charges that quote or refuses `PRICE_CHANGED`
with both totals. The Razorpay order is created with `amount: rpcOrder.total_paise`,
`currency: 'INR'`, `receipt: order_number`, and `notes.order_id/customer_id/payload_hash`.
The idempotent-replay path re-attempts saving the Razorpay reference without
re-reserving stock. The response carries `order_id`, `order_number`, wallet
lines and `payment { provider, razorpay_order_id, amount_paise, currency }` — no
key, no secret, and the amount is the RPC's, never the request's.

**Gap found:** none in this group.

---

## 2. Payment verification

**Required:** verify the Checkout response signature, webhook signature over the
raw body, payment id, Razorpay order id, expected amount, currency, status and
customer/order mapping; never mark paid because the app said so.

**Implementation:**
* Webhook — as in §0.
* **New** `supabase/functions/razorpay-verify-payment`:
  * JWT required, order must belong to the caller (403 otherwise);
  * body is **strict** — the four documented fields only, so a client-supplied
    `amount` is a 400 rather than a silently dropped field;
  * `razorpay_order_id` in the body must equal the value stored on the payment
    row (blocks the cheap-order/expensive-order signature swap);
  * signature recomputed as `HMAC_SHA256(stored_order_id + "|" + payment_id, KEY_SECRET)`
    and compared in constant time (`_shared/razorpay.ts`);
  * `GET /v1/payments/:id` — the provider's `order_id`, `amount`, `currency` must
    all agree; only `captured` is written as captured (`authorized` is reported
    as a hold, `failed` is written as failed with the same monotonic guard);
  * writes `payments.razorpay_payment_id/razorpay_signature/verified_at/status`,
    moves the order `created|payment_pending → placed`, and flags a late capture;
  * audit rows: `payment_verified`, `payment_signature_rejected`,
    `payment_verify_order_mismatch`, `payment_amount_mismatch`, `payment_verified_failed`.
* Client (`web`): the popup result is forwarded to that endpoint; the celebration
  is shown only if the server did not say `provider_failed`, and a
  "confirming with the bank" message is shown when confirmation is pending.
* Client (`native` WebView): the documented `handler` now posts the three values
  (previously it listened for `payment.dismissed` and never reported success) and
  the same server check runs before any celebration.

**Never trusted:** the popup result, the success screen, a client "payment
success" call (no such endpoint exists), a screenshot or a transaction id.

---

## 3. Webhook protection

| Requirement | Implementation |
| --- | --- |
| Signature verification | HMAC-SHA256 over raw body, constant time |
| Duplicate-event protection | `webhook_events` unique on (provider, event_type, entity_id) |
| Idempotent processing | Row claimed as `processing` before side effects; `processed` short-circuits |
| Event-id tracking | Entity id + `payload_hash` recorded (see residual risk R3) |
| Safe status transitions | Monotonic filters on payments; order move restricted to `created|payment_pending` |
| Duplicate handling | Replay returns `{deduplicated:true}` with no writes |
| Out-of-order handling | `payment.captured` after a refund cannot revive the payment; `payment.failed` after a capture is filtered; `refund.processed` after `refund.failed` is terminal |
| Failure logging | Every branch returns a non-2xx on a write failure so Razorpay retries; unmatched payments become `audit_logs` breadcrumbs |
| Retry-safe | No side effect is re-derived from a mutable read; all money writes are guarded UPDATEs |

**Note:** the re-capture filter used to name `partially_refunded`, a value the
`payments.status` CHECK rejected. It is a live guard now (142).

---

## 4. Payment state management

**Required states:** created, pending, authorized, captured, failed, partially
refunded, refunded; separate from delivery; only captured counts as collected;
uncertain states resolved by provider reconciliation.

* `payments.status`: `created | authorized | captured | failed | refund_pending | partially_refunded | refunded` (142 added the last).
* `orders.payment_state` is **derived** from `payments.status` by
  `trg_sync_order_payment_state` (139, extended in 142) and never conflated with
  `orders.status` (fulfilment). A partial refund of a delivered order leaves it
  `delivered` with `payment_state='partially_refunded'`.
* "Only captured counts": `isCollectedStatus()` is the single predicate used by
  the verify function, the reconciliation job and the tests.
* Uncertain states are resolved by §7, not guessed.

---

## 5. Refund engine

**Server-side only:** `razorpay-create-refund` requires a JWT **and** an active
`admin` role in `user_roles`; the entry points are an approved prepaid return
(`return_id`) or a prepaid cancellation already claimed by
`cancel_order_and_refund` (`order_id`). No client-facing refund RPC exists:
`claim_order_refund`, `complete_refund`, `record_seller_refund_debit` and
`payment_refundable_paise` are `service_role`-only, proven by the SQL suite.

| Requirement | Implementation |
| --- | --- |
| Verify original payment | Payment must exist, be `captured`, have a Razorpay payment id |
| Refundable balance | `payment_refundable_paise()` = captured − Σ(pending+processed refunds); checked in the Edge Function **and** enforced by `trg_refund_balance_guard` |
| Prevent duplicates | Unique `refunds.idempotency_key` (claim-first), `X-Refund-Idempotency` + `receipt` sent to Razorpay, replay returns `deduplicated` |
| Partial and full | Razorpay partial refunds (amount < payment) are supported end to end; 142 makes the local state match |
| Original method | `POST /v1/payments/:id/refund` on the original payment id |
| Track id/amount/reason/status | `refunds.razorpay_refund_id`, `amount_paise`, `reason`, `status`, `processed_at`, `initiated_by` |
| Never exceed eligible | Trigger refuses the write; the Edge Function refuses the request; Razorpay refuses the call |
| Audit | `refund_completed` (DB) with amount, cumulative total, payment status and refund id; `razorpay_refund_initiated` (Edge) with actor |

**Seller accounting:** the reversal is now `credited_net × refunded / payment`
computed as a delta against what was already debited, so several partials debit
the seller the full refunded share exactly once. A cancelled, never-delivered
order still has no `order_credit` and therefore no debit.

---

## 6. COD

COD already exists and was audited, not rebuilt:

* **Eligibility / restrictions** — `compute_cod_risk(customer, order, amount, persist)`
  scores `cod_delivered`, `customer_caused_rto`, `unverified_unreachable`,
  cancellations, active COD exposure and account age against
  `shield_config` weights; the return value carries `cash_allowed` and the
  decision (`allow` / `confirm_required` / `block`). Caps are configurable.
* **Repeated fake orders / cancellations** — the RTO and cancellation signals are
  the detector; `set_cod_restriction(customer, days, reason)` applies the
  time-bound block, `lift_cod_restriction` removes it (admin-only).
* **Rider cash collection** — `record_cod_collection(order, collected, method, note)`
  writes `shield_cod_collections` (expected vs collected), requires the task's own
  rider or an admin, and audits `shield.cod_collection_recorded`.
* **Unauthorized changes** — the table is `REVOKE ALL` from `authenticated` with
  `SELECT`-only scoped RLS; every write goes through a `SECURITY DEFINER`
  function.
* **Reconciliation** — `resolve_cod_shortfall` (admin), `rider_has_overdue_cod`,
  `submit_cod_deposit` / `verify_cod_deposit`, and the shield-score trigger on
  shortfall. Deposits are forced to the ledger amount.

No change was required. Residual: the COD engine's own proof suite predates this
task; §8 lists the two COD scenarios that should be added when it is next
touched (they are not payment-gateway blockers).

---

## 7. Reconciliation

**New — 143 + `razorpay-reconcile`.**

* `payments_needing_reconciliation(limit)` (SQL, one definition, testable):
  * `stale_unpaid` — `created` older than 10 minutes,
  * `authorized_hold` — money held, not captured,
  * `captured_without_id` — captured but no provider payment id on record.
  Oldest first, hard `LIMIT`, never lists `failed` or settled payments.
* `razorpay-reconcile` runs every 30 minutes from the **existing** pg_cron
  (`zaff-reconcile-payments`), with `net.http_post` and the token read from
  `ops_payment_reconcile_token` (service-role-only table; no secret in git, none
  in the app). Admin JWTs may also run it manually.
* Per payment it issues **one GET** (`/v1/orders/:id/payments`) and then:
  * capture + amount + currency match → the same monotonic capture the webhook
    performs (order moved to `placed`, or `late_capture_reconciliation` flagged);
  * multiple captured payments / amount mismatch / provider error → an
    `audit_logs` row and **no** state change;
  * authorized-only or no attempts → counted, left for a human (a hold expires
    after 3 days by Razorpay's own rule; capturing it is a business decision).
  * Every run writes `payment_reconciliation_run` with counts.
* No new paid service: pg_cron + pg_net + the existing Edge Function runtime.

---

## 8. Testing

### Automated, run locally (no live money)

| Suite | Assertions | Covers |
| --- | --- | --- |
| `scripts/test-sql-refunds.mjs` (**new**) | 63 | balance cap, partial vs full state, replay idempotency, failed-refund balance return, cancellation remainder, seller debit proportionality, non-refundable payments, role denials, reconciliation work list + limit + token secrecy |
| `apps/mobile/__tests__/razorpay-signatures.test.ts` (**new**) | 9 | forged/odd/non-hex signatures, order-id swap, re-serialised webhook body, wrong secret, amount off by one paisa, currency mismatch, only-`captured`, terminal filter |
| `npm run test:sql` | 26+28+15+18+27+17+12+22+22+76+63 | the whole money surface, unchanged suites still green |

Scenario checklist from requirement 8:

| Scenario | Where it is proved |
| --- | --- |
| Invalid signature | node (forged hex, wrong secret, swap) + `payment_signature_rejected` audit path |
| Modified amount | node (`amountsMatch`) + webhook amount check + `payment_amount_mismatch` audit + 409 response |
| Fake payment-success calls | strict body, JWT + ownership, stored-order-id signature, provider fetch (there is no "mark paid" endpoint) |
| Duplicate webhook | `webhook_events` unique + `{deduplicated:true}` (existing 066 proof) + refund replay test |
| Delayed webhook | late-capture flag + `payments_needing_reconciliation` `stale_unpaid` |
| Failed payment | monotonic `failed` write, no celebration, order stays `payment_pending` |
| Duplicate refund request | unique claim + `deduplicated` return + `X-Refund-Idempotency` |
| Partial refund | 63-assertion suite (state, remainder, seller share, cap) |
| Network retries | claim stays `pending` on timeout; 409 "in progress" keeps `pending`; the webhook resolves it |

### Not yet run (needs a device + Razorpay **test** mode)

1. One live test-mode payment end to end (create → Checkout → verify endpoint →
   webhook) with the test key pair, to confirm the deployed function env.
2. A hand-forged webhook POST against the deployed function with a bad signature
   (expect 400, no write) and with the right signature twice (expect one capture,
   second `deduplicated`).
3. A partial refund in the dashboard's test mode, then `refund.processed` replay.
4. COD: one delivered COD order with a shortfall, then `resolve_cod_shortfall`
   (add these to the COD suite when it is next touched).

**No live deployment of these changes has been made, and none will be without
explicit approval.**

---

## 9. Deploy order (when approved)

1. Migrations in numeric order: **139 → 140 → 141 → 142 → 143**
   (142 replaces three functions and relaxes two CHECKs; 143 adds a token table,
   one function and one cron job).
2. Edge Functions: `razorpay-verify-payment`, `razorpay-reconcile` are new;
   `razorpay-create-refund` is a modified body (retry the deploy — a stale
   function is the money-losing failure mode here).
3. App build (client verification call + native handler fix).
4. Razorpay dashboard (test mode first): webhook endpoint already subscribed to
   `payment.captured`; confirm `payment.failed`, `refund.processed`,
   `refund.failed` subscriptions; confirm the webhook secret matches the function env.
5. Apply in a quiet window — 139 also replaces production's stale pre-090 coin rule (audit S10).

Environment the functions expect: `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`,
`RAZORPAY_WEBHOOK_SECRET`.

---

## 10. Residual risks (known, not hidden)

* **R1 — `authorized` is not auto-captured.** If manual capture is ever enabled in
  the dashboard, an authorized payment expires (and is auto-refunded by Razorpay
  after 3 days) rather than being captured. The reconciliation job reports the
  hold; capturing is deliberately manual.
* **R2 — Reconciliation throughput.** 25 payments per 30-minute run, oldest
  first. A bulk incident (hundreds of stuck payments) needs a manual run with a
  higher `limit` (max 100) or several runs; the job is idempotent so this is safe.
* **R3 — Razorpay's `X-Razorpay-Event-Id` is not stored.** Deduplication is by
  (event_type, entity_id) + payload hash, which is stricter for payment/refund
  events but would collapse two genuinely different `order.paid` payloads for the
  same order into one row (harmless: the second would be a duplicate capture).
  Storing the header would need a column + a webhook change; queued as a
  follow-up, not a blocker.
* **R4 — Return requests are admin-created.** Partial refunds are supported by
  the engine, but a customer cannot open a return from the app; that is the
  existing returns flow, unchanged here.
* **R5 — Seller debit follows the *net*.** A refund reverses the seller's net,
  pro-rata. Platform commission is not re-billed (documented in 093/134); if the
  policy changes, `record_seller_refund_debit` is the one place to change.
* **R6 — Replay of the webhook body.** `payments.webhook_payload` is overwritten
  by the last delivery, and the verify endpoint writes `late_capture_reconciliation`
  there too. The authoritative trail is `audit_logs` + `webhook_events`.

# Edge abuse controls — what exists, what does not (2026-12-15)

Question asked: do we have **IP → token bucket, global limiter, DDoS shield** and
**ACCOUNT → Redis counters, load shedding, CDN edge**?

Short answer: **half of it, and deliberately.** The limiter exists and is
thought-through, but it is **Postgres-backed, not Redis**, it runs on **3 of 22
edge functions**, and there is **no load shedding** and **no CDN config of our
own**. DDoS protection is whatever the platform in front gives us, not something
this repo configures.

Evidence below is from the repo and from production `mglypwlmwzktxnvlomke`
(read-only probes).

## The grid

| Asked for | In the repo? | Where / what | Honest status |
|---|---|---|---|
| **IP token bucket** | Partly | `_shared/rateLimit.ts` — sliding window **per instance**, keyed per user, and `anon:<ip>` when there is no user (IP from `x-forwarded-for` / `cf-connecting-ip`, zaffy-ai:2473) | It is a **sliding window**, not a token bucket, and the per-IP part is only in-memory: a new isolate starts empty, so the effective limit is `limit × instances` |
| **Global limiter** | Yes, per instance | `SlidingWindowLimiter.globalLimit` — one shared bucket per isolate across all keys | Per **instance**, not global across the fleet. The cross-instance number is only whatever the DB limiter enforces, and that is per key |
| **Persistent counters** | Yes (Postgres) | `public.check_rate_limit(key, max, window_sec)` + `rate_limit_events` (006), hardened by 059 (service-role only, advisory lock, per-key GC) and 078 (key charset) | Real, atomic, shared across instances. **Used by 3 functions: geocode-makrana, parchi-ocr, zaffy-ai-assistant** |
| **DDoS shield** | No (of ours) | — | Nothing in this repo. Whatever Supabase/Cloudflare put in front of the API and edge functions is what protects us; we have no rule of our own (no WAF config, no IP deny list, no body-size cap at the edge) |
| **Redis counters** | No — by design | Documented in `docs/PLATFORM_AUDIT_AND_ROADMAP.md` and `docs/ZAFF_SHIELD_AUDIT_AND_PLAN.md` ("free-first", Postgres covers it) | Postgres is the counter store. At pilot volume that is correct; it stops being correct when every checkout writes a rate-limit row |
| **Load shedding** | **No** | — | Nothing rejects or queues under pressure. Three concrete numbers from production: `max_connections = 60`, `statement_timeout = 120000` (2 min), `idle_in_transaction_session_timeout = 0` |
| **CDN edge** | Inherited, not configured | Mobile app is Expo; images are Supabase Storage; uploads go through `r2-presign-upload` (Cloudflare R2) | No CDN config, no cache headers policy, no edge middleware of ours. Whatever Supabase Storage / R2 / Expo's CDN do is the CDN |

## What is genuinely good here

* `check_rate_limit` is atomic (per-key `pg_advisory_xact_lock`), so concurrent
  calls cannot exceed the limit — 059 fixed a real over-spend race.
* It is **not callable by clients**: `EXECUTE` was revoked from `authenticated`
  in 059, because a caller-chosen `window_sec` used to let anyone wipe global
  rate-limit history.
* 078 exists because the key charset guard once rejected `1.2.3.4`, which made
  **every anonymous request 429 forever** — the lesson is recorded in the file.
* `_shared/rateLimit.ts` records a hit even when it refuses, so the "frozen
  limiter" bug (`429` until redeploy) cannot come back.
* Checkout paths carry **idempotency keys** (`checkout-create-order`,
  `order-lifecycle`, `razorpay-*`), which is the control that actually matters
  for double-charging.

## The gaps, in the order I would close them

1. **`idle_in_transaction_session_timeout = 0` with `max_connections = 60`.**
   One abandoned transaction per connection blocks checkout for everyone. This is
   the cheapest real hardening available and it is a setting, not code.
2. **`statement_timeout = 120s`.** An API request that can hold a connection for
   two minutes is not a timeout, it is a queue. The edge functions should have
   their own much shorter budget.
3. **Checkout and auth paths have no limiter at all** (`checkout-create-order`,
   `cart-preview`, `order-lifecycle`, `razorpay-webhook`, the auth endpoints).
   The money path is the one an attacker would hammer. Note that Supabase's own
   auth endpoints already rate-limit at the platform level, which is why abuse
   there has not shown up yet.
4. **Per-instance limits multiply.** 20 concurrent isolates = 20 × the limit.
   Either move the counter to the DB for those paths or accept the arithmetic and
   lower the per-instance number.
5. **No load shedding.** Under pressure nothing returns 503 early; the queue just
   gets longer. A simple "if pool wait > X, shed" rule at the edge is the missing
   piece.
6. **No edge body-size cap / WAF rule of ours.** PostgREST and the edge runtime
   have platform limits; we have not tested them.

## Open items from this page live in `docs/security/OPEN_SECURITY_ACTIONS.md`

## Update — same day, migrations 156 closed gaps 1, 2 and 4

* **Gap 1 and 2 (timeouts)** are fixed: `anon` 5s / `authenticated` 10s
  `statement_timeout`, and `idle_in_transaction_session_timeout = 15s` on the API
  roles. `service_role` and the migration role are untouched.
* **Gap 4 (no limiter on the money path)** is fixed at the table: a
  `BEFORE INSERT` trigger on `orders` enforces 20 orders per customer per 10
  minutes through the same atomic `check_rate_limit`, so every order writer is
  covered.
* Gap 3 (other paths, e.g. `cart-preview`) and gap 5 (load shedding) remain open.
* A new call, `public.security_posture()`, reports the whole posture — including
  the three settings above — as one JSON document.

See `docs/security/HARDENING_2026-12-15.md` for the full pass and what still
needs the dashboard.

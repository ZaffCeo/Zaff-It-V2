# CodeRabbit Full-Repo Audit — Request Brief (PR #59)

## Why this PR touches every source file
CodeRabbit reviews PR changesets. To audit the **entire existing codebase** (not a
feature diff), this PR includes every source file via a one-line audit-trail marker.
The marker will be dropped before merge if the team prefers a clean history.

## What CodeRabbit is asked to audit (whole repo, ~76 files, ~38k LOC)

### Surfaces
1. **apps/mobile/src/** — 68 TS/TSX: 25 customer screens (CustomerHomeScreen 3919 LOC is
   the biggest), merchant/rider/admin screens, zustand store (`useAppStore.ts`), services
   (`supabase.ts`, `zaffy.ts`, `razorpayCheckout.ts`, `otpAuth.ts`), navigation (RootNavigator
   with 4 role roots), i18n (en/hi/hi-Latn 82-key parity).
2. **supabase/functions/** — 15 Deno edge functions: checkout-create-order (server-priced),
   razorpay-webhook (HMAC verify), order-lifecycle, zaffy-ai-assistant (1577 LOC),
   catalog-ingest, qa-auth-bridge, parchi-ocr, r2-presign-upload, cart-preview, etc.
3. **infrastructure/database/** — 44 SQL migrations (not in changeset markers but linked):
   RLS, atomic RPCs, pg_cron sweeps.
4. **worker/** + **packages/shared/** (tokens/types/validation).

### Founder rules (violations = blocking)
- Money math: integer **paise only**, no floats.
- Delivery ETA promise: **25-30 min (Zaff Kwick)** — NEVER 10/15-min promises.
  Operational SLAs (rider escalation wait, proposal TTL, no-show policy) are allowed.
- Every screen needs a back button.
- Twilio and **Firebase are banned**; Supabase phone OTP + Demo OTP only.
- Demo/dev session ids must never reach uuid-filtered Supabase queries.
- Typewriter animation must stay in an isolated overlay (component-level timer state
  caused the PR #53 whole-screen re-render bug).
- Search bar: premium light design — white surface, theme border (#E2E8F0), golden glow, compact h56, 15px input, small icons, full-width (founder update 2026-11-30; dark-carbon retired, sizes tuned Wave 23b).

### Past bugs already fixed (regression check)
- PR #53: screen-level typewriter re-render.
- PR #54: stale coupon on empty basket, UniversalSearch initialQuery never ran,
  invisible typed text (theme text on hardcoded dark pill), dead marketing URLs.
- PR #55–57: search restyle + ETA honesty sweep.

### High-risk audit questions
1. Any paise↔float conversion that can corrupt totals/refunds/settlements?
2. Any RLS gap reachable from the client (tables/policies/RPC security)?
3. Any client-supplied amount trusted by an edge function?
4. Race conditions in stock reservation, COD vault, payouts, ad billing?
5. Secret leakage, CORS misconfig, JWT bypass (besides the approved
   --no-verify-jwt set listed in .coderabbit.yaml: razorpay-webhook, order-lifecycle,
   catalog-enrich, catalog-ingest, qa-auth-bridge, parchi-ocr, geocode-makrana,
   notify-sweep)?
   5a. Per exempt function: is JWT enforcement genuinely unnecessary AND its
       own credential check correct (constant comparison, checked BEFORE any
       data access, honest 401)? Verify each function's auth path individually.
   5b. Are there any functions deployed with verify_jwt=true whose client
       calls would break, or functions missing from the exception list that
       unauthenticated callers reach?
6. Missing error/loading/empty states or swallowed promise rejections?
7. Memory leaks: intervals/Animated loops not cleared on unmount?
8. Navigation: any screen reachable without auth, or role-restricted screen with
   client-only guards?

# ZAFF-IT — Hyperlocal Quick-Commerce Ecosystem

> **"Need It? Zaff-It!"**
> **Company:** ZaffmIND Technology / ZAFF Group
> **Pilot region:** Makrana, Rajasthan (`341505`, 12 km deliverable radius)
> **Model:** merchant-fulfilled pilot → feature-flagged dark-store rollout at 500 orders/day

ZAFF-IT is a single Expo (React Native + Web) codebase serving four roles from one
canonical PostgreSQL schema: **Customer**, **Merchant**, **Rider** and **Admin
Control Tower**. Backend is Supabase (Postgres + RLS + Auth + Realtime + Deno edge
functions); the web surface is served by a Cloudflare Worker.

---

## Live surfaces

| Surface | URL |
| --- | --- |
| **Customer app (web)** | https://zaff-it-v2.ripplebitceo.workers.dev |
| Admin Control Tower | https://zaff-it-v2.ripplebitceo.workers.dev/admin |
| Merchant console | https://zaff-it-v2.ripplebitceo.workers.dev/merchant |
| Rider app | https://zaff-it-v2.ripplebitceo.workers.dev/rider |
| Supabase project | https://supabase.com/dashboard/project/mglypwlmwzktxnvlomke |

Role resolution works through the path prefix (`/admin`, `/merchant`, `/rider`) or a
`?role=` query param. On a device the same build switches dashboards by role.

> **Demo OTP:** until an Indian SMS gateway is configured, phone login runs in demo
> mode and shows the code on screen. It is an explicit opt-in (`EXPO_PUBLIC_DEMO_OTP`),
> never a silent production fallback — see `BACKEND_CONNECT.md`.

---

## Stack

| Layer | Choice |
| --- | --- |
| Client | Expo SDK 57 · React Native 0.86 · React 19 · TypeScript 5.8 · React Navigation 7 |
| State | Zustand (persisted cart, session, zone) |
| UI | design tokens in `packages/shared/src/tokens.ts` (gold `#FFC703`, charcoal `#121416`), `@shopify/flash-list` |
| Backend | Supabase: Postgres 15 + PostGIS, RLS on every table, phone OTP auth, Realtime, Deno edge functions (`supabase/functions/`) |
| Payments | Razorpay (test mode) + COD, HMAC-verified webhook, idempotent checkout |
| Media | Cloudflare R2 presigned uploads |
| Maps | OSM Nominatim geocoding + OSRM routing, proxied and cached server-side |
| AI | Gemini 2.5 Flash — Zaffy assistant, read-only, never mutates prices/stock |
| Web hosting | Cloudflare Workers (`worker/index.ts` serving the Expo web export) |
| Native builds | EAS |

---

## What exists today

**Customer** — home with serviceability-aware address pill, promo carousel, sponsored
(strictly labelled) placements, Zaff Fresh rails, search, Parchi list matcher (text +
OCR), product detail, cart/checkout with free-delivery progress and server-authoritative
totals, one-tap **Order again**, "**Aapka Regular**" repeat-purchase rail, "Did you
forget?" cross-sell, live order tracking, wallet / Z-Coins, orders + printable invoice,
return/refund requests, address book with zone gating, laundry booking, service
marketplace, Request-It (custom sourcing), VIP concierge, referral invite, notifications.

**Merchant** — KOT dashboard, inventory and low-stock intelligence, Khata (credit
ledger), settlements, store profile and hours, ads manager.

**Rider** — duty shift + KYC, assigned tasks, delivery OTP handover.

**Admin tower** — ops board, merchant approvals, catalog review, zones, vault.

Screen-by-screen coverage of the 199 exported Stitch designs lives in
[`docs/stitch/SCREEN_INVENTORY.md`](docs/stitch/SCREEN_INVENTORY.md)
(31 implemented · 108 partial · 60 missing at the last audit).

---

## Architecture

```mermaid
flowchart LR
    subgraph Client["Expo app — 4 role surfaces (iOS · Android · Web)"]
        C[Customer]
        M[Merchant]
        R[Rider]
        A[Admin]
    end

    subgraph Supabase["Supabase (ap-south-1)"]
        AUTH[Phone OTP + JWT]
        DB[(Postgres + PostGIS + RLS)]
        RT[Realtime]
        EF[Deno Edge Functions]
    end

    subgraph External["External services"]
        R2[Cloudflare R2]
        OSM[Nominatim + OSRM]
        RZP[Razorpay]
        GEM[Gemini]
    end

    CF["Cloudflare Worker<br/>Expo web export"]

    CF --> Client
    Client -->|HTTPS + JWT| AUTH
    Client -->|PostgREST + RLS| DB
    Client -->|WebSocket| RT
    Client -->|Idempotent calls| EF
    EF -->|Presigned S3v4| R2
    EF -->|Rate-limited proxy| OSM
    EF -->|HMAC-SHA256| RZP
    EF -->|Read-only| GEM
```

---

## Repository layout

```text
Zaff-It-V2/
├── apps/mobile/                  # Expo app (App.tsx, index.ts, src/)
│   ├── src/screens/{customer,merchant,rider,admin}/
│   ├── src/components/           # PremiumKit, StateViews, EdgeStates, Celebration…
│   ├── src/services/             # supabase, otpAuth, razorpayCheckout, push
│   ├── src/store/useAppStore.ts  # persisted cart / session / zone
│   └── src/utils/                # serviceability.ts (single source of truth)
├── packages/shared/src/tokens.ts # colours, type scale, spacing, touch targets
├── supabase/functions/           # 16 Deno edge functions
├── infrastructure/database/      # 001→060 ordered migrations (apply ALL, in order)
├── worker/index.ts               # Cloudflare Worker: SPA fallback + security headers
├── scripts/check-db-invariants.mjs
└── docs/                         # audits, runbooks, Stitch inventory, API contracts
```

---

## Quickstart

```bash
git clone https://github.com/ZaffCeo/Zaff-It-V2.git
cd Zaff-It-V2
npm ci                    # lockfile is authoritative — do not upgrade deps casually
cp .env.example .env      # fill EXPO_PUBLIC_* only
```

### Run the app

```bash
npm run dev               # Expo dev server — scan the QR with Expo Go / a dev build
npm run dev:web           # browser preview on http://localhost:8081
npm run android           # local native build
```

### Environment

Only `EXPO_PUBLIC_*` values belong in `.env`; they are inlined into the JS bundle at
build time, so changing one requires a rebuild, not just a restart. Service keys
(`SUPABASE_SERVICE_ROLE_KEY`, `R2_SECRET_ACCESS_KEY`, `RAZORPAY_KEY_SECRET`,
`GEMINI_API_KEY`) live **only** in Supabase function secrets — never in the app, never
in git.

```bash
npx supabase login
npx supabase link --project-ref <ref>
npx supabase secrets set R2_ACCOUNT_ID=… R2_ACCESS_KEY_ID=… R2_SECRET_ACCESS_KEY=… \
  RAZORPAY_KEY_ID=… RAZORPAY_KEY_SECRET=… RAZORPAY_WEBHOOK_SECRET=… GEMINI_API_KEY=…
npm run functions:deploy
```

### Database

`supabase db push` creates the baseline; the **full ordered set** in
`infrastructure/database/` must then be applied 001 → 060 — later migrations add the
RPCs, RLS policies, wallet/tier objects and audit fixes the app calls. Canonical
procedure: [`docs/database-migrations.md`](docs/database-migrations.md).
Verify invariants afterwards with `npm run check:db`.

---

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` / `dev:web` | Expo dev server (native / browser) |
| `npm run typecheck` | `tsc -p apps/mobile/tsconfig.json --noEmit` |
| `npm run lint` | ESLint (flat config, TS + react + react-hooks) |
| `npm run check:db` | Schema/invariant checks against migrations |
| `npm run functions:deploy` | Deploy all 16 edge functions |
| `npm run db:push` / `db:reset` | Supabase migrations |
| `npm run eas:build:android:preview` | EAS preview APK |
| `npm run eas:build:android:prod` | EAS production AAB |

---

## Deployment

**Web (Cloudflare Workers).** Worker `zaff-it-v2` builds on `main`: Expo web export into
`apps/mobile/dist`, then `wrangler deploy`. Full runbook, env vars and the lessons that
cost hours: [`docs/DEPLOY_CLOUDFLARE.md`](docs/DEPLOY_CLOUDFLARE.md).

**Edge functions (Supabase).** `npm run functions:deploy`; webhook functions deploy with
`--no-verify-jwt` and verify HMAC themselves.

**Native (EAS).** Profiles in `apps/mobile/eas.json`.

There is no Vercel project any more — hosting moved to Cloudflare Workers, and the
security headers that used to live in `vercel.json` now ship from `worker/index.ts`.

---

## Engineering guardrails

1. **Integer paise only.** Every `*_paise` value is an integer (`₹199.00` = `19900`); no
   float money math anywhere.
2. **UTC in the database, IST in the UI.** `TIMESTAMPTZ` stored in UTC, formatted to
   `Asia/Kolkata` at render.
3. **Atomic inventory.** Checkout reserves stock inside one transaction against
   `available_to_sell = on_hand_qty - reserved_qty`.
4. **Idempotency everywhere.** Checkout, payment initiation and Razorpay webhooks all
   dedupe on `Idempotency-Key`.
5. **No fabricated data.** Ratings, review counts, "X% OFF" badges, delivery promises
   and stock numbers are rendered from real rows or not rendered at all. Demo
   fallbacks are explicitly demo.
6. **Read-only Zaffy.** The assistant can search and guide; it cannot touch prices,
   stock, refunds or dispatch.

---

## Documentation

| Doc | What it covers |
| --- | --- |
| [`docs/DEPLOY_CLOUDFLARE.md`](docs/DEPLOY_CLOUDFLARE.md) | Worker build/deploy runbook |
| [`docs/database-migrations.md`](docs/database-migrations.md) | Applying migrations in order |
| [`docs/API_CONTRACTS.md`](docs/API_CONTRACTS.md) | REST, RPC and edge-function contracts |
| [`docs/BACKEND_AND_API_CONNECTION_GUIDE.md`](docs/BACKEND_AND_API_CONNECTION_GUIDE.md) | Free-tier infra setup, step by step |
| [`BACKEND_CONNECT.md`](BACKEND_CONNECT.md) | Hindi + English backend wiring guide |
| [`docs/ops/OPERATIONS_RUNBOOK.md`](docs/ops/OPERATIONS_RUNBOOK.md) | Daily ops, cron jobs, monitoring, DR |
| [`docs/pipeline.md`](docs/pipeline.md) | Commit → PR → merge → deploy flow |
| [`docs/stitch/SCREEN_INVENTORY.md`](docs/stitch/SCREEN_INVENTORY.md) | Stitch design → implementation map |
| [`docs/security/SECURITY_INFRA_STATUS.md`](docs/security/SECURITY_INFRA_STATUS.md) | Security posture and open items |
| [`docs/BUILD_BACKLOG.md`](docs/BUILD_BACKLOG.md) | Ordered list of what remains |

---

## Licence

Proprietary — ZaffmIND Technology / ZAFF Group. All rights reserved.

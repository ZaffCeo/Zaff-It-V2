# ZAFF-IT — Developer Ecosystem (audit + plan)

Written 2026-11-26 against `main` at `2025fdd`. This is the report the
"master developer tools" brief asked for: what the repository already has, what is
missing, what is _not_ worth adding, and in what order to add the rest.

The rule this document follows: **nothing is installed because it is popular.** Every
row below was checked against `package.json`, `apps/mobile/package.json`,
`.github/workflows/`, `infrastructure/` and `scripts/` first.

## 1. What the stack actually is

| Layer     | Reality (verified)                                                                                                                                    |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| App       | Expo SDK **58.1**, React Native **0.88.1**, React **19.3**, TypeScript **5.8**                                                                        |
| Web build | `expo export -p web` → committed `apps/mobile/dist`, verified by `verify:export`                                                                      |
| State     | **zustand 5** (`useAppStore`), no server-state library                                                                                                |
| Data      | **@supabase/supabase-js 2.120** direct from the app; RPC-first (`checkout-create-order`, `cart-preview`, …)                                           |
| Backend   | Supabase Postgres + 17 edge functions (`supabase/functions/`), schema in `infrastructure/database/*.sql`                                              |
| Infra     | Cloudflare Workers (deploy in `wrangler`), R2 presign via a function, GitHub CI                                                                       |
| UI        | Custom kit (`shared/ui`, `components/`) on `@shopify/flash-list 2.3`, `expo-image`, `reanimated 4.7`, `gesture-handler 3.5`, `safe-area-context 5.11` |
| i18n      | Custom source-text catalog (`i18n/phrases/*`) + `LocalizedText`, 4 locales, CI guard                                                                  |
| Tests     | `node --test` (951), Jest/RNTL (77), SQL tamper suites on disposable Postgres, `smoke:web`, Maestro flows, local Playwright harness                   |

## 2. Compatibility report (A–E)

Legend: **A** installed and configured · **B** installed but misconfigured ·
**C** missing, recommended · **D** optional · **E** not recommended.

### Phase 3 packages

| Package                                                        | Class            | Why                                                                                                                                                                                                              |
| -------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@shopify/flash-list`                                          | **A**            | v2.3 in use for the catalogue and order lists                                                                                                                                                                    |
| `react-native-reanimated`                                      | **A**            | 4.7 + `react-native-worklets`, used by the feed and cards                                                                                                                                                        |
| `react-native-gesture-handler`                                 | **A**            | 3.5, root-wrapped in the app entry                                                                                                                                                                               |
| `react-native-safe-area-context`                               | **A**            | 5.11 everywhere                                                                                                                                                                                                  |
| `expo-image`                                                   | **A**            | every product/banner image; `cachePolicy="memory-disk"`                                                                                                                                                          |
| `expo-font`                                                    | **A**            | bundled Noto Devanagari for `hi`/`mwr`                                                                                                                                                                           |
| `expo-splash-screen`                                           | **D**            | not used; Expo's default splash is configured in `app.json`. Adding it is only worth it when we animate the handoff                                                                                              |
| `expo-haptics`                                                 | **A**            | add-to-cart and tab presses                                                                                                                                                                                      |
| `zustand`                                                      | **A**            | single store; the brief's "one state system" rule is already satisfied                                                                                                                                           |
| `@tanstack/react-query`                                        | **C (deferred)** | The app fetches through `useAsyncData` + RPC. Moving to React Query is a real win (dedupe, retries, cache) but it touches every screen; it must land as its own PR with a pilot screen, not as a dependency bump |
| `zod`                                                          | **C**            | Runtime validation of RPC payloads. Today types are hand-written in `core/api`; a wrong server shape compiles and fails at runtime. Small, additive, high value                                                  |
| `react-hook-form` + `@hookform/resolvers`                      | **D**            | Forms are small (address, support, register) and already validated by hand; two libraries to replace ~200 lines is not a good trade yet                                                                          |
| `@sentry/react-native`                                         | **C**            | **Nothing reports production crashes today.** The app has a crash boundary and an offline banner, but no transport. This is the single biggest reliability gap                                                   |
| `posthog-react-native`                                         | **D**            | No product analytics. Explicitly privacy-sensitive for this pilot; if added, EU host + no PII                                                                                                                    |
| `expo-notifications`                                           | **A**            | installed; push tokens wired through `notify-sweep`                                                                                                                                                              |
| `expo-device`                                                  | **D**            | only useful alongside a crash reporter                                                                                                                                                                           |
| `jest` + `jest-expo` + `@testing-library/react-native`         | **A**            | component suite, 77 tests                                                                                                                                                                                        |
| `playwright`                                                   | **B**            | **not a dependency** — it lives in a local harness (`/tmp/pw`) used for screenshots. It should become a committed `e2e/` suite (the web export is already CI-verified, so this is cheap)                         |
| `maestro`                                                      | **A**            | `.maestro/` flows + `e2e-maestro.yml`                                                                                                                                                                            |
| `@axe-core/playwright`                                         | **C**            | the web build is the only surface we can audit this way; one spec would cover the shell                                                                                                                          |
| `typescript` / `eslint` / `prettier` / `husky` / `lint-staged` | **A**            | 5.8 / 9 / 3 / 9.1 / 16.1                                                                                                                                                                                         |
| `knip`                                                         | **C**            | Dead-code detection. `feature-audit` covers deleted files and dead RPCs; `knip` would cover unused exports and dependencies. Add after the next cleanup, in report-only mode                                     |
| `dependency-cruiser`                                           | **A**            | `arch:check` in CI                                                                                                                                                                                               |

### Phase 2 AI / agent integrations

| Integration               | Class | Status / plan                                                                                                                                                                                                  |
| ------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Context7**              | **C** | Nothing installed. Value: correct Expo 58 / RN 0.88 / Supabase 2.120 APIs instead of pre-training guesses. Config is an MCP server entry in the developer's client, not a repo dependency — no lockfile change |
| **GitHub MCP / `gh` CLI** | **A** | `gh` is what this repo's PR/check/merge flow already runs on                                                                                                                                                   |
| **Supabase MCP**          | **C** | Would let an agent read schema, run `db lint`, and audit RLS directly. Needs a **read-only** token in the developer's client; never a service-role key in the repo                                             |
| **Cloudflare (Wrangler)** | **A** | `wrangler@4.171` in devDeps, config in `infrastructure/`; deploy via CI                                                                                                                                        |
| **Playwright**            | **B** | see above                                                                                                                                                                                                      |

### Phase 4 infrastructure

| Item                    | Class | Note                                                                                                                       |
| ----------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------- |
| Supabase CLI            | **A** | `db:push`, `db:reset`, `functions:serve/deploy`                                                                            |
| Migrations              | **A** | `infrastructure/database/*.sql`, applied in CI to a disposable Postgres 16, with tamper suites                             |
| RLS tests               | **A** | `check:db` (RLS enabled + `SECURITY DEFINER` search path), `permissions:check` (no anon EXECUTE on money RPCs), SQL suites |
| Wrangler / Workers      | **A** | `wrangler` + `deploy-functions.yml`                                                                                        |
| Cloudflare Queues       | **D** | `notify-sweep` runs on a cron; Queues only pay off past a few hundred orders/day                                           |
| KV                      | **D** | no cache layer needs it yet; the CDN already caches the export                                                             |
| R2                      | **A** | `r2-presign-upload` + `zise-media-gateway`                                                                                 |
| Redis / second database | **E** | no requirement; Postgres + RPC is the source of truth                                                                      |

## 3. Plan (small, gated batches)

Each batch ends with the full local gate set (`npm run quality:check`) and a
separate PR. Nothing in this list upgrades Expo or swaps the architecture.

**Batch 1 — observability (highest value, smallest surface).**
`@sentry/react-native` behind `EXPO_PUBLIC_SENTRY_DSN`; init in the app entry next to
the existing crash boundary; `beforeSend` strips phone/email/address; release tagged
with the build fingerprint. Risk: native module → needs a dev-client rebuild.

**Batch 2 — Playwright as a committed suite.**
Move the local screenshot harness into `e2e/` with three specs: boot + tab switch,
feed geometry (already in `smoke:web`), and a Hindi locale pass asserting no
English-only strings. Runs against `dist` in CI where the export already exists.

**Batch 3 — `zod` at the API boundary.**
Validate the handful of RPC responses the UI trusts (`get_store_catalogue`,
`cart-preview`, `orders`). Fail loud in dev, fall back in prod.

**Batch 4 — React Query pilot.**
One screen (Orders) behind a feature flag, measured with the cold-start budget that
`verify-export` already enforces. Ship only if it removes requests.

**Batch 5 — `knip` report-only.**
Publish the unused-export list as an artifact, clean it in follow-ups, then make it
blocking.

**Batch 6 — accessibility.** `@axe-core/playwright` over the exported web app.

## 4. Risks called out honestly

- **Expo SDK 58 + RN 0.88 is new.** Any native dependency must go through
  `npx expo install`, and a dev-client rebuild is required for Sentry. No SDK upgrade.
- **Sentry and PostHog are third-party egress.** For this pilot, crash reports must
  carry no PII, and analytics stays off until there is a written policy.
- **React Query is the only change that touches every screen.** It is deliberately
  last and feature-flagged.
- **Bundle budget is 7,247 KB and enforced.** Every addition above is measured
  against it; the escape hatch is lazy routes, not a bigger number.

## 5. The one thing that is not a tool problem

The three welcome-offer banners are raster art with English drawn into the pixels
(`MOST POPULAR`, `WELCOME TO ZAFF-IT!`, `₹30 OFF`, `Select Offer`, `Min. order ₹299`).
I attempted a programmatic de-text pass and stopped: the text overlaps the mascot and
the "FREE DELIVERY" chip, so any fill smears visible stripes
(`/tmp/erase-test.png` in the last session). It needs **textless source art**, after
which `WelcomeOffersSlider` can draw translated lines over it.

## 6. Appendix — what was verified, not assumed

- `lucide-react-native` is tree-shaken in the export (checked the bundle for icon names).
- The Lottie WASM renderer is a lazy runtime fetch, not part of the entry chunk.
- No icon-only `Pressable` in `apps/mobile/src` lacks an `accessibilityLabel`
  (394 checked, 8 candidates, 0 real offenders).
- `supabase/migrations` does not exist by design: schema lives in
  `infrastructure/database/*.sql` and CI applies **every** file to a disposable
  PostgreSQL 16 before the tamper suites run.
- CI already runs Prettier, DB invariants, grant hygiene, ZISE sync, the security
  regression gate, structure, i18n, feature audit, dependency-cruiser and the export
  check — the "Phase 6 CI" ask is largely already in place; `quality:check` is the
  local mirror of it.

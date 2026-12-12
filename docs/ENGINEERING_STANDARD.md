# Engineering standard — and how much of it the repository enforces

The founder's standard, restated for this codebase with **what is automated** and
**what is still a human promise**. A rule that is only in a document rots; a rule that
fails CI does not. Status as of `main` @ `3ec5c5a`.

## Module shape

**Decision: modular monolith, feature-first.** `apps/mobile/src/features/*` each own
their components, hooks, services and types; `core/*` holds the shared seams (api,
auth, cart, errors, logging, navigation); `packages/shared` holds tokens and pure
helpers used by both apps. There is **no microservice temptation in the code** — the
one server surface is Supabase (Postgres + RLS + edge functions), which is the right
answer for a marketplace at Makrana scale.

| Rule                     | Status     | Enforced by                                                                   |
| ------------------------ | ---------- | ----------------------------------------------------------------------------- |
| Feature-first folders    | ✅         | `scripts/check-boundaries.mjs`                                                |
| No cross-feature imports | ✅         | same                                                                          |
| No giant files           | ⚠️ partial | budgets on `HomeHeader` only; `LoginOtpScreen` is 1,117 lines — **real debt** |
| No duplicate utilities   | ⚠️ manual  | review only                                                                   |
| No dead code             | ⚠️ manual  | `scripts/audit-features.mjs` reports, does not block                          |

## TypeScript & correctness

| Rule                            | Status          | Enforced by                                            |
| ------------------------------- | --------------- | ------------------------------------------------------ |
| Strict mode                     | ✅              | `tsconfig` + `typecheck` step                          |
| No `any`                        | ⚠️ **6 sites**  | not enforced — candidate for a rule                    |
| No `@ts-ignore` without reason  | ⚠️ **10 sites** | not enforced                                           |
| Schema validation at boundaries | ✅              | zod parsers in loaders/repositories                    |
| Server-side money               | ✅              | `cart-preview`, `checkout-create-order`; tamper suites |

## Logging — fixed in this change

`apps/mobile/src/core/logging/logger.ts` is now the single seam:

- `log.info/warn/error` with the same shape as the console it replaced, so the twelve
  call sites moved with no signature churn;
- **phone numbers are redacted** (`9876543210 → 9876•••210`) before anything reaches
  the sink, because a grocery app's log lines carry OTP sends;
- `setLogSink()` is the hook Sentry will use later — no call site changes then;
- release builds are **silent** today, which is honest: there is no transport yet.

`apps/mobile/__tests__/logging-hygiene.test.ts` fails CI if any module outside
`core/logging` touches the console again.

## Testing

| Layer                           | Status                                                                          |
| ------------------------------- | ------------------------------------------------------------------------------- |
| Unit (business logic)           | ✅ 986 node assertions incl. pricing, paging, rails, cart maths                 |
| Integration (repositories/APIs) | ✅ SQL tamper suites on a disposable Postgres 16 + edge-function contract tests |
| Component (RNTL)                | ✅ 77                                                                           |
| E2E (critical journeys)         | ⚠️ **missing** — login → add → checkout → order is not automated end to end     |

E2E is the largest genuine gap against this standard. The honest form is one
Playwright run against the web export with a seeded test account, not an Appium farm.

## Performance

| Rule                      | Status                                                                                  |
| ------------------------- | --------------------------------------------------------------------------------------- |
| Pagination + lazy loading | ✅ cursor paging, per-page dedupe                                                       |
| No N+1                    | ✅ single catalogue RPC; per-store ranking happens client-side over rows already loaded |
| Caching with invalidation | ✅ React Query keys tied to store/zone; explicit `invalidateQueries` on mutation        |
| Image optimisation        | ✅ R2 presign + `expo-image` with explicit sizes                                        |
| Bundle budgets            | ✅ `verify:export`, blocking, with the reason recorded at every raise                   |

## Security

| Rule                   | Status                                                                                   |
| ---------------------- | ---------------------------------------------------------------------------------------- |
| No secrets in client   | ✅ only `EXPO_PUBLIC_*` published; service role is edge-only (`docs/INTEGRATION_MAP.md`) |
| RLS on every table     | ✅ forced, plus `grant-hygiene` for `public`/`anon`                                      |
| Service-role isolation | ✅ never imported into `apps/mobile`                                                     |
| Rate limiting          | ⚠️ per-function only                                                                     |

## What I changed today, and the honest remainder

Added `core/logging` + its hygiene test; twelve console call sites replaced; this
document.

Not done, and named rather than hidden: **zero `any` enforcement**, **E2E suite**,
**`LoginOtpScreen` (1,117 lines) split**, and the `audit-features` report is advisory
only. The next three commits should be those, in that order — enforcement first,
because it stops the debt growing while the rest is paid down.

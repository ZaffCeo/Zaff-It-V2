# Security — current posture

Verified against `main` @ `2025fdd`. Nothing here is aspirational; each line names
the check that enforces it.

## Enforced in CI

| Control                                                                   | Where                                                     |
| ------------------------------------------------------------------------- | --------------------------------------------------------- |
| Secret scanning (Gitleaks)                                                | `security.yml`                                            |
| SAST (Semgrep)                                                            | `security.yml`                                            |
| Dependency + filesystem CVE scan (Trivy)                                  | `security.yml`                                            |
| CodeQL                                                                    | `security.yml`                                            |
| Store-role keys must not reach the client                                 | `scripts/security-check.mjs`                              |
| Tokens must not sit in AsyncStorage                                       | `scripts/security-check.mjs`                              |
| Webhooks must be guarded                                                  | `scripts/security-check.mjs`                              |
| RLS enabled on every table; `SECURITY DEFINER` has a pinned `search_path` | `check:db`                                                |
| No anon/authenticated EXECUTE on money RPCs                               | `permissions:check`                                       |
| Prices, stock and totals computed server-side                             | `checkout-create-order`, `cart-preview` RPCs + SQL suites |
| Duplicate orders blocked by an idempotency key                            | checkout RPC + tamper suites                              |
| Dependency updates, grouped and reviewed                                  | Dependabot, weekly                                        |

## Findings for this pass

1. **No production crash or error visibility.** A runtime error in a release build is
   invisible. This is a reliability gap more than a security one, and it is Batch 1 of
   the ecosystem plan (Sentry, `beforeSend` strips phone/email/address).
2. **No client-side rate limiting or abuse telemetry.** Server-side guards exist on
   money paths; anon read paths rely on RLS alone. Acceptable for a pilot, worth
   revisiting at 500 orders/day.
3. **`EXPO_PUBLIC_*` variables are compiled into the bundle.** Anything prefixed that
   way is public by definition — the guard blocks known secret names, but the rule is
   worth stating in `docs/LAUNCH_KEYS.md` (already partly there).

## Not changed in this pass, on purpose

No key was rotated, no policy rewritten, no dependency upgraded. The audit found no
open hole that justified touching a working money path without a disposable-database
run first.

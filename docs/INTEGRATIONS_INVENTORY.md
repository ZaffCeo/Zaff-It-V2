# Integrations inventory

Every tool that touches this repository, where it is configured, and whether it is
load-bearing. Verified 2026-11-26 against `main` @ `2025fdd`.

| Tool                                | Where                                     | Version            | Load-bearing?                           |
| ----------------------------------- | ----------------------------------------- | ------------------ | --------------------------------------- |
| Expo                                | `apps/mobile/app.json`, `eas.json`        | SDK 58.1           | yes — the app                           |
| React Native                        | `apps/mobile/package.json`                | 0.88.1             | yes                                     |
| React                               | root workspace                            | 19.3.0             | yes                                     |
| TypeScript                          | `tsconfig.json` (root + app)              | 5.8.3              | yes — `typecheck` blocks CI             |
| ESLint                              | `eslint.config.js`                        | 9.39               | yes — `lint:gate` ratchet               |
| Prettier                            | `prettier.config.cjs`                     | 3.10               | yes — CI formatting ratchet             |
| Husky + lint-staged                 | `.husky/`, `package.json`                 | 9.1 / 16.1         | yes — pre-commit                        |
| jest + jest-expo + RNTL             | `apps/mobile/__tests__/*.rntl.test.tsx`   | 30.5 / 58.0 / 14.1 | yes — 77 component tests                |
| node:test suites                    | `apps/mobile/__tests__/*.test.ts`         | node 22            | yes — 951 assertions                    |
| dependency-cruiser                  | `.dependency-cruiser.cjs`                 | 18.9               | yes — `arch:check`                      |
| Supabase JS                         | `apps/mobile/src/core/api/supabase.ts`    | 2.120              | yes                                     |
| Supabase CLI                        | `db:push`, `functions:deploy`             | via npx            | yes                                     |
| Cloudflare Wrangler                 | `infrastructure/`, `deploy-functions.yml` | 4.171              | yes                                     |
| GitHub Actions                      | `.github/workflows/` (9 workflows)        | —                  | yes — every gate                        |
| Dependabot                          | `.github/dependabot.yml`                  | —                  | yes — weekly, grouped                   |
| Gitleaks / Semgrep / Trivy / CodeQL | `security.yml`                            | —                  | yes                                     |
| Maestro                             | `.maestro/`, `e2e-maestro.yml`            | —                  | yes — device flows                      |
| Playwright                          | local harness only (**not committed**)    | —                  | no — gap                                |
| Sentry                              | —                                         | —                  | **no** — no crash reporting             |
| PostHog                             | —                                         | —                  | no — deliberately off                   |
| Context7 / Supabase MCP             | —                                         | —                  | no — developer-machine config, not repo |
| knip                                | —                                         | —                  | no — gap, report-only first             |

## Custom guards (this repository's own tooling)

| Script                              | What it protects                                                  |
| ----------------------------------- | ----------------------------------------------------------------- |
| `scripts/check-structure.mjs`       | file size, one-PressableScale, palette literals, per-file budgets |
| `scripts/check-i18n.mjs`            | no untranslated copy in 4 locales (ratchet)                       |
| `scripts/check-lint.mjs`            | errors block; `exhaustive-deps` ratchet at 0                      |
| `scripts/verify-export.mjs`         | committed web export matches source; JS + entry budgets           |
| `scripts/check-db-invariants.mjs`   | RLS enabled, `SECURITY DEFINER` search_path                       |
| `scripts/check-permissions.mjs`     | no anon EXECUTE on money RPCs                                     |
| `scripts/gen-zise-deno.mjs --check` | ZISE contract in sync                                             |
| `scripts/security-check.mjs`        | known-regression gate                                             |
| `infrastructure/tests/*.sql`        | tamper suites on disposable Postgres 16                           |

## Deliberately absent

- **Second state library** — zustand is the only one.
- **Second database / Redis** — no requirement exists.
- **Renovate** — Dependabot is already grouped weekly; running both opens duplicate PRs.
- **Two form libraries** — forms are hand-validated until `zod` lands.

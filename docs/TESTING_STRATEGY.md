# Testing strategy

The pyramid as it exists today, with the number each layer actually reports.

| Layer                                | Command                                     | Count      | Blocks CI      |
| ------------------------------------ | ------------------------------------------- | ---------- | -------------- |
| Type                                 | `npm run typecheck`                         | whole app  | yes            |
| Unit / logic (node:test)             | `npm run test:node`                         | **951**    | yes            |
| Component (Jest + RNTL)              | `npm run test:component -w @zaff-it/mobile` | **77**     | yes            |
| SQL suites (Postgres 16, disposable) | `sql-tamper` job                            | all suites | yes            |
| Web smoke (geometry + tabs)          | `npm run smoke:web`                         | 1 run      | yes            |
| Web copy (Hindi)                     | `npm run smoke:web:hi`                      | 1 run      | yes            |
| Export freshness                     | `npm run verify:export`                     | budgets    | yes            |
| Device flows                         | `maestro` (`e2e-maestro.yml`)               | flows      | manual/nightly |
| Visual                               | local Playwright harness                    | ad-hoc     | **no**         |

## Rules this repository already follows

- A test asserts _behaviour the user can see_, not implementation shape. The i18n work
  added component tests that press a real chip and assert the prompt it sends.
- Failure messages are instructions: `check-i18n` prints the file and line to fix,
  `lint:gate` prints the stale-closure rule it is protecting.
- Anything that can be checked statically is a script, not a test — and it runs in CI
  next to the tests.

## Gaps, ranked

0. **The Hindi pass is new (2026-11-26).** It exists because three badge strings
   and the service chip's `LIVE` printed English on the Hindi home feed while every
   static i18n check was green — the strings sat inside components, not missing rows.
   The pass fails on English in that copy.
1. **Playwright is not committed.** The screenshot harness that caught three real
   layout bugs this month lives in `/tmp`. Batch 2 moves it into `e2e/` with specs for
   boot, feed geometry and a Hindi pass that fails on English-only strings.
2. **No accessibility spec.** `@axe-core/playwright` over `dist` would cover the shell.
3. **SQL suites prove they can fail** (there is an explicit mutation run), which is the
   right pattern — keep extending them as new money paths appear.

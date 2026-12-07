/**
 * `@zaff-it/shared/money` — compatibility shim.
 *
 * The real module is `./money/` (formatCurrency, parseCurrency, convertCurrency,
 * money.types — one file per concern). This file exists for exactly one reason:
 * `package.json` `exports['./money']` pointed here first, and the app, the tests
 * and the tsconfig path alias all resolve through that specifier.
 *
 * It is a pure re-export — no logic, no second definition. The import gate
 * (`apps/mobile/__tests__/money-formatting.test.ts`) asserts that no file outside
 * `packages/shared/src/money/` *defines* a formatter, and this shim passes because
 * it only references them.
 */
export * from './money/index.ts';

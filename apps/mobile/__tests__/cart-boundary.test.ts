/**
 * The cart's door, and the one rule that keeps it a door.
 *
 * A barrel is worthless if anything can ignore it, so this test fails when a file
 * outside `features/cart` imports the planner's internals directly. That is the whole
 * point: the next refactor of the planner should touch one folder and its tests, not
 * a search for who reached in this time.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SRC = new URL('../src', import.meta.url).pathname.replace(/\/$/, '');
const CART = 'features/cart';

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

/*
 * Scoped to `logic/` on purpose. Components are UI: a screen that shows the
 * BasketReplaceDialog is composing, not reaching into business logic, and re-exporting
 * a React component through this barrel would drag react-native into every pure test
 * that imports the planner. The rule protects the maths, which is where the risk is.
 */
test('nothing outside features/cart imports its logic directly', () => {
  const offenders: string[] = [];
  for (const file of walk(SRC)) {
    const relative = file.slice(SRC.length + 1);
    if (relative.startsWith(CART)) continue;
    if (/features\/cart\/logic\//.test(readFileSync(file, 'utf8'))) {
      offenders.push(relative);
    }
  }
  assert.deepEqual(offenders, [], 'import from features/cart instead');
});

test('the barrel actually re-exports the planner', async () => {
  const barrel = await import('../src/features/cart/index.ts');
  for (const name of ['planFulfilment', 'distanceKm', 'basketIsAccountedFor', 'plannedStoreIds']) {
    assert.equal(typeof (barrel as Record<string, unknown>)[name], 'function', name);
  }
});

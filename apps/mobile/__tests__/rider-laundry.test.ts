/**
 * Rider laundry board (259) — the wiring half.
 *
 * The executable contract (claim race, assignee-only legs, admin supremacy)
 * lives in scripts/test-sql-rider-laundry.mjs. Here we pin the app-side
 * chain so a rename cannot orphan a surface: Duty tab entry → stack route →
 * screen → hook → the three RPC names.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, '..', 'src');
const read = (rel: string) => readFileSync(join(src, rel), 'utf8');

test('the Duty tab wires the laundry entry to the stack route', () => {
  const app = read('navigation/RiderApp.tsx');
  assert.match(app, /name="RiderLaundry" component=\{RiderLaundryScreen\}/);
  assert.match(app, /onOpenLaundry=\{\(\) => stackNavigation\.navigate\('RiderLaundry'\)\}/);
  assert.match(read('navigation/types.ts'), /RiderLaundry: undefined/);
});

test('the hook speaks to the three 259 RPCs', () => {
  const hook = read('features/rider/hooks/useRiderLaundryTasks.ts');
  assert.match(hook, /rpc\('list_laundry_tasks'\)/);
  assert.match(hook, /rpc\('claim_laundry_task'/);
  assert.match(hook, /rpc\('rider_set_laundry_status'/);
  assert.match(hook, /TASK_UNAVAILABLE/);
});

test('the screen renders claim + both rider legs, dictionary-only', () => {
  const screen = read('screens/rider/RiderLaundryScreen.tsx');
  assert.match(screen, /t\.rlnClaim/);
  assert.match(screen, /markStatus\(task\.orderId, 'picked_up'\)/);
  assert.match(screen, /markStatus\(task\.orderId, 'delivered'\)/);
  assert.match(screen, /t\.rlnClaimedByOther/);
});

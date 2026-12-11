/**
 * Rider offers — accept and decline, pinned where they can actually break.
 *
 * ── TWO SEPARATE BUGS, ONE FILE ─────────────────────────────────────────────
 *
 * 1. **Accept was a silent no-op.** `useRiderTask` updated `delivery_tasks`
 *    directly, but `005_security_hardening.sql:53` dropped the only rider
 *    UPDATE policy and left `delivery_tasks_admin_update` (admin-only). An
 *    UPDATE that no policy permits affects zero rows and returns `204 []` —
 *    no error, so `.throwOnError()` never fired and the UI reported success.
 *
 * 2. **Decline did nothing at all.** The button existed in
 *    `RiderTasksScreen` and called `onDeclineOffer` only *if the prop was
 *    passed* — and `RiderTasksScreen` never passed it. The card disappeared,
 *    the task stayed assigned.
 *
 * ── THE CONTRACT ────────────────────────────────────────────────────────────
 *   A. The table still has no rider UPDATE policy. This is the invariant that
 *      makes the rest necessary; if someone "fixes" accept by re-adding it,
 *      riders can write `delivered` and skip the OTP handover.
 *   B. `respond_to_delivery_offer` exists, is SECURITY DEFINER, pins
 *      `search_path`, checks the rider role, and moves `assigned→accepted` on
 *      accept and `assigned|accepted→unassigned` on decline.
 *   C. Decline records the refusal so `auto_assign_delivery_task` skips that
 *      rider for that task — otherwise the offer comes straight back.
 *   D. The hook calls the RPC and no longer writes the table.
 *   E. The screen passes `onDeclineOffer`.
 *
 * Read as sources, comments stripped (house style: refund-function-contract).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

/** Strips comments so a comment describing a rule cannot satisfy it. */
const code = (src: string): string =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1')
    .replace(/^\s*--[^\n]*$/gm, '');

const migration = code(read('infrastructure/database/089_rider_offer_response.sql'));
const hook = code(read('apps/mobile/src/features/rider/hooks/useRiderTask.ts'));
const screen = code(read('apps/mobile/src/screens/rider/RiderTasksScreen.tsx'));
const hardening = code(read('infrastructure/database/005_security_hardening.sql'));

test('A — the rider UPDATE policy is still gone', () => {
  /*
   * The whole design rests on this. A definer RPC that takes an intent is safe;
   * a policy that lets a rider UPDATE their row is not, because `status` is one
   * of the columns and `delivered` is one of the values.
   */
  assert.match(
    hardening,
    /DROP POLICY IF EXISTS delivery_tasks_rider_or_admin_update ON public\.delivery_tasks/,
    '005 must keep dropping the rider update policy',
  );
  const later = [
    '010_operations_integrity.sql',
    '032_dispatch_auto_assign.sql',
    '062e_sos_duty_authz_custody.sql',
  ].filter((f) => existsSync(join(root, 'infrastructure/database', f)));
  for (const f of later) {
    const sql = code(read(`infrastructure/database/${f}`));
    assert.doesNotMatch(
      sql,
      /CREATE POLICY delivery_tasks_rider_or_admin_update|CREATE POLICY [a-z_]*rider[a-z_]*update\s+ON public\.delivery_tasks/i,
      `${f} re-opened rider UPDATE on delivery_tasks`,
    );
  }
});

test('B — the RPC is definer, pinned, role-checked, and owned by the intent', () => {
  assert.match(
    migration,
    /CREATE OR REPLACE FUNCTION public\.respond_to_delivery_offer\(\s*p_task_id UUID,\s*p_intent\s+TEXT\s*\)/,
    'signature changed — the client call and this test must move together',
  );
  assert.match(migration, /SECURITY DEFINER/);
  assert.match(
    migration,
    /SET search_path = 'public', 'auth'/,
    'definer without a pinned search_path is a hijack surface',
  );
  assert.match(
    migration,
    /IF NOT public\.has_role\('rider'\)/,
    'role check must be in the function, not the caller',
  );
  assert.match(
    migration,
    /IF v_intent NOT IN \('accept', 'decline'\)/,
    'unknown intents must raise, not default',
  );
  assert.match(migration, /FOR UPDATE/, 'two taps must not race');
});

test('B2 — accept moves assigned to accepted and is idempotent', () => {
  const acceptAt = migration.indexOf("IF v_intent = 'accept'");
  const declineAt = migration.indexOf("IF v_intent <> 'decline'");
  assert.ok(acceptAt > 0 && declineAt > acceptAt, 'both intent branches must exist, accept first');
  const region = migration.slice(acceptAt, declineAt);
  assert.match(
    region,
    /IF v_task[.]status = 'accepted' THEN[\s\S]{0,200}idempotent/,
    're-accept must not error',
  );
  assert.match(
    region,
    /IF v_task[.]status <> 'assigned' THEN/,
    'only an assigned offer is acceptable',
  );
  assert.match(region, /SET status = 'accepted'/, 'the write must be the accepted status');
});

test('B3 — decline returns the task to the pool WITHOUT touching the order', () => {
  const declineAt = migration.indexOf("IF v_intent <> 'decline'");
  const endAt = migration.indexOf('END;', declineAt);
  assert.ok(declineAt > 0 && endAt > declineAt, 'the decline branch must exist');
  const body = migration.slice(declineAt, endAt);
  assert.match(
    body,
    /SET status = 'unassigned',\s*rider_id = NULL,\s*assigned_at = NULL/,
    'the offer must go back to the pool',
  );
  assert.match(
    body,
    /IF v_task[.]status NOT IN [(]'assigned', 'accepted'[)] THEN/,
    'a rider holding goods cannot decline - that is record_delivery_failure',
  );
  assert.doesNotMatch(
    body,
    /UPDATE public[.]orders/,
    'a rider declining must never change the ORDER - that would lose the sale',
  );
});

test('C — the allocator skips a rider who declined that task', () => {
  /*
   * Auto-assignment picks "on duty, not busy, most recently located". The rider
   * who just declined is still all three, so without this exclusion the offer
   * comes back on the next sweep and the Decline button is decorative.
   */
  assert.match(
    migration,
    /CREATE TABLE IF NOT EXISTS public\.delivery_offer_declines/,
    'the refusal ledger must exist',
  );
  const assign = migration.slice(
    migration.indexOf('CREATE OR REPLACE FUNCTION public.auto_assign_delivery_task'),
  );
  const excludes = [
    ...assign.matchAll(/NOT EXISTS \(\s*SELECT 1 FROM public\.delivery_offer_declines/g),
  ];
  assert.equal(
    excludes.length,
    2,
    'both candidate queries (primary + fallback) must exclude the decliner',
  );
  assert.match(
    migration,
    /PRIMARY KEY \(task_id, rider_id\)/,
    'one refusal per rider per task, not a global ban',
  );
});

test('D — the hook calls the RPC and never writes the table', () => {
  assert.match(
    hook,
    /\.rpc\('respond_to_delivery_offer',\s*\{\s*p_task_id: taskId,\s*p_intent: intent\s*\}\)/,
  );
  /*
   * The only direct write left must be `picked_up` (confirmPickup, test F).
   * Any other status written straight to the table is the silent no-op again.
   */
  const directWrites = [...hook.matchAll(/update\(\{\s*status: '([a-z_]+)'/g)].map((m) => m[1]);
  const unexpected = directWrites.filter((s) => s !== 'picked_up');
  assert.deepEqual(
    unexpected,
    [],
    'only confirmPickup may write delivery_tasks directly; accept and decline must go through the RPC',
  );
  assert.match(hook, /declineOffer/, 'the hook must expose decline');
  assert.match(hook, /await feed\.reload\(\)/, 'reload after responding, success or failure');
});

test('E — the screen passes onDeclineOffer', () => {
  /*
   * The prop existed on the view and was never supplied, so `handleDecline`
   * fell through to `setAssignment(null)` and the server was never told.
   */
  assert.match(
    screen,
    /onDeclineOffer=\{async \(id\) => \{\s*await feed\.declineOffer\(id\);/,
    'the screen must wire decline to the hook',
  );
  assert.match(screen, /onAcceptOffer=\{async \(id\) => \{\s*await feed\.acceptOffer\(id\);/);
});

test('F — confirmPickup goes through the custody RPC (fixed by 092)', () => {
  /*
   * A5 left `confirmPickup` as a direct `delivery_tasks` update. Under 005 that
   * is a zero-row no-op: the screen reports success and the parcel never moves.
   * 092 adds `rider_confirm_pickup`, which owns the status, checks ownership and
   * stamps `picked_up_at` from the server clock. This test now pins the fix.
   */
  assert.match(
    hook,
    /rpc\('rider_confirm_pickup', \{ p_task_id: taskId \}\)/,
    'confirmPickup must call rider_confirm_pickup',
  );
});

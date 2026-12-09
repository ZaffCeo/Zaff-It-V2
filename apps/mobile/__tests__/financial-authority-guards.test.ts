/**
 * Financial-authority guards (migration 091).
 *
 * These are static assertions for the same reason `shield-invariants.test.ts`
 * is static: the real proof is a live RLS session, but the property that must
 * not be deleted by accident is visible in the migration text. Each assertion
 * below corresponds to an attack that was possible before 091.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

const guard = read('infrastructure/database/091_financial_authority_and_client_write_guards.sql');
const riderRpcs = read('infrastructure/database/092_rider_task_transition_rpcs.sql');
const riderHook = read('apps/mobile/src/features/rider/hooks/useRiderTask.ts');
const screen = read('apps/mobile/src/screens/customer/orders/OrdersAndSupportScreen.tsx');

/** Prose about a rule is not the rule. */
const stripComments = (sql: string) =>
  sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');

test('clients cannot UPDATE orders at all', () => {
  assert.match(guard, /REVOKE UPDATE ON public\.orders FROM authenticated;/);
  assert.match(guard, /REVOKE UPDATE ON public\.orders FROM anon;/);
});

test('the delivery-task guard covers payout, assignment and distance columns', () => {
  for (const column of [
    'NEW.rider_payout_paise IS DISTINCT FROM OLD.rider_payout_paise',
    'NEW.rider_id IS DISTINCT FROM OLD.rider_id',
    'NEW.order_id IS DISTINCT FROM OLD.order_id',
    'NEW.store_id IS DISTINCT FROM OLD.store_id',
    'NEW.distance_meters IS DISTINCT FROM OLD.distance_meters',
  ]) {
    assert.ok(guard.includes(column), `guard is missing: ${column}`);
  }
});

test('the guard names only columns that exist on delivery_tasks', () => {
  /* 005 dropped the plaintext OTP columns; they live in
   * delivery_handover_otps (RLS deny-all). A guard that still names them raises
   * `record "new" has no field "pickup_otp"` on EVERY app-role write, so the
   * rider's own picked_up fails too. Caught on a disposable database by
   * infrastructure/tests/financial_authority_tamper.sql (G3). */
  assert.doesNotMatch(stripComments(guard), /NEW\.pickup_otp|NEW\.delivery_otp/);
});

test('service_role is exempt by role, not by a missing JWT claim', () => {
  /* PostgREST sets request.jwt.claim.role = 'service_role' on a service-key
   * request. Requiring that claim to be NULL exempts only raw psql sessions
   * and raises on every order-lifecycle delivery write. */
  const fn = /CREATE OR REPLACE FUNCTION public\.guard_delivery_task_write\(\)([\s\S]*?)\$\$;/.exec(
    guard,
  );
  assert.ok(fn, 'guard function not found');
  const body = stripComments(fn![1]);
  assert.match(body, /current_user IN \('postgres', 'supabase_admin', 'service_role'\)/);
  assert.doesNotMatch(body, /claim_role IS NULL/);
});

test('a client cannot mark a task delivered or failed directly', () => {
  assert.match(
    guard,
    /AND NEW\.status IN \('delivered', 'failed'\) THEN[\s\S]*?verified handover path/,
  );
});

test('the guard cannot become a no-op through SECURITY DEFINER', () => {
  /* The exact bug 081 documents: inside a DEFINER function current_user is the
   * owner for every caller, so the exemption would always be true. */
  const fn =
    /CREATE OR REPLACE FUNCTION public\.guard_delivery_task_write\(\)([\s\S]*?)AS \$\$/.exec(guard);
  assert.ok(fn, 'guard function not found');
  const body = stripComments(fn![1]);
  assert.match(body, /SECURITY INVOKER/);
  assert.doesNotMatch(body, /SECURITY DEFINER/);
});

test('the rider app does not write delivery_tasks directly', () => {
  /* 005 removed the rider UPDATE policy, so those writes matched zero rows and
   * `.throwOnError()` never noticed: the screen reported success and the task
   * stayed assigned (AUDIT_REPORT.md C-1). */
  /* Comments in the hook quote the old broken call, so only code is read. */
  const hookCode = stripComments(riderHook);
  assert.doesNotMatch(hookCode, /update\(\{ status/);
  assert.doesNotMatch(hookCode, /from\('delivery_tasks'\)[\s\S]{0,200}?\.update\(/);
});

test('the rider app moves a task through RPCs, never a table write', () => {
  /* Accept and decline belong to respond_to_delivery_offer (089); pickup belongs
   * to rider_confirm_pickup (092). Neither is a table write. */
  assert.match(
    riderHook,
    /rpc\('respond_to_delivery_offer', \{ p_task_id: taskId, p_intent: intent \}\)/,
  );
  assert.match(riderHook, /rpc\('rider_confirm_pickup', \{ p_task_id: taskId \}\)/);
});

test('both rider transition RPCs check role, ownership and status', () => {
  for (const fn of ['rider_accept_task', 'rider_confirm_pickup']) {
    const body = new RegExp(
      `CREATE OR REPLACE FUNCTION public\\.${fn}\\(p_task_id uuid\\)([\\s\\S]*?)\\$\\$;`,
    ).exec(riderRpcs);
    assert.ok(body, `${fn} not found in 092`);
    const text = stripComments(body![1]);
    assert.match(text, /SECURITY DEFINER/, `${fn} must bypass RLS to write the row`);
    assert.match(text, /SET search_path TO 'public', 'auth'/, `${fn} must pin search_path`);
    assert.match(text, /auth\.uid\(\)/, `${fn} must identify the caller`);
    assert.match(text, /has_role\('rider'\)/, `${fn} must require the rider role`);
    assert.match(text, /rider_id IS DISTINCT FROM v_uid/, `${fn} must require ownership`);
    assert.match(text, /FOR UPDATE/, `${fn} must lock the row it decides on`);
    assert.match(text, /NOT IN \(/, `${fn} must allow-list the current status`);
    assert.doesNotMatch(text, /rider_payout_paise/, `${fn} must not touch money columns`);
    assert.doesNotMatch(text, /'delivered'/, `${fn} must not be able to close a delivery`);
  }
  /* Only signed-in callers: a function grant to anon would reopen the hole. */
  assert.doesNotMatch(riderRpcs, /GRANT EXECUTE[^;]*TO (anon|public)/i);
  assert.match(
    riderRpcs,
    /GRANT EXECUTE ON FUNCTION public\.rider_accept_task\(uuid\) TO authenticated;/,
  );
  assert.match(
    riderRpcs,
    /GRANT EXECUTE ON FUNCTION public\.rider_confirm_pickup\(uuid\) TO authenticated;/,
  );
  /* picked_up_at comes from now(), never from a client timestamp. */
  assert.match(riderRpcs, /picked_up_at = now\(\)/);
});

test('an abandoned payment returns the redeemed wallet coins', () => {
  const fn =
    /CREATE OR REPLACE FUNCTION public\.expire_stale_payment_pending_orders([\s\S]*?)\$\$;/.exec(
      guard,
    );
  assert.ok(fn, 'expiry function not found');
  assert.match(fn![1], /wallet_coins_used > 0/);
  assert.match(fn![1], /PERFORM public\.wallet_credit\(/);
  assert.match(fn![1], /'refund'/);
});

test('an abandoned payment gives the coupon use back', () => {
  const fn =
    /CREATE OR REPLACE FUNCTION public\.expire_stale_payment_pending_orders([\s\S]*?)\$\$;/.exec(
      guard,
    );
  assert.match(fn![1], /UPDATE public\.promotions/);
  assert.match(fn![1], /used_count = GREATEST\(0, used_count - 1\)/);
});

test('every shipped locale is accepted by profiles.preferred_language', () => {
  assert.match(
    guard,
    /CHECK \(preferred_language IN \('en', 'hi', 'mwr', 'hi-Latn', 'hinglish'\)\)/,
  );
  const i18n = read('apps/mobile/src/i18n/types.ts');
  assert.match(i18n, /'en', 'hi', 'mwr', 'hi-Latn'/);
});

test('the refund button no longer sends an action the server does not implement', () => {
  assert.doesNotMatch(screen, /trigger\(selectedOrder, 'request_refund'\)/);
  assert.match(screen, /orderReturn\.openFor\(/);
});

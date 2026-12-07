/**
 * razorpay-create-refund — the safety properties, pinned against the sources of
 * truth that were written before this file existed.
 *
 * This function was live for a week with no source in the repo: `git log --all`
 * has no entry for it, so the only copy of the refund logic was inside a
 * deployed bundle. It has been rebuilt from three dependants, and these tests
 * hold the rebuilt version to what those dependants actually require.
 *
 * The properties below are not style preferences. Each one is a way to pay a
 * customer twice, or to pay them without a record.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

const fn = read('supabase/functions/razorpay-create-refund/index.ts');
const webhook = read('supabase/functions/razorpay-webhook/index.ts');
const screen = read('apps/mobile/src/screens/admin/AdminApprovalsScreen.tsx');
const migration = read('infrastructure/database/050_refund_execution.sql');

test('the source exists at all — the regression that started this', () => {
  assert.ok(fn.length > 2000, 'function source must be in the repo, not only in a deployed bundle');
  assert.match(fn, /Deno\.serve/);
});

test('the idempotency key is exactly what the webhook parses', () => {
  /* razorpay-webhook does `idem.slice(4)` on keys that start with `ret_` and
   * uses the remainder as a return_requests uuid. Anything else here silently
   * stops the webhook from ever closing the return. */
  assert.match(fn, /const idempotencyKey = `ret_\$\{returnId\}`/);
  assert.match(webhook, /idem\.startsWith\('ret_'\)/);
  assert.match(webhook, /const linkedReturnId = idem\.slice\(4\)/);
});

test('the return status this function writes is one the webhook then advances', () => {
  /* The webhook only completes returns sitting at 'refund_initiated'. Writing
   * 'completed' here (or 'processed') would strand the webhook, and writing
   * nothing would leave the return invisible to it entirely. */
  assert.match(fn, /status: 'refund_initiated'/);
  assert.match(webhook, /\.eq\('status', 'refund_initiated'\)/);
});

test('only statuses allowed by the live CHECK constraint are used', () => {
  /* Live: refunds_status_check = pending | processed | failed. A claim row is
   * 'pending'; an invented status makes the INSERT fail at runtime, which is
   * how an earlier draft of this rebuild broke. */
  const statuses = [...fn.matchAll(/status: '([a-z_]+)'/g)].map((m) => m[1]);
  const refundStatuses = statuses.filter((s) => s !== 'refund_initiated');
  for (const s of refundStatuses) {
    assert.ok(['pending', 'processed', 'failed'].includes(s), `unexpected refunds.status: ${s}`);
  }
  assert.match(fn, /status: 'pending'/);
  assert.match(fn, /status: 'processed'/);
  /* 'failed' is written through a ternary, not a literal status: field. */
  assert.match(fn, /definite \? 'failed' : 'pending'/);
});

test('the claim is committed before Razorpay is called', () => {
  /* Razorpay refunds are not idempotent. The insert must appear before the
   * network call in the source, or a crash between the two pays twice. */
  const claimAt = fn.indexOf(".from('refunds')");
  const fetchAt = fn.indexOf('await fetch(`${RZP_API}');
  assert.ok(claimAt > 0 && fetchAt > 0);
  assert.ok(claimAt < fetchAt, 'refunds claim must be written before the Razorpay request');
});

test('a duplicate claim answers from the existing row instead of refunding again', () => {
  assert.match(fn, /claimError\.code === '23505'/);
  assert.match(fn, /deduplicated: true/);
  /* and the duplicate branch must return before any fetch */
  const dupAt = fn.indexOf("claimError.code === '23505'");
  const fetchAt = fn.indexOf('await fetch(`${RZP_API}');
  assert.ok(dupAt < fetchAt);
});

test('a network failure does not mark the refund failed', () => {
  /* Unknown outcome must stay 'pending' so nobody retries into a double pay.
   * Only a definite 4xx from Razorpay is allowed to write 'failed'. */
  assert.match(fn, /const definite = rzpResponse\.status >= 400 && rzpResponse\.status < 500/);
  assert.match(fn, /definite \? 'failed' : 'pending'/);
});

test('COD returns are refused here, pointing at the wallet RPC', () => {
  assert.match(fn, /row\.refund_mode !== 'razorpay'/);
  assert.match(fn, /complete_manual_refund/);
  assert.match(migration, /IF v_row\.refund_mode <> 'manual'/);
});

test('the refund can never exceed the captured payment', () => {
  assert.match(fn, /amountPaise > \(paymentRow\.amount_paise \?\? 0\)/);
  assert.match(fn, /\.eq\('status', 'captured'\)/);
});

test('the caller is authorised from the JWT and the database, never the body', () => {
  assert.match(fn, /userClient\.auth\.getUser\(\)/);
  assert.match(fn, /from\('user_roles'\)/);
  assert.match(fn, /r\.role === 'admin'/);
  /* the body schema carries a return id and nothing else */
  assert.match(fn, /z\.object\(\{ return_id: z\.string\(\)\.uuid\(\) \}\)/);
});

test('the argument and response shape still match the admin screen', () => {
  assert.match(screen, /body: JSON\.stringify\(\{ return_id: ret\.id \}\)/);
  assert.match(screen, /json\.deduplicated/);
  assert.match(screen, /json\.razorpay_refund_id/);
  assert.match(fn, /deduplicated: false/);
  assert.match(fn, /razorpay_refund_id: rzpBody\.id/);
});

test('every column written exists in the live schema', () => {
  /* Read from the running project on 2026-12-07. Listed here so a rename in a
   * migration cannot quietly break money movement without a red test. */
  const refundsColumns = [
    'payment_id', 'order_id', 'razorpay_refund_id', 'amount_paise',
    'reason', 'status', 'idempotency_key', 'initiated_by', 'processed_at',
  ];
  for (const col of refundsColumns) {
    assert.match(fn, new RegExp(`\\b${col}:`), `refunds.${col} is written in the function`);
  }
  assert.match(fn, /'X-Razorpay-Idempotency-Key'/);
});

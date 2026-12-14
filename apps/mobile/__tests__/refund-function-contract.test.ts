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
/* 093 moved the completion (statuses, the seller reversal, the return close)
 * into one database function that both this endpoint and the webhook call. */
const migration093 = read('infrastructure/database/093_refund_execution_and_seller_reversal.sql');

test('the source exists at all — the regression that started this', () => {
  assert.ok(fn.length > 2000, 'function source must be in the repo, not only in a deployed bundle');
  assert.match(fn, /Deno\.serve/);
});

test('the idempotency key is exactly what the completion resolves', () => {
  /* The key prefix decides which record `complete_refund` closes:
   *   ret_<uuid>   a return_requests row
   *   ord_<uuid>   a cancelled prepaid order
   * A prefix written here but not parsed there silently stops the record from
   * ever reaching its final state. */
  assert.match(fn, /const returnKey = `ret_\$\{returnId\}`/);
  assert.match(fn, /idempotencyKey = `ord_\$\{orderId\}`/);
  assert.match(webhook, /rpc\('complete_refund'/);
  assert.match(migration093, /\^ret_\[0-9a-fA-F-\]\{36\}\$/);
  assert.match(migration093, /substring\(v_ref\.idempotency_key from 5\)/);
});

test('the return status this function leaves is one the completion accepts', () => {
  /* 093's complete_refund only closes a return sitting at 'approved' or
   * 'refund_initiated'. Writing 'completed' before the money moves, or writing
   * nothing, would strand the return. */
  assert.match(fn, /rpc\('complete_refund'/);
  assert.match(migration093, /status IN \('approved', 'refund_initiated'\)/);
});

test('a cancelled order is executed from the database claim, not the request body', () => {
  /* No amount from the caller: `claim_order_refund` reads the captured payment
   * and refuses anything that is not refund_pending. */
  assert.match(fn, /order_id: z\.string\(\)\.uuid\(\)/);
  assert.match(fn, /rpc\('claim_order_refund', \{\s*p_order_id: orderId,/);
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
  assert.match(fn, /PREPAID_REFUND_MODES = new Set\(\['razorpay', 'razorpay_refund'\]\)/);
  assert.match(fn, /row\.refund_mode === null \|\| !PREPAID_REFUND_MODES\.has\(row\.refund_mode\)/);
  assert.match(fn, /complete_manual_refund/);
  assert.match(migration, /IF v_row\.refund_mode <> 'manual'/);
});

test('the mode the database writes is a mode this function accepts', () => {
  /*
   * The original bug: decide_return_request wrote 'razorpay_refund' and this
   * function accepted only 'razorpay', so every approved prepaid return was
   * refused after the customer had already been told it was approved.
   */
  const decide = read('infrastructure/database/048_returns_disputes.sql');
  assert.match(decide, /THEN 'razorpay_refund' ELSE 'manual' END/);
  assert.match(decide, /refund_mode = ANY \(ARRAY\[\s*'razorpay_refund'/);
});

test('the refund can never exceed what is left of the captured payment', () => {
  /*
   * 142: the limit is the refundable BALANCE, not the original amount. Two 60%
   * returns against one payment must not both be claimable, so the number comes
   * from the database function that the refunds-table trigger also enforces.
   */
  assert.match(fn, /rpc\('payment_refundable_paise'/);
  assert.match(fn, /returnAmountPaise > refundablePaise/);
  assert.match(fn, /refundablePaise <= 0/);
  assert.match(fn, /\.eq\('status', 'captured'\)/);

  const migration142 = read('infrastructure/database/142_partial_refunds_and_balance_guard.sql');
  assert.match(migration142, /CREATE OR REPLACE FUNCTION public\.payment_refundable_paise/);
  assert.match(migration142, /CREATE TRIGGER trg_refund_balance_guard/);
  assert.match(migration142, /would exceed the captured payment/);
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
  assert.match(fn, /deduplicated,/);
  assert.match(fn, /razorpay_refund_id: rzpBody\.id/);
});

test('every column written exists in the live schema', () => {
  /* Read from the running project on 2026-12-07. Listed here so a rename in a
   * migration cannot quietly break money movement without a red test. */
  const claimColumns = [
    'payment_id',
    'order_id',
    'amount_paise',
    'reason',
    'status',
    'idempotency_key',
    'initiated_by',
  ];
  for (const col of claimColumns) {
    assert.match(fn, new RegExp(`\\b${col}:`), `refunds.${col} is written in the function`);
  }
  /* Since 093 the completion columns are written by complete_refund. */
  for (const col of ['razorpay_refund_id', 'status', 'processed_at']) {
    assert.match(
      migration093,
      new RegExp(`\\b${col} =`),
      `refunds.${col} is written by complete_refund`,
    );
  }
  /*
   * The header Razorpay's refunds API documents is `X-Refund-Idempotency`;
   * `X-Razorpay-Idempotency-Key` belongs to Orders/Payments and was ignored, so
   * the provider-side lock did not exist.
   */
  assert.match(fn, /'X-Refund-Idempotency'/);
  assert.match(fn, /receipt: idempotencyKey/);
});

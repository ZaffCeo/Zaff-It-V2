/**
 * Pins the cancel/refund contract against the edge function that implements it.
 *
 * The screen and `order-lifecycle` are two halves of one contract written in two
 * languages. When they drift the customer gets a generic error after tapping a
 * button that looked available — which is exactly what happens today for refunds.
 *
 * The last test is a deliberate record of that gap. It asserts the drift exists,
 * so the day someone adds the missing server arm this file goes red and they
 * delete the test by fixing it, rather than nobody noticing either way.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  LIFECYCLE_ACTIONS,
  LIFECYCLE_DEMO_NOTICE,
  LIFECYCLE_NOTICE,
  LIFECYCLE_REASON,
  LIFECYCLE_SERVER_ACTIONS,
  LIFECYCLE_TARGET_STATUS,
} from '../src/features/customer/hooks/orderLifecycleContract.ts';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..', '..');
const FN_PATH = join(repoRoot, 'supabase/functions/order-lifecycle/index.ts');

/** The action literals the edge function's zod union accepts. */
function serverActions(): string[] {
  const src = readFileSync(FN_PATH, 'utf8');
  const union = /const lifecycleSchema[\s\S]*?\n\]\);/.exec(src);
  assert.ok(union, 'could not find lifecycleSchema in the edge function');
  return [...union[0].matchAll(/action:\s*z\.literal\('([a-z_]+)'\)/g)].map((m) => m[1]);
}

test('every action the app sends has a result status', () => {
  for (const action of LIFECYCLE_ACTIONS) {
    assert.ok(LIFECYCLE_TARGET_STATUS[action], `${action} has no target status`);
    assert.ok(LIFECYCLE_REASON[action], `${action} has no reason string`);
    assert.ok(LIFECYCLE_NOTICE[action]('ZF-1').length > 0, `${action} has no notice`);
    assert.ok(LIFECYCLE_DEMO_NOTICE[action]('ZF-1').length > 0, `${action} has no demo notice`);
  }
});

test('cancel is a real server action and lands on a terminal status', () => {
  assert.ok(serverActions().includes('cancel'), 'order-lifecycle no longer accepts cancel');
  assert.equal(LIFECYCLE_TARGET_STATUS.cancel, 'cancelled');
});

test("the stored reason fits the function's reason column", () => {
  // The function trims and length-checks nothing on cancel's reason, but the
  // column is text with a human reading it; keep it a real sentence.
  for (const action of LIFECYCLE_ACTIONS) {
    const reason = LIFECYCLE_REASON[action];
    assert.ok(reason.trim().length >= 3, `${action} reason is too short`);
    assert.ok(reason.length <= 250, `${action} reason is too long`);
  }
});

test('KNOWN GAP: request_refund still has no server action', () => {
  const accepted = new Set(serverActions());
  const unimplemented = LIFECYCLE_ACTIONS.filter((a) => !accepted.has(a));

  assert.deepEqual(
    unimplemented,
    ['request_refund'],
    'the refund gap changed: if request_refund now exists server-side, delete this ' +
      'test and LIFECYCLE_SERVER_ACTIONS, and make the parity check below an ' +
      'unconditional equality',
  );
  assert.deepEqual(
    [...accepted].filter((a) => LIFECYCLE_ACTIONS.includes(a as never)),
    LIFECYCLE_SERVER_ACTIONS,
  );
});

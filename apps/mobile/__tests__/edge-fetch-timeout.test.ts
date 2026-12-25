/**
 * Every external HTTP call in an Edge Function carries a deadline.
 *
 * ── WHY ────────────────────────────────────────────────────────────────────
 * `fetch` has no timeout in Deno. `checkout-create-order` called Razorpay
 * without one and, worse, without a `try`: when the socket died the throw
 * skipped the compensating cancel, so the order and its payment row stayed
 * `created` with stock reserved and the customer saw a generic 500. That is the
 * same end state as the four orphaned razorpay payments, reached by a different
 * road — and nothing in the build could see it, because the call looks correct.
 *
 * `_shared/resilience.ts` now provides `fetchWithTimeout` (deadline) and
 * `CircuitBreaker` (stop hammering a provider that is down). This test is the
 * ratchet: a function may not *add* a raw `fetch`, and one that removes a call
 * must have its baseline lowered here — the same shape as
 * `scripts/edge-logging-baseline.json`.
 *
 * The baseline is 33 calls in 15 functions. It only goes down.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const FUNCTIONS = join(import.meta.dirname, '../../../supabase/functions');

/** Calls still on raw `fetch`. Lower a number, never raise it. */
const BASELINE: Record<string, number> = {
  'catalog-enrich/index.ts': 1,
  'catalog-ingest/index.ts': 8,
  'catalog-lookup/index.ts': 1,
  'checkout-create-ad-order/index.ts': 1,
  'checkout-create-pro-order/index.ts': 1,
  'geocode-makrana/index.ts': 1,
  'notify-sweep/index.ts': 2,
  'pack-specs/index.ts': 1,
  'parchi-ocr/index.ts': 2,
  'razorpay-create-refund/index.ts': 1,
  'razorpay-reconcile/index.ts': 1,
  'razorpay-verify-payment/index.ts': 1,
  'send-sms-hook/index.ts': 5,
  'zaffy-ai-assistant/index.ts': 2,
  'zise-media-gateway/index.ts': 1,
};

const RAW_FETCH = /\b(?:await\s+fetch\(|=\s*fetch\()/g;

function countRawFetch(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const name of readdirSync(FUNCTIONS)) {
    const dir = join(FUNCTIONS, name);
    if (!statSync(dir).isDirectory()) continue;
    const file = join(dir, 'index.ts');
    let src: string;
    try {
      src = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const found = src.match(RAW_FETCH);
    if (found?.length) out[`${name}/index.ts`] = found.length;
  }
  return out;
}

test('no Edge Function adds a raw fetch without a deadline', () => {
  const actual = countRawFetch();
  const offenders: string[] = [];

  for (const [file, count] of Object.entries(actual)) {
    const allowed = BASELINE[file] ?? 0;
    if (count > allowed) {
      offenders.push(`${file}: ${count} raw fetch (baseline ${allowed}) — use fetchWithTimeout`);
    } else if (count < allowed) {
      offenders.push(`${file}: ${count} raw fetch (baseline ${allowed}) — lower the baseline`);
    }
  }
  for (const file of Object.keys(BASELINE)) {
    if (!(file in actual)) offenders.push(`${file}: baseline entry is stale — remove it`);
  }

  assert.deepEqual(offenders, [], `raw fetch ratchet:\n  ${offenders.join('\n  ')}`);
});

test('checkout-create-order has no raw fetch left, and uses the guarded call', () => {
  const src = readFileSync(join(FUNCTIONS, 'checkout-create-order/index.ts'), 'utf8');
  assert.equal(src.match(RAW_FETCH), null, 'checkout-create-order still calls fetch directly');
  assert.match(src, /fetchWithTimeout\(/);
  assert.match(src, /razorpayBreaker\.run\(/);
});

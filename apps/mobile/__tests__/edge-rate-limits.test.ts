/**
 * Every Edge Function that authenticates a customer has a per-user rate limit.
 *
 * ── WHY ────────────────────────────────────────────────────────────────────
 * A function that authenticates a JWT and then does expensive work — reserve
 * stock, write a storage object, delete an account — is an authenticated abuse
 * surface: one valid token and a loop is a denial of service on our own database
 * or on a paid upstream. `check_rate_limit` (DB-authoritative, fail-closed) is
 * the control, and it was present in 9 of the 16 user-authenticated functions
 * while this test was written. The five added here were the money and storage
 * paths.
 *
 * The rule is mechanical, so it is a test rather than a review note: if a
 * function calls `auth.getUser()`, it must call `check_rate_limit` somewhere —
 * unless it is in `ADMIN_ONLY` below, where the role gate is the control.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const FUNCTIONS = join(import.meta.dirname, '../../../supabase/functions');

/**
 * Authenticated, but admin-only: the role check refuses everyone else before any
 * work happens, so a limit would only add a failure mode to a rare manual action.
 */
const ADMIN_ONLY = new Set(['admin-set-feature-flag', 'razorpay-reconcile']);

function userAuthenticated(): string[] {
  const out: string[] = [];
  for (const name of readdirSync(FUNCTIONS)) {
    const dir = join(FUNCTIONS, name);
    if (!statSync(dir).isDirectory()) continue;
    let src: string;
    try {
      src = readFileSync(join(dir, 'index.ts'), 'utf8');
    } catch {
      continue;
    }
    if (src.includes('auth.getUser()')) out.push(name);
  }
  return out;
}

test('every user-authenticated function calls check_rate_limit', () => {
  const missing: string[] = [];
  for (const name of userAuthenticated()) {
    if (ADMIN_ONLY.has(name)) continue;
    const src = readFileSync(join(FUNCTIONS, name, 'index.ts'), 'utf8');
    if (!src.includes('check_rate_limit')) missing.push(name);
  }
  assert.deepEqual(missing, [], `no per-user rate limit in: ${missing.join(', ')}`);
});

/**
 * The repo has two policies on purpose: `cart-preview` fails open (its comment
 * says so — a limiter hiccup must not stop a price check), while the money and
 * storage paths fail closed. This test pins the stricter policy for the five
 * endpoints that were added, not for everyone.
 */
test('the newly limited paths fail closed', () => {
  const NEWLY_LIMITED = [
    'checkout-create-ad-order',
    'checkout-create-pro-order',
    'razorpay-verify-payment',
    'zise-media-gateway',
    'auth-delete-account',
  ];
  for (const name of NEWLY_LIMITED) {
    const src = readFileSync(join(FUNCTIONS, name, 'index.ts'), 'utf8');
    const at = src.indexOf('check_rate_limit');
    const window = src.slice(at, at + 900);
    assert.ok(
      window.includes('RATE_LIMIT_UNAVAILABLE'),
      `${name} does not answer 503 when the limiter itself is down`,
    );
    assert.match(window, /!== true/, `${name} does not require an explicit true`);
    assert.ok(window.includes('RATE_LIMITED'), `${name} has no 429 path`);
  }
});

test('the money and storage paths carry the limits they were given', () => {
  const expected: Record<string, string> = {
    'checkout-create-order': 'checkout',
    'checkout-create-ad-order': 'ad-order',
    'checkout-create-pro-order': 'pro-order',
    'razorpay-verify-payment': 'razorpay-verify',
    'razorpay-create-refund': 'refund',
    'zise-media-gateway': 'media',
    'auth-delete-account': 'account-delete',
    'parchi-ocr': 'ocr',
  };
  const missing: string[] = [];
  for (const [fn, key] of Object.entries(expected)) {
    const src = readFileSync(join(FUNCTIONS, fn, 'index.ts'), 'utf8');
    if (!src.includes(key)) missing.push(`${fn} (${key})`);
  }
  assert.deepEqual(missing, [], `limit key not found in: ${missing.join(', ')}`);
});

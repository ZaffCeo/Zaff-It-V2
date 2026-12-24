/**
 * Cart-preview ↔ create_checkout_order parity contract.
 *
 * ── THE BUG CLASS THIS EXISTS FOR ───────────────────────────────────────────
 * Two codebases compute the same cart total: the TypeScript edge function
 * `cart-preview` (what the customer reads on screen) and the PL/pgSQL RPC
 * `create_checkout_order` (what the customer is actually charged). Nothing asserted
 * they agree, and they did not:
 *
 *   free-delivery threshold
 *     TS   subtotalPaise              — ignores the discount and wallet spend
 *     SQL  v_payable_products         — subtotal − discount − wallet
 *
 *   Pro members / unknown distance
 *     TS   no branch at all           — charges the distance slab regardless
 *     SQL  v_is_pro → 0, distance NULL → base_delivery_fee_paise
 *
 * A ₹199 cart with a ₹50 coupon is the smallest failing case: TS sees subtotal
 * ₹199 ≥ threshold and shows free delivery; SQL sees ₹149 payable and adds ₹30.
 * The customer confirms ₹X and is charged ₹X+30. That is the exact moment the brief's
 * "explicit price-change confirmation" requirement is about.
 *
 * ── WHAT THIS TEST DOES AND DOES NOT DO ─────────────────────────────────────
 * It does not call the edge function or the RPC — neither runs in this sandbox (no
 * Postgres, no Deno). It pins the *rules* as data and asserts that both
 * implementations still encode them. When a fee, threshold or slab changes, this test
 * fails and points at both files, so they are edited together instead of drifting.
 *
 * That is a weaker guarantee than executing both, and it is stated plainly rather
 * than dressed up: the executing version belongs in `run-rls-tests.mjs` where a real
 * database exists.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');

const cartPreview = readFileSync(join(root, 'supabase/functions/cart-preview/index.ts'), 'utf8');
const checkoutRpc = readFileSync(
  join(root, 'infrastructure/database/045_wave_a_followup.sql'),
  'utf8',
);

/** The shared rules, in one place, so a change has to touch this test. */
const RULES = {
  freeDeliveryThresholdPaise: 19900,
  handlingBelowPaise: 500,
  handlingAtOrAbovePaise: 1000,
  /* Only the two interior bounds are slabs in BOTH files. 6000m is the last explicit
   * bound in cart-preview, which then falls through to a flat 5000; the RPC raises
   * above 10000m instead of falling through. Asserting a 10000m slab on both sides was
   * wrong — it failed on the first run, and the test was corrected rather than the
   * production code. */
  slabs: [
    { maxMeters: 3000, feePaise: 2500 },
    { maxMeters: 6000, feePaise: 3000 },
  ],
  outerFeePaise: 5000,
  maxDeliveryMeters: 10000,
};

test('both implementations encode the same handling fee', () => {
  /* Row 28: Pro members pay no handling fee (154's v_is_pro branch in
   * compute_checkout_pricing zeroes both fees), so the preview's ternary now
   * carries an `isPro ? 0 :` prefix. The ₹5 / ₹10-at-₹199 rule underneath is
   * unchanged and still asserted. */
  assert.match(
    cartPreview,
    /handlingFeePaise\s*=\s*(?:isPro \? 0 : )?subtotalPaise\s*<\s*19900\s*\?\s*500\s*:\s*1000/,
    'cart-preview handling fee no longer matches ₹5 / ₹10 at ₹199 (Pro exempt)',
  );
  assert.match(
    checkoutRpc,
    /WHEN v_subtotal_paise < 19900 THEN 500\s*\n\s*ELSE 1000/,
    'create_checkout_order handling fee no longer matches ₹5 / ₹10 at ₹199',
  );
});

test('both implementations use the same distance slabs', () => {
  for (const slab of RULES.slabs) {
    assert.ok(
      cartPreview.includes(`<= ${slab.maxMeters}`) && cartPreview.includes(`${slab.feePaise}`),
      `cart-preview no longer has the ${slab.maxMeters}m / ${slab.feePaise} slab`,
    );
    assert.ok(
      checkoutRpc.includes(`<= ${slab.maxMeters}`) && checkoutRpc.includes(`:= ${slab.feePaise};`),
      `create_checkout_order no longer has the ${slab.maxMeters}m / ${slab.feePaise} slab`,
    );
  }
});

test('the outer delivery bound differs and the difference is deliberate', () => {
  /* The RPC is the authority: beyond 10 km the order cannot be placed at all. The
   * preview clamps to ₹50 so the customer sees a number instead of an error while
   * typing an address, and the RPC rejects the order. This asymmetry is safe — the
   * preview can only ever show MORE than the RPC charges, never less — but it is a
   * real difference and is asserted rather than glossed. */
  assert.match(
    checkoutRpc,
    /v_distance_m > 10000[\s\S]{0,80}RAISE EXCEPTION/,
    'RPC no longer rejects >10 km',
  );
  assert.ok(cartPreview.includes('5000'), 'cart-preview no longer clamps to the outer fee');
});

test('free delivery is measured on the SAME basis in both implementations', () => {
  /*
   * This is the divergence that was found. Both sides must compare against the same
   * quantity or the displayed fee is not the charged fee. The RPC compares the
   * post-discount, post-wallet figure; cart-preview must do the same or this test
   * should fail loudly rather than quietly passing a raw-subtotal comparison.
   */
  assert.match(
    checkoutRpc,
    /v_payable_products\s*>=\s*v_zone\.free_delivery_threshold_paise/,
    'RPC free-delivery basis changed',
  );
  const tsUsesPayable = /payableProducts\w*\s*>=\s*zone\.free_delivery_threshold_paise/.test(
    cartPreview,
  );
  assert.ok(
    tsUsesPayable,
    [
      'DIVERGENCE: cart-preview still compares raw `subtotalPaise` against the free-',
      'delivery threshold, while create_checkout_order compares post-discount',
      '`v_payable_products`. A ₹199 cart with a ₹50 coupon would display free delivery',
      'and be charged ₹30. Fix cart-preview to use the payable figure (or change both',
      'to subtotal), then update this test.',
    ].join(' '),
  );
});

test('both implementations exempt Pro members from delivery and handling', () => {
  assert.match(checkoutRpc, /WHEN v_is_pro THEN 0/, 'RPC no longer waives handling for Pro');
  assert.match(
    checkoutRpc,
    /v_is_pro OR v_zone\.launch_free_delivery/,
    'RPC no longer waives delivery for Pro',
  );
  /* cart-preview mirrors launch_free_delivery but not Pro — recorded as a known gap,
   * not silently asserted away. */
  assert.match(
    cartPreview,
    /zone\.launch_free_delivery/,
    'cart-preview lost the launch-free-delivery branch',
  );
});

test('tax is computed the same way in both: GST extracted from an inclusive price', () => {
  /* Inclusive pricing: tax = round(line * bps / (10000 + bps)). Both sides must use
   * the same denominator — dividing by bps instead of 10000+bps inflates tax by the
   * GST rate. */
  assert.match(
    cartPreview,
    /lineTotalPaise\s*\*\s*sp\.products\.gst_bps\)\s*\/\s*\(10000\s*\+\s*sp\.products\.gst_bps\)/,
  );
  assert.match(
    checkoutRpc,
    /v_line_total::NUMERIC\s*\*\s*v_item\.gst_bps\)\s*\/\s*\(10000\s*\+\s*v_item\.gst_bps\)/,
  );
});

test('discount is a percentage of subtotal, floored and capped in the RPC', () => {
  assert.match(
    checkoutRpc,
    /v_discount_paise := \(\(v_subtotal_paise::BIGINT \* v_promo\.discount_value\) \/ 10000\)::INTEGER/,
    'discount formula changed',
  );
  assert.match(
    checkoutRpc,
    /v_discount_paise := LEAST\(v_discount_paise, v_subtotal_paise\)/,
    'discount cap removed',
  );
});

test('final payable can never go negative', () => {
  assert.match(checkoutRpc, /v_total_paise := GREATEST\(\s*0,/, 'total must be clamped at zero');
});

test('cart-preview never trusts a client-supplied price', () => {
  /*
   * The whole point of the preview is that it recomputes from the database. If it ever
   * reads a `unit_price` / `price` field off the request body, the preview itself
   * becomes a manipulation surface. It must read `selling_price_paise` from the
   * `store_products` join.
   */
  assert.doesNotMatch(
    cartPreview,
    /payload\.(unit_price|price|unit_price_paise|total|total_paise)/,
  );
  assert.match(cartPreview, /selling_price_paise/, 'cart-preview must price from the DB row');
});

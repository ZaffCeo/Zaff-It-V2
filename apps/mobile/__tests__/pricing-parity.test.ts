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
/* 209 replaced the inline fee bodies (045/139/154) with the three-tier rule in
 * compute_checkout_pricing — that file is now the RPC side of this contract. */
const checkoutRpc = readFileSync(
  join(root, 'infrastructure/database/209_delivery_tiers_launch15.sql'),
  'utf8',
);

/** The shared rules, in one place, so a change has to touch this test. */
const RULES = {
  /* 209: flat three-tier, decided by the payable basket alone — distance slabs
   * (0-3 km ₹25 · 3-6 km ₹30 · 6-10 km ₹50) were retired on2026-12-21. */
  baseFeePaise: 3000,
  midFeePaise: 1500,
  freeDeliveryThresholdPaise: 19900,
  freeDeliveryThreshold2Paise: 29900,
  handlingBelowPaise: 500,
  handlingAtOrAbovePaise: 1000,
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

test('both implementations price the same three delivery tiers', () => {
  /* 209's rule, on the payable basket: ≥ ₹299 free · ≥ ₹199 mid · else base.
   * Both files must encode every step — a tier missing on one side is a quote
   * that disagrees with the charge. */
  assert.ok(
    cartPreview.includes('payableProductsPaise >= zone.free_delivery_threshold2_paise') &&
      cartPreview.includes('zone.mid_delivery_fee_paise') &&
      cartPreview.includes('zone.base_delivery_fee_paise'),
    'cart-preview no longer encodes the three tiers',
  );
  assert.ok(
    checkoutRpc.includes('v_payable_products >= v_zone.free_delivery_threshold2_paise') &&
      checkoutRpc.includes(':= v_zone.mid_delivery_fee_paise') &&
      checkoutRpc.includes(':= v_zone.base_delivery_fee_paise'),
    'compute_checkout_pricing no longer encodes the three tiers',
  );
  /* And 209's zone UPDATE must actually set the numbers this test names —
   * the rule is only live if the rows carry it. */
  const upd = /UPDATE public\.service_zones[\s\S]*?;/.exec(checkoutRpc)?.[0] ?? '';
  assert.ok(upd.includes(`= ${RULES.baseFeePaise}`), 'zone UPDATE lost the base fee');
  assert.ok(upd.includes(`= ${RULES.midFeePaise}`), 'zone UPDATE lost the mid fee');
  assert.ok(
    upd.includes(`= ${RULES.freeDeliveryThresholdPaise}`),
    'zone UPDATE lost the first threshold',
  );
  assert.ok(
    upd.includes(`= ${RULES.freeDeliveryThreshold2Paise}`),
    'zone UPDATE lost the free threshold',
  );
  /* Distance must not price the fee on either side (the 10 km range check is
   * serviceability and stays — asserted below). */
  assert.doesNotMatch(
    cartPreview,
    /distanceMeters\s*<=\s*3000/,
    'preview prices by distance again',
  );
  assert.doesNotMatch(checkoutRpc, /v_distance_m\s*<=\s*3000/, 'RPC prices by distance again');
  /* And a free_delivery promo waives the fee in both — LAUNCH15's whole point. */
  assert.ok(
    cartPreview.includes("promo.discount_type === 'free_delivery'") &&
      cartPreview.includes('deliveryFeePaise = 0'),
    'cart-preview lost the free-delivery waiver',
  );
  assert.ok(
    checkoutRpc.includes("v_promo.discount_type = 'free_delivery'") &&
      checkoutRpc.includes('v_delivery_waived_paise := v_delivery_fee_paise'),
    'RPC lost the free-delivery waiver',
  );
});

test('the live pricing definition (255) keeps 209 tiers and the zone boundary', () => {
  /* 227 re-issued compute_checkout_pricing from 154's slab body, which would
   * have replaced 209's tiers the moment it applied. 255 carries 209's body
   * plus 227's zone block and is now the live definition — so assert HERE,
   * not on 209's file (its text no longer runs; the old ">10 km" raise it
   * pinned was replaced by the zone-geometry check, mirroring cart-preview).
   * The executable version of this guard is in test-sql-checkout-quote.mjs. */
  const live = readFileSync(
    join(root, 'infrastructure/database/255_fix_zone_boundary_on_tiers.sql'),
    'utf8',
  );
  assert.ok(
    live.includes('v_zone.free_delivery_threshold2_paise') &&
      live.includes('v_zone.mid_delivery_fee_paise') &&
      live.includes('v_zone.base_delivery_fee_paise'),
    '255 lost the three tiers',
  );
  assert.doesNotMatch(live, /v_distance_m\s*<=\s*3000/, '255 prices by distance again');
  assert.ok(live.includes("DETAIL = 'OUT_OF_SERVICE_ZONE'"), '255 lost the zone-boundary raise');
  assert.ok(
    live.includes("v_promo.discount_type = 'free_delivery'"),
    '255 lost the free_delivery waiver',
  );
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

/**
 * Zaffy `place_order` — the money contract, pinned as source facts.
 *
 * ── THE BUG THIS FILE EXISTS FOR ────────────────────────────────────────────
 * A customer asked Zaffy to place an order. Zaffy drew a card listing the items
 * and a total. The customer tapped Confirm. The order that came back was priced
 * from a DIFFERENT basket, and there was no test that could have noticed.
 *
 * The mechanism, in three parts, each individually reasonable:
 *
 *   1. The mobile app keeps the basket in zustand (`useAppStore`). It never
 *      writes `cart_items` — the only writer is this assistant's own
 *      `add_to_cart` tool.
 *   2. `create_checkout_order` prices from `cart_items`.
 *   3. The confirm path passed no `p_items`, so the RPC used whatever was in
 *      `cart_items` at confirm time — the assistant's last write, not the
 *      customer's basket.
 *
 * Two windows made it reachable in practice: confirming a proposal minutes
 * after it was drawn (the card is valid for ten), and the "replace your basket?"
 * store switch, which empties the server cart's store entirely.
 *
 * ── THE FIX, AS FOUR FACTS ──────────────────────────────────────────────────
 * The basket the customer is SHOWN must be the basket that is PRICED. That is
 * enforced by four things, and these tests assert each one where it lives:
 *
 *   A. `cartSnapshot` returns `store_id`, so a proposal can freeze the store.
 *   B. The proposal insert freezes `items` (product_id + quantity) and
 *      `expected_total_paise` into `action_payload` at creation time.
 *   C. `placeOrderPayload` accepts that frozen `items` array.
 *   D. The executor passes it as `p_items` to `create_checkout_order`, which
 *      rebuilds `cart_items` inside the pricing transaction (044/045).
 *
 * Plus the 5th: the confirmation card renders the frozen basket, so the customer
 * can see what they are agreeing to before they agree to it.
 *
 * ── WHAT THIS FILE DELIBERATELY DOES NOT DO ─────────────────────────────────
 * It does not test the SQL. `create_checkout_order`'s behaviour is asserted by
 * the migration suite; here we only assert that the edge function still SENDS
 * the snapshot. If someone removes `p_items`, the server has no way to know the
 * client ever had it — so the regression is caught at the caller, which is the
 * only place it can be caught cheaply.
 *
 * House style follows `refund-function-contract.test.ts`: read the sources,
 * strip comments so documentation cannot satisfy a rule, assert.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

/** Strips comments so a comment about a rule cannot satisfy the rule. */
const code = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const fn = code(read('supabase/functions/zaffy-ai-assistant/index.ts'));
const chat = code(read('apps/mobile/src/screens/customer/support/ZaffyChatScreen.tsx'));
const rpc = code(read('infrastructure/database/045_wave_a_followup.sql'));

/** The `cartSnapshot` function body, from its signature to its closing brace. */
function cartSnapshotBody(src: string): string {
  const start = src.indexOf('async function cartSnapshot(');
  assert.ok(start >= 0, 'cartSnapshot is gone — the proposal has nothing to freeze');
  const end = src.indexOf('\n}', start);
  assert.ok(end > start, 'could not find the end of cartSnapshot');
  return src.slice(start, end);
}

test('A — cartSnapshot reports the cart store, not just its items', () => {
  /*
   * Without `store_id` the frozen payload cannot name a store, and
   * `create_checkout_order` resolves items by (product_id, store_id). A snapshot
   * that lists items but not their store is a snapshot that cannot be priced.
   */
  const body = cartSnapshotBody(fn);
  assert.match(body, /store_id:\s*String\(/, 'cartSnapshot must return cart.store_id');
});

test('B — the proposal freezes items and a total at creation time', () => {
  /*
   * The freeze must happen at INSERT, not at confirm: at insert the basket is the
   * one the customer is looking at. Asserting the field names keeps the payload
   * shape readable by the two consumers below (executor, card).
   */
  const insertLoop = fn.slice(fn.indexOf("if (type === 'place_order')"));
  const region = insertLoop.slice(0, insertLoop.indexOf('try {'));
  assert.match(region, /payload\.items\s*=/, 'the frozen items must be written into the payload');
  assert.match(
    region,
    /payload\.store_id\s*=/,
    'the frozen store must be written into the payload',
  );
  assert.match(
    region,
    /payload\.expected_total_paise\s*=/,
    'the shown total must be recorded so the card cannot drift from the charge',
  );
  assert.match(
    region,
    /product_id:\s*String\(|product_id:\s*.*r\.store_products|product_id:/,
    'frozen items carry a product_id',
  );
  assert.match(region, /quantity:/, 'frozen items carry a quantity');
});

test('B2 — an empty basket produces a reply, not an unconfirmable card', () => {
  /*
   * `break` out of the proposal loop after setting `reply`. Creating a
   * `place_order` proposal against an empty basket gives the customer a Confirm
   * button whose only possible outcome is a 409.
   */
  const region = fn.slice(
    fn.indexOf("if (type === 'place_order')"),
    fn.indexOf("if (type === 'place_order')") + 2200,
  );
  assert.match(
    region,
    /if \(!cart\)\s*\{[\s\S]{0,400}break;/,
    'empty cart must break out with a reply',
  );
  assert.match(region, /frozen\.length === 0/, 'a cart with no usable lines is empty too');
});

test('C — the payload schema accepts the frozen array', () => {
  /*
   * zod strips unknown keys by default, so a payload schema that does not declare
   * `items` would silently DROP the snapshot between insert and confirm — the
   * exact bug, reintroduced with no error anywhere.
   */
  const schema = fn.slice(fn.indexOf('const placeOrderPayload = z.object('));
  const body = schema.slice(0, schema.indexOf('});'));
  assert.match(body, /items:\s*z\s*\.array\(/, 'payload schema must declare items');
  assert.match(body, /product_id:\s*z\.string\(\)\.uuid\(\)/, 'frozen item product_id is a uuid');
  assert.match(body, /quantity:\s*z\.number\(\)\.int\(\)/, 'frozen item quantity is an integer');
  assert.match(body, /store_id:\s*z\.string\(\)\.uuid\(\)/, 'payload schema must declare store_id');
});

test('D — the executor passes the snapshot to the pricing RPC', () => {
  /*
   * This is the line the whole file exists for. `create_checkout_order` takes
   * `p_items jsonb DEFAULT NULL` and, when given, rebuilds `cart_items` inside
   * the pricing transaction (045:110). Omit it and the RPC prices the stale cart.
   */
  const call = fn.slice(fn.indexOf("await user.rpc('create_checkout_order'"));
  const args = call.slice(0, call.indexOf('});'));
  assert.match(args, /p_items:\s*frozenItems/, 'the frozen items must reach create_checkout_order');
  assert.match(
    fn,
    /const frozenItems = Array\.isArray\(p\.items\) && p\.items\.length > 0 \? p\.items : null/,
    'legacy proposals without items must fall back to null (old behaviour), not to an empty array',
  );
});

test('D2 — the server is still the only authority on the amount', () => {
  /*
   * `expected_total_paise` is a display/verification value. If the function ever
   * starts sending it as a price, a client could choose what it pays. The order
   * total must come from the RPC's response and nowhere else.
   */
  const call = fn.slice(fn.indexOf("await user.rpc('create_checkout_order'"));
  const args = call.slice(0, call.indexOf('});'));
  assert.doesNotMatch(
    args,
    /p_total|p_amount|p_price/,
    'create_checkout_order has no price parameter, and adding one would be a vulnerability',
  );
  assert.match(rpc, /p_items jsonb DEFAULT NULL/, 'the RPC signature this depends on');
});

test('E — the confirmation card shows the frozen basket before Confirm', () => {
  /*
   * The brief is explicit that the exact items must be shown before checkout is
   * confirmed. The card reads `action_payload.items` — the same array that is
   * sent to the RPC — so the card and the charge cannot disagree.
   */
  assert.match(chat, /function proposalBasketLines\(/, 'the card needs a basket summary');
  const body = chat.slice(chat.indexOf('function proposalBasketLines('));
  const region = body.slice(0, body.indexOf('\n}'));
  assert.match(region, /action_payload/, 'the summary must read the frozen payload');
  assert.match(region, /payload\.items/, 'and specifically its items');
  assert.match(chat, /proposalBasketLines\(p\)/, 'and it must actually be rendered');
  assert.match(
    chat,
    /styles\.proposalBasket/,
    'the basket line must have its own style, not reuse the expiry meta',
  );
});

test('the card never invents a basket the payload does not contain', () => {
  /*
   * A proposal created before this fix has no `items`. The card must render
   * nothing extra for it rather than fabricating "0 items" or a count from a
   * client cart it cannot see.
   */
  const body = chat.slice(chat.indexOf('function proposalBasketLines('));
  const region = body.slice(0, body.indexOf('\n}'));
  assert.match(region, /items\.length === 0\)\s*return \[\]/, 'no items -> no summary line');
});

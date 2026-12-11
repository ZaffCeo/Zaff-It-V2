/**
 * Store reliability — the rules `102_store_reliability.sql` must keep.
 *
 * A derived score is easy to get wrong in ways no screenshot shows: it can
 * punish a shop for a customer's cancelled order, count a multi-seller parent and
 * its children as two purchases, or hand a brand-new shop a confident 1.0. Each
 * test below is one of those, pinned to the SQL that implements it.
 *
 * The arithmetic itself is verified against production rows after the migration
 * is applied (the verify queries are at the bottom of the file); this suite is
 * about the shape of the rule, which is what a later edit is most likely to break.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const FILE = 'infrastructure/database/102_store_reliability.sql';

const raw = readFileSync(join(root, FILE), 'utf8');
/** Comments stripped: prose must not be able to satisfy an assertion. */
const sql = raw.replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ');

test('one view, no table', () => {
  assert.match(sql, /create or replace view public\.store_reliability/i);
  assert.equal(
    /create table[^;]*public\.store_reliability\b/i.test(sql),
    false,
    'a stored table would be stale the moment an order ends',
  );
});

test('the aggregate is not limited to the caller’s own orders', () => {
  // An invoker-rights view over `orders` sees only the caller's rows, i.e. a
  // per-customer number wearing a per-shop label.
  assert.match(
    raw,
    /with \(security_invoker = false\)/i,
    'reliability must aggregate every customer’s ended orders',
  );
  // …and that decision must stay documented, because it is what stops the next
  // person from adding a customer column to the view.
  assert.match(raw, /do not add row-level columns/i);
});

test('a customer cancellation is not evidence about the shop', () => {
  assert.match(
    sql,
    /and eo\.cancelled_by = eo\.store_owner_user_id\s*\)\s*as seller_cancelled_orders/i,
    'attribution must match the cancelling actor against the store owner',
  );
  assert.match(
    sql,
    /and eo\.cancelled_by = eo\.customer_id\s*\)\s*as customer_cancelled_orders/i,
    'a customer cancellation must be recognised from the order itself, not from a merchant join that can be null',
  );
  assert.match(
    sql,
    /as unattributed_cancellations/i,
    'cancellations we cannot attribute must be named, not silently dropped',
  );
  // The rate's denominator: delivered + seller-cancelled, nothing else.
  assert.match(
    sql,
    /coalesce\(os\.delivered_orders, 0\) \+ coalesce\(os\.seller_cancelled_orders, 0\) = 0/,
    'the denominator must be delivered + seller-cancelled',
  );
  assert.match(
    sql,
    /coalesce\(os\.delivered_orders, 0\) \+ coalesce\(os\.seller_cancelled_orders, 0\) \+ 2\)::numeric/,
    'a customer cancellation must not appear in the smoothed denominator',
  );
});

test('a parent order is not counted alongside its children', () => {
  assert.match(
    sql,
    /not exists \(\s*select 1 from public\.orders child where child\.parent_order_id = o\.id\s*\)/i,
    'one purchase must count once; the children are the seller-level truth',
  );
});

test('an unmeasured shop gets null, never a number', () => {
  assert.match(sql, /when fulfilment_rate is null then null/i);
  assert.match(
    sql,
    /delivered_orders \+ seller_cancelled_orders >= 5\s+as has_enough_history/i,
    'history must mean evidence about the shop — a customer who cancelled is not evidence',
  );
  assert.match(sql, /null\s+as fulfilment_rate|end\s+as fulfilment_rate/i);
});

test('an open dispute counts against the shop until it is resolved', () => {
  assert.match(
    sql,
    /where d\.status in \('open', 'in_review'\)/i,
    'only unadjudicated disputes count; resolved and rejected must not',
  );
  assert.match(
    sql,
    /coalesce\(rs\.up_ratings, 0\) \+ coalesce\(rs\.down_ratings, 0\) \+ coalesce\(ds\.open_disputes, 0\) = 0/,
    'a dispute is a negative rating that disappears when adjudicated',
  );
});

test('grants are authenticated-only', () => {
  assert.match(
    sql,
    /revoke all on public\.store_reliability from public, anon, authenticated/i,
  );
  assert.match(sql, /grant select on public\.store_reliability to authenticated/i);
  assert.equal(
    /grant select on public\.store_reliability to[^;]*\banon\b/i.test(sql),
    false,
    'anon must not be able to enumerate every shop’s order counts',
  );
});

test('the verify queries cover the two ways the numbers can lie', () => {
  assert.match(
    raw,
    /\+ unattributed_cancellations <> orders_considered/i,
    'the buckets must be proven to add up to the denominator',
  );
  assert.match(raw, /orders_considered = 0 and score is not null/i);
});

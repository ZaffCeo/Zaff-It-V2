/**
 * `seller_sku_limit()` exists twice, and the two copies must agree.
 *
 * The house shop is the platform's own dark store and nobody bills it, so it must
 * not be capped at the free tier's thirty SKUs — that cap is the reason
 * `163_seed_catalog_grocery.sql` could never apply. The branch lives in
 * `137_seller_plans_trial.sql`, where the limit is defined, because a fresh
 * database needs it *before* 163 runs.
 *
 * The deployed database has already run 137 and will never run it again, so
 * `194_house_shelf_and_duplicate_produce.sql` carries the same body. Two copies of
 * one function is how they drift apart six months from now and a merchant's shop
 * silently becomes unlimited (or our own shelf silently becomes capped again),
 * so this test compares them character for character after normalising whitespace.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const read = (file: string) =>
  readFileSync(join(repoRoot, 'infrastructure', 'database', file), 'utf8');

/** The body of `create or replace function public.seller_sku_limit(...)` up to `$$;`. */
function sellerSkuLimitBody(sql: string, file: string): string {
  const start = sql.indexOf('create or replace function public.seller_sku_limit');
  assert.ok(start >= 0, `${file} no longer defines seller_sku_limit()`);
  const end = sql.indexOf('\n$$;', start);
  assert.ok(end > start, `${file}: unterminated seller_sku_limit()`);
  return sql
    .slice(start, end)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join('\n');
}

test('both copies of seller_sku_limit() are the same function', () => {
  const defining = sellerSkuLimitBody(read('137_seller_plans_trial.sql'), '137');
  const reapplied = sellerSkuLimitBody(read('194_house_shelf_and_duplicate_produce.sql'), '194');

  assert.equal(
    reapplied,
    defining,
    '137 and 194 disagree about seller_sku_limit() — the house-shop exemption must be ' +
      'identical in both, or one of them is silently wrong depending on when the ' +
      'database was built',
  );
});

test('the house shop is exempt and a merchant is not', () => {
  const body = sellerSkuLimitBody(read('137_seller_plans_trial.sql'), '137');
  assert.match(body, /if public\.store_is_house\(p_store_id\) then\s+return 1000000;/s);
  assert.match(
    body,
    /return public\.seller_free_sku_limit\(\)/,
    'the merchant free tier must survive',
  );
  assert.match(
    body,
    /coalesce\(v_limit, 1000000\)/,
    "Elite's NULL limit must still mean unlimited",
  );
});

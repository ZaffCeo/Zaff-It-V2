/**
 * The category tiles' two-name design must not be "fixed" by someone who does
 * not know it is deliberate.
 *
 * ── THE TRAP (found in Pass 27) ─────────────────────────────────────────────
 * Every tile in `KWICK_CATEGORY_META` carries BOTH names:
 *
 *   { titleKey: 'catFruitsVeg', title: 'Fresh Fruits & Veg', ... }
 *
 * `titleKey` is what renders (`t?.[item.titleKey]`); `title` is the English
 * fallback used by tests, analytics and the search index — three consumers that
 * must NOT change when the customer switches to Marwari. The i18n audit used to
 * count the fallback as untranslated copy, reporting sixteen strings that were
 * not debt at all.
 *
 * The dangerous "fix" is obvious and wrong: delete the English `title` to make the
 * number go down. That breaks search (no locale-independent name), the analytics
 * key and the tests. This file pins the design so the audit rule and the source
 * have to keep agreeing.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const meta = readFileSync(
  new URL('../src/features/catalogue/categoryMeta.ts', import.meta.url),
  'utf8',
);
const audit = readFileSync(new URL('../../../scripts/i18n-audit.mjs', import.meta.url), 'utf8');
const grid = readFileSync(
  new URL('../src/features/catalogue/components/CategoryGrid.tsx', import.meta.url),
  'utf8',
);

test('every category tile keeps both a titleKey and an English fallback', () => {
  /*
   * Checked line-pair-wise rather than by parsing object literals: the file has
   * multi-line entries and comments between fields, and a regex over "the object"
   * matched the wrong spans (it reported a missing titleKey on a tile that has
   * one two lines up). What actually matters is that the two fields stay in the
   * same *neighbourhood* for every tile.
   */
  /*
   * Scope to the two tile *lists* — `KWICK_CATEGORY_META` and
   * `SAME_DAY_CATEGORY_META`. Splitting the whole file also picked up
   * `DELIVERY_TIER_META`, whose entries legitimately have a `title` and no
   * `titleKey` (its copy is a stale duplicate; the panel reads the dictionary).
   */
  const tileSection = meta.slice(
    meta.indexOf('export const KWICK_CATEGORY_META'),
    meta.indexOf('export const REQUEST_IT_TILE'),
  );
  const blocks = tileSection.split('  {').slice(1); // one entry per tile
  assert.ok(blocks.length >= 15, `expected both tile lists, found ${blocks.length} entries`);

  for (const block of blocks) {
    const hasKey = block.includes('titleKey:');
    /*
     * Both quote styles: "Men's\nFashion" has to use double quotes because of the
     * apostrophe, and an earlier version of this test called that "missing".
     */
    const hasFallback = block.includes("title: '") || block.includes('title: "');
    if (!hasKey && !hasFallback) continue; // not a tile entry
    assert.ok(hasKey, `tile lost its titleKey: ${block.slice(0, 160)}`);
    assert.ok(hasFallback, `tile lost its English fallback: ${block.slice(0, 160)}`);
  }
});

test('the grid renders the translated name, never the fallback directly', () => {
  /*
   * `t?.[item.titleKey] ?? item.title` — translated first, English only when the
   * language has no entry. A bare `item.title` here means the Marwari tile says
   * "Fresh Fruits & Veg".
   */
  assert.ok(
    grid.includes('[item.titleKey]'),
    'the grid no longer reads item.titleKey — the translated label is gone',
  );
  assert.ok(grid.includes('?? item.title'), 'the English fallback chain was removed from the grid');
});

test('the audit skips a title that has a sibling titleKey', () => {
  assert.ok(
    audit.includes('TITLE_KEYED'),
    'the titleKey exception was removed from the audit — 16 fake strings will reappear',
  );
  assert.ok(
    audit.includes('titleKey') && audit.includes('continue'),
    'the audit no longer skips titleKey-backed fallbacks',
  );
});

test('the fallback is not counted, but an untranslated field still is', () => {
  /*
   * The rule has to stay narrow. `REQUEST_IT_TILE` used to carry a `title` with
   * no `titleKey`, and the audit reported it on purpose. It now carries both —
   * the grid renders `t.reqItTitle` — so the tile is *legitimately* skipped, and
   * what this test guards is that the exception stays per-field: the wallet's
   * `labelKey` rule skips `label`, and nothing lets a bare `title`, `body` or
   * `cta` through.
   */
  const at = meta.indexOf('export const REQUEST_IT_TILE');
  const requestIt = meta.slice(at, at + 400);
  assert.ok(
    requestIt.includes('titleKey:'),
    'the Request-It tile lost its key — the grid renders English',
  );
  assert.ok(requestIt.includes("title: '"), 'the tile lost its English fallback');

  assert.ok(audit.includes('LABEL_KEYED'), 'the labelKey exception was removed from the audit');
  const labelRule = audit.slice(audit.indexOf('LABEL_KEYED'), audit.indexOf('LABEL_KEYED') + 400);
  assert.ok(
    labelRule.includes('/^label:/'),
    'the labelKey exception must only apply to a `label:` field, not to any copy field',
  );
});

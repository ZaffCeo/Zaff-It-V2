/**
 * Source-shape guards for the "we don't stock it" rail.
 *
 * These are deliberately not render tests: what must never regress is the *shape of
 * the contract* — a web result is not a product. If someone adds an Add button or a
 * price to this card, the customer is offered something we cannot deliver, and that
 * is a bug no snapshot would catch in words.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const RAIL = 'apps/mobile/src/features/search/components/WebCatalogueRail.tsx';
const HOOK = 'apps/mobile/src/features/search/hooks/useWebCatalogue.ts';
const SCREEN = 'apps/mobile/src/screens/customer/discovery/UniversalSearchScreen.tsx';

const rail = readFileSync(RAIL, 'utf8');
const hook = readFileSync(HOOK, 'utf8');
const screen = readFileSync(SCREEN, 'utf8');

test('the rail cannot price or add anything', () => {
  for (const forbidden of ['formatPaise', 'addToCart', 'Add to cart', '₹']) {
    assert.ok(!rail.includes(forbidden), `${RAIL} must not mention ${forbidden}`);
  }
  assert.ok(rail.includes('onRequest('), 'the one action is a request');
});

test('the lookup only runs on a real miss, after typing stops', () => {
  assert.ok(hook.includes('useWebCatalogue(query, missState)') === false);
  assert.ok(screen.includes('useWebCatalogue(query, missState)'), 'gated by the miss state');
  assert.ok(screen.includes('rows.length === 0 && query.trim().length >= 3'));
  assert.match(hook, /DEBOUNCE_MS = \d+/);
});

test('a failed lookup is silent, not an error banner', () => {
  assert.ok(hook.includes('.catch(() =>'), 'failure clears the rail');
  assert.ok(!hook.includes('ErrorRetryBanner'));
});

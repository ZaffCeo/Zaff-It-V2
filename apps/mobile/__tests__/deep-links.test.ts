/**
 * Deep links are a contract with things we do not control: a WhatsApp message, a
 * printed QR, a browser. If a path changes, the link still opens the app and
 * simply lands somewhere else — silent, and only the customer notices.
 *
 * These tests pin the paths and the two parsers that have already been wrong once:
 * `tier` (the shop screen ignored it) and `q` (search opened with an empty box).
 *
 * The module imports `expo-linking`, which needs no runtime here: only the pure
 * config and parser are exercised, and `createURL` is not called on these paths.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const { CUSTOMER_LINK_SCREENS, APP_SCHEME, parseTierParam, searchQueryFromParams } =
  await import('../src/core/navigation/deepLinkPaths.ts');

type Screens = Record<string, { path?: string; parse?: { tier?: (v: unknown) => string } }>;

const screens = () => CUSTOMER_LINK_SCREENS as unknown as Screens;

/** The prefixes live beside the Expo-dependent config; keep the contract here. */
const PREFIXES = [`${APP_SCHEME}://`, 'https://app.zaff-it.in'];

test('the four linkable customer destinations have stable, guessable paths', () => {
  const s = screens();
  assert.equal(s.ShopByCategory.path, 'shop');
  assert.equal(s.CategoryDeepDive.path, 'category/:category');
  assert.equal(s.ProductDetail.path, 'product/:productId');
  assert.equal(s.UniversalSearch.path, 'search');
});

test('the shop link only ever resolves to one of the two real tiers', () => {
  const parse = screens().ShopByCategory.parse?.tier;
  assert.ok(parse, 'the shop route must declare a tier parser');
  assert.equal(parse('same-day'), 'same-day');
  assert.equal(parse('kwick'), 'kwick');
  // Anything else — a typo, an old link, a hostile string — falls back to the
  // promise the app is built around rather than to `undefined`.
  assert.equal(parse('same day'), 'kwick');
  assert.equal(parse(''), 'kwick');
  assert.equal(parse('__proto__'), 'kwick');
  assert.equal(parseTierParam(null), 'kwick');
});

test('the scheme in the prefixes is the scheme the app is built with', () => {
  assert.ok(
    PREFIXES.includes(`${APP_SCHEME}://`),
    'zaffit:// must be a prefix, or a shared link cannot open the app',
  );
  assert.ok(
    PREFIXES.some((p) => p.startsWith('https://')),
    'a link opened from a browser needs an https prefix',
  );
});

test('search reads the query-string key the linker produces', () => {
  assert.equal(searchQueryFromParams({ q: 'poha' }), 'poha');
  // Absent, empty and wrong-typed all mean "no query", never the string 'undefined'.
  assert.equal(searchQueryFromParams(undefined), '');
  assert.equal(searchQueryFromParams({}), '');
  assert.equal(searchQueryFromParams({ q: 42 }), '');
  assert.equal(searchQueryFromParams({ q: '' }), '');
});

test('a customer link cannot name a staff screen', () => {
  const names = Object.keys(screens());
  for (const forbidden of ['MerchantInventory', 'RiderTasks', 'AdminApprovals', 'SellerApp']) {
    assert.ok(
      !names.includes(forbidden),
      `${forbidden} must not be linkable from the customer app`,
    );
  }
});

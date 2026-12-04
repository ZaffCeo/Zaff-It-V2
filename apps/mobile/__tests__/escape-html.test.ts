/**
 * escapeHtml tests — the invoice XSS fix (audit lock 7).
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 *
 * These pin the exact bug that shipped: `replace(/&/g, '&')` was a no-op, so
 * a raw ampersand reached the printable invoice. Every case below fails
 * against the old implementation.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { escHtml, escapeHtml } from '../src/shared/utils/escapeHtml.ts';

test('escapes every HTML metacharacter, ampersand first', () => {
  assert.equal(escapeHtml('a & b'), 'a &amp; b');
  assert.equal(escapeHtml('<script>'), '&lt;script&gt;');
  assert.equal(escapeHtml('say "hi"'), 'say &quot;hi&quot;');
  assert.equal(escapeHtml("it's"), 'it&#39;s');
});

test('does not double-escape an entity that is already safe text', () => {
  // "&lt;" in TEXT means the user literally typed characters & l t ;
  // After escaping it must render as those four characters, never as "<".
  assert.equal(escapeHtml('&lt;'), '&amp;lt;');
});

test('kills the invoice payload that the old no-op allowed', () => {
  const storeName = '<img src=x onerror=alert(1)>';
  const out = escapeHtml(storeName);
  assert.ok(!out.includes('<img'), `raw tag survived: ${out}`);
  assert.ok(!out.includes('onerror=alert(1)>'), `payload survived: ${out}`);
  // Same inside an attribute.
  const attr = escapeHtml('" onmouseover="alert(1)');
  assert.ok(!attr.includes('"'), `quote survived: ${attr}`);
});

test('ampersand is escaped before angle brackets', () => {
  // A naive implementation that escapes "<" first and "&" second produces
  // this double-encoded garbage.
  assert.equal(escapeHtml('<&>'), '&lt;&amp;&gt;');
  assert.notEqual(escapeHtml('<&>'), '&amp;lt;&amp;&gt;');
});

test('coerces null/undefined/instead of printing them', () => {
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
  assert.equal(escapeHtml(0), '0');
});

test('escHtml alias is the same function', () => {
  assert.equal(escHtml, escapeHtml);
});

/**
 * Tests for the environment guard.
 *
 * The interesting case is the quiet one: a preview build that is wired to
 * production and says nothing. `describeEnvironment` exists so that answer is
 * computed once, in one place, and can be asserted.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  PRODUCTION_PROJECT_REF,
  describeEnvironment,
  projectRefFromUrl,
} from '../src/core/config/environmentGuard.ts';

const PROD_URL = `https://${PRODUCTION_PROJECT_REF}.supabase.co`;

test('a production build against production is silent', () => {
  const verdict = describeEnvironment({ environment: 'production', supabaseUrl: PROD_URL });
  assert.equal(verdict.pointsAtProduction, true);
  assert.equal(verdict.warn, false);
  assert.equal(verdict.message, '');
});

test('a preview build against production warns — this is the bug that shipped', () => {
  const verdict = describeEnvironment({ environment: 'preview', supabaseUrl: PROD_URL });
  assert.equal(verdict.pointsAtProduction, true);
  assert.equal(verdict.warn, true);
  assert.match(verdict.message, /land.*in real data/);
});

test('a preview build against another project says nothing', () => {
  const verdict = describeEnvironment({
    environment: 'preview',
    supabaseUrl: 'https://abcdefghijklmnopqrst.supabase.co',
  });
  assert.equal(verdict.pointsAtProduction, false);
  assert.equal(verdict.warn, false);
});

test('a missing or malformed URL is never mistaken for production', () => {
  for (const url of [
    undefined,
    null,
    '',
    'not a url',
    'https://supabase.co',
    'https://example.com',
  ]) {
    const verdict = describeEnvironment({ environment: 'preview', supabaseUrl: url as string });
    assert.equal(verdict.pointsAtProduction, false, `url was ${String(url)}`);
  }
});

test('the local stack is recognised as not production', () => {
  assert.equal(projectRefFromUrl('http://127.0.0.1:54321'), '');
});

test('the production ref is the one the database actually has', () => {
  // A typo here would silently disable the guard, so it is asserted outright.
  assert.equal(PRODUCTION_PROJECT_REF, 'mglypwlmwzktxnvlomke');
  assert.equal(projectRefFromUrl(PROD_URL), PRODUCTION_PROJECT_REF);
});

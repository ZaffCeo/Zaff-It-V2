/**
 * The health endpoint is the answer to "app nahi chal rahi" — so what it says matters.
 *
 * These guard the properties that make it useful rather than decorative: it can be hit
 * without a token, a broken database produces a failing status code (a monitor that
 * only looks at 200s would call a dead database healthy), and it never describes the
 * system it is checking.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SOURCE = readFileSync(
  new URL('../../../supabase/functions/health/index.ts', import.meta.url),
  'utf8',
);
const DEPLOY = JSON.parse(
  readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'),
) as { scripts: Record<string, string> };

test('a dead database answers 503, not 200', () => {
  assert.match(SOURCE, /status: db === 'up' \? 200 : 503/);
});

test('the endpoint accepts GET and HEAD — every monitor starts there', () => {
  assert.match(SOURCE, /'GET, HEAD, POST, OPTIONS'/);
});

test('it is deployed without a JWT, or the monitor gets 401 and the alert never fires', () => {
  assert.match(
    DEPLOY.scripts['functions:deploy']!,
    /functions deploy health --yes --no-verify-jwt/,
  );
});

test('it describes nothing about the system it checks', () => {
  for (const forbidden of ['postgres_version', 'row_count', 'table_name', 'anon_key']) {
    assert.ok(!SOURCE.includes(forbidden), `health leaks ${forbidden}`);
  }
});

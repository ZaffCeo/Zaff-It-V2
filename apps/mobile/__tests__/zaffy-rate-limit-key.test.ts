/**
 * The rate-limit key must never be refused for its *shape*.
 *
 * Bug this pins down (2026-12-07): `check_rate_limit` returned FALSE for any
 * key outside `[a-zA-Z0-9:_-]`. Anonymous callers are identified by client IP,
 * so the key ended in `1.2.3.4`; the RPC said FALSE, the function read FALSE as
 * "over the limit", and every anonymous visitor got
 *
 *     429  RATE_LIMITED  Too many Zaffy requests. Try again shortly.
 *
 * on their first ever request — for weeks, across deploys — while
 * `rate_limit_events` stayed empty, because the charset guard returns before
 * the INSERT. Nothing in the logs pointed at the key.
 *
 * The invariants worth keeping are the opposite of what the guard assumed:
 *   1. the key the function sends is always acceptable to the RPC;
 *   2. a refusal the RPC cannot substantiate (error / no answer) is NOT a 429.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const fnSource = readFileSync(join(root, 'supabase/functions/zaffy-ai-assistant/index.ts'), 'utf8');
const migration = readFileSync(join(root, 'infrastructure/database/078_rate_limit_key_charset.sql'), 'utf8');

/** The sanitiser the function applies to the key, copied from index.ts. */
const sanitise = (key) => key.replace(/[^a-zA-Z0-9:_.@-]/g, '_').slice(0, 120);

/** The charset the RPC used to enforce, kept here so the test can prove it failed. */
const OLD_RPC_CHARSET = /^[a-zA-Z0-9:_-]{1,120}$/;

test('the key built for anonymous traffic used to be rejected by the RPC', () => {
  [1, 2, 3, 4].forEach(() => {
    const key = `zaffy:anon:anon:${['203', '0', '113', '7'].join('.')}`;
    assert.equal(OLD_RPC_CHARSET.test(key), false, 'IPv4 keys are the regression');
  });
});

test('every real caller shape survives the sanitiser', () => {
  const keys = [
    `zaffy:anon:anon:203.0.113.7`,                        // IPv4
    `zaffy:anon:anon:2405:201:8009:3a1b::42`,             // IPv6
    `zaffy:user:9f1c0a52-6a4e-4b0e-9c1a-2f8a1d3e5b70`,    // uuid user id
    `zaffy:anon:anon:3f9a1b2c`,                          // random fallback
  ];
  for (const key of keys) {
    const out = sanitise(key);
    assert.equal(out, key, `sanitiser must not mangle a legitimate key: ${key}`);
    assert.match(out, /^[a-zA-Z0-9:_.@-]{1,120}$/);
  }
});

test('the sanitiser bounds length and never returns an empty key', () => {
  const long = `zaffy:user:${'a'.repeat(400)}`;
  assert.equal(sanitise(long).length, 120);
  const nasty = sanitise(`zaffy:user:\u0000\r\n/*'; drop table x; --`);
  assert.ok(nasty.length > 0);
  assert.match(nasty, /^[a-zA-Z0-9:_.@-]+$/);
});

test('the function sanitises the key before calling the RPC', () => {
  assert.match(fnSource, /\.replace\(\/\[\^a-zA-Z0-9:_\.@-\]\/g, '_'\)/);
  assert.match(fnSource, /p_key:\s*dbRateKey/);
});

test('an RPC error is not treated as a rate-limit refusal', () => {
  /* The 429 branch must be guarded by the absence of an error, not just by
   * `dbAllowed === false`: an RPC that fails returns data=null, and a stricter
   * `!== true` check would have turned every transient DB blip into a 429. */
  const branch = fnSource.slice(fnSource.indexOf('const dbRateKey'), fnSource.indexOf('const ctx: ToolCtx'));
  assert.match(branch, /if \(!rlError && dbAllowed === false\)/);
  assert.doesNotMatch(branch, /if \(dbAllowed !== true\)/);
});

test('migration 078 sanitises instead of refusing, and keeps the length cap', () => {
  assert.match(migration, /regexp_replace\(coalesce\(p_key, ''\)/);
  assert.match(migration, /left\(NULLIF\(v_key, ''\), 120\)/);
  assert.doesNotMatch(migration, /RETURN FALSE;\s*END IF;\s*PERFORM pg_advisory/);
  /* the old shape-guard must be gone from the new body */
  assert.equal(
    /p_key !~ '\^\[a-zA-Z0-9:_-\]\{1,120\}\$'/.test(migration),
    false,
    'the charset guard that caused the outage must not survive in 078',
  );
});

test('a refused conversation insert degrades to an ephemeral reply, never a 500', () => {
  /* The conversation insert is the only write made with the caller's token, so
   * it is the only one RLS can refuse. Unwrapping `.single()` without checking
   * the error turned that into a TypeError read off null. */
  const start = fnSource.indexOf('// 1. Conversation (user mode persists; anon is ephemeral)');
  assert.ok(start > 0, 'conversation bootstrap block must be findable');
  const block = fnSource.slice(start, start + 2400);
  assert.match(block, /const \{ data: created, error: convError \}/);
  assert.match(block, /convId = !convError && created \? String\(\(created as Json\)\.id\) : null/);
  assert.match(block, /if \(convId\) \{\s*\n\s*const \{ data: msgs \}/);
});

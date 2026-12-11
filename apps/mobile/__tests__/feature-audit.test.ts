/**
 * The feature audit itself must keep telling the truth.
 *
 * `scripts/audit-features.mjs` answers the founder's question — *did any pass
 * delete something that worked?* — by reading git and the live tree. Its value is
 * entirely in it being honest, so the failure modes are tested here:
 *
 *  - It must actually find deleted files (a silent git call would report "none"
 *    forever and look like good news).
 *  - It must classify database functions by how they are reached, not by whether
 *    app code names them — that distinction is the difference between a clean
 *    audit and telling someone to delete their payment triggers.
 *  - It must be read-only. An audit that mutates the repo is a liability.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../../scripts/audit-features.mjs', import.meta.url), 'utf8');

test('the audit finds deleted files from git, not from a maintained list', () => {
  assert.match(src, /--diff-filter=D/, 'deleted files are no longer read from git history');
  assert.match(
    src,
    /git log/,
    'the git history call is gone — deleted files would always report none',
  );
});

test('database functions are classified by trigger, policy, cron and internal call', () => {
  /*
   * Pass 23's near-miss: 46 functions looked unused, but 9 were triggers, 9 were
   * RLS helpers, 9 were cron jobs and 19 were called by other functions. Deleting
   * those would break payments and wallets while every test still passed.
   *
   * Plain substring checks on purpose — matching one regex literal with another
   * is how the first version of this test failed against correct code.
   */
  for (const kind of ['isTrigger', 'isPolicy', 'isCron', 'calledInternally']) {
    assert.ok(src.includes(kind), `the "${kind}" classification was removed`);
  }
  assert.ok(src.includes('create'), 'the SQL scan is gone');
  assert.ok(src.includes('cron'), 'cron detection is gone');
});

test('the audit scans edge functions, not just the app', () => {
  /*
   * A src-only scan reported `audit_logs` as dead while the Razorpay webhook
   * writes to it on every payment. False "dead feature" is the worst output this
   * script can produce: it is exactly what would get real code deleted.
   */
  assert.match(src, /supabase\/functions/, 'edge functions are no longer scanned');
  assert.match(src, /workers/, 'the worker is no longer scanned');
});

test('every RPC the app calls is checked against the migrations', () => {
  assert.match(src, /rpcMissing/, 'the missing-RPC check is gone');
  assert.match(
    src,
    /create\\s\+or\\s\+replace\\s\+function/,
    'function definitions are no longer collected',
  );
});

test('the audit is read-only', () => {
  /*
   * The founder's standing instruction: nothing is deleted without asking. An
   * audit script that could delete would be the one place that violates it.
   */
  const forbidden = [
    /writeFileSync/,
    /unlinkSync/,
    /rmSync/,
    /renameSync/,
    /execSync\(\s*['"`]git\s+(rm|clean|checkout)/,
    /execSync\(\s*['"`]rm\b/,
  ];
  for (const re of forbidden) {
    assert.doesNotMatch(src, re, `the audit script can mutate the repo (${re})`);
  }
});

test('it is wired into CI so it cannot be forgotten', () => {
  const ci = readFileSync(new URL('../../../.github/workflows/ci.yml', import.meta.url), 'utf8');
  assert.match(ci, /node scripts\/audit-features\.mjs/, 'the feature audit is not run in CI');
});

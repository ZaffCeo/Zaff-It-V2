/**
 * Zaff Shield invariants, checked against migration source.
 *
 * ── WHY THESE ARE STATIC, NOT EXECUTING ─────────────────────────────────────
 * `infrastructure/tests/shield_tamper.sql` is the real proof that the attacks are
 * refused, but it needs psql + a live DATABASE_URL. It does not run in the default
 * gate, and a guard that only exists in a file nobody runs is exactly how the
 * SECURITY DEFINER no-op in round 15 shipped.
 *
 * These assertions read the migration text and encode the properties that make the
 * COD system safe. They cannot prove a policy is correct. They *can* prove that
 * nobody has quietly deleted the RTO attribution rule, turned the scoring of
 * "unreachable" back on, made the COD ledger mutable, or removed the admin gate from
 * a money-touching function.
 *
 * Every assertion below corresponds to a decision that was made deliberately and
 * would be easy to undo by accident.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');

/*
 * Reads the directory, not `git ls-files` — round 15's version of this pattern
 * scanned zero files because the new migrations were untracked, and every
 * assertion passed vacuously.
 */
const migrationFiles = (): string[] =>
  readdirSync(join(root, 'infrastructure/database'))
    .filter((f) => f.endsWith('.sql'))
    .sort();

const readMigration = (prefix: string): string => {
  const file = migrationFiles().find((f) => f.startsWith(prefix));
  assert.ok(file, `migration ${prefix}*.sql is missing`);
  return readFileSync(join(root, 'infrastructure/database', file!), 'utf8');
};

const allSql = (): string =>
  migrationFiles()
    .map((f) => readFileSync(join(root, 'infrastructure/database', f), 'utf8'))
    .join('\n');

/** Strip SQL comments so prose *about* a rule is not mistaken for the rule. */
const stripComments = (sql: string): string =>
  sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');

test('the Shield migrations exist', () => {
  for (const prefix of ['082_', '083_', '084_', '085_', '086_']) {
    assert.ok(
      migrationFiles().some((f) => f.startsWith(prefix)),
      `migration ${prefix} is missing — Zaff Shield is incomplete`,
    );
  }
});

test('there is exactly one RTO attribution table, not three', () => {
  /*
   * The brief asks for RTO reasons, attribution and analytics. The failure mode is
   * building a second table beside the one that already works — round 15 found
   * `product_prices`/`change_history` half-built while a new audit table was added.
   */
  const sql = stripComments(allSql());
  const creates = sql.match(/create table if not exists public\.shield_rto_events/gi) ?? [];
  assert.equal(creates.length, 1, `shield_rto_events is declared ${creates.length} times`);
});

test('"customer unreachable" never counts against the customer', () => {
  /*
   * The single most important fairness rule in the brief (§6): a phone that rang
   * out is not proof of intent. If someone "fixes" the taxonomy so unreachable is
   * customer-attributed, the risk engine starts penalising people for being in a
   * low-signal area — which is most of Makrana.
   */
  const sql = stripComments(readMigration('082_'));
  assert.match(sql, /when\s+'customer_unreachable'\s+then\s+'unverified'/i);

  const counts = sql.match(
    /shield_rto_counts_against_customer[\s\S]{0,400}?select\s+p_reason\s+in\s*\(([^)]*)\)/i,
  );
  assert.ok(counts, 'shield_rto_counts_against_customer not found');
  assert.ok(!/unreachable/.test(counts![1]), 'unreachable must not appear in the penalty list');
  assert.match(counts![1], /customer_refused/);
  assert.match(counts![1], /wrong_address/);
});

test('a reschedule neither ends the order nor consumes an attempt', () => {
  /*
   * A bug found by running the test, not by reading the code: the first version
   * finalised an RTO on the second reschedule, so a rider could end any order by
   * recording "customer asked to reschedule" twice.
   */
  const sql = stripComments(readMigration('082_'));
  assert.match(
    sql,
    /if\s+v_reason\s*=\s*'customer_requested_reschedule'\s*then\s*v_is_final\s*:=\s*false/i,
    'reschedule must be explicitly excluded from finality',
  );
  assert.match(
    sql,
    /reason\s*<>\s*'customer_requested_reschedule'/i,
    'reschedule must be excluded from the attempt count',
  );
});

test('a customer-caused RTO requires verification, not mere recording', () => {
  /* Only `customer_refused` and `wrong_address` are verified by observation. A
   * merchant stock-out must never reach the customer's score. */
  const sql = stripComments(readMigration('084_'));
  assert.match(sql, /'unverified_unreachable',\s*0,/, 'the unreachable signal must carry weight 0');
  assert.match(
    sql,
    /elsif\s+new\.responsible_party\s*=\s*'unverified'\s+then\s+v_signal\s*:=\s*'unverified_unreachable'/i,
  );
  /*
   * The rule is enforced by an `else return new` that fires for every party which
   * is not the customer. Asserting the trailing comment was wrong — stripComments()
   * removes it, and a test that depends on prose about the rule is testing the prose.
   * The structural claim that *is* checkable statically: only two signals may be
   * written, and neither is reachable for merchant/rider/operational parties.
   */
  assert.match(
    sql,
    /if new\.counts_against_customer then\s+v_signal := 'customer_caused_rto';\s*elsif new\.responsible_party = 'unverified' then\s+v_signal := 'unverified_unreachable';\s*else\s+return new;/i,
    'merchant/rider/operational failures must fall through without a customer signal',
  );
});

test('no single signal can dominate the score', () => {
  /* Every signal has a max_count, so the engine cannot be driven to "critical" by
   * one repeatable event. Without the cap, 5 unreachable attempts at +15 would
   * exceed the whole scale. */
  const sql = stripComments(readMigration('084_'));
  assert.match(
    sql,
    /max_count\s+integer\s+not null\s+default\s+\d+\s+check\s*\(\s*max_count\s+between\s+1\s+and\s+50\s*\)/i,
  );
  assert.match(sql, /v_count := least\(v_count, v_w\.max_count\)/i);
  assert.match(sql, /v_score := greatest\(0, least\(100, v_score\)\)/i);
});

test('the COD cash ledger is append-only for app roles and admin-gated for writes', () => {
  const sql = stripComments(readMigration('083_'));
  /* Exactly one policy on the collections table, and it is SELECT. */
  const policies =
    sql.match(/create policy \w+ on public\.shield_cod_collections[\s\S]*?;/gi) ?? [];
  assert.equal(
    policies.length,
    1,
    `expected 1 policy on shield_cod_collections, got ${policies.length}`,
  );
  assert.match(policies[0], /for select/i);
  assert.match(sql, /revoke all on public\.shield_cod_collections from anon, authenticated/i);
});

test('the expected COD amount is read from the order, never from the caller', () => {
  /*
   * The whole point of the fix. If `expected_paise` ever comes from a parameter,
   * a rider can report "expected 100" and make a shortfall disappear.
   */
  const sql = stripComments(readMigration('083_'));
  assert.match(
    sql,
    /v_expected := v_order\.total_paise/i,
    'expected amount must be copied from the order',
  );
  assert.doesNotMatch(sql, /p_expected/i, 'there must be no caller-supplied expected amount');
});

test('a recorded COD collection cannot be silently raised on retry', () => {
  const sql = stripComments(readMigration('083_'));
  assert.match(
    sql,
    /if v_row\.collected_paise <> p_collected_paise then\s+raise exception/i,
    'a retry with a different amount must be refused, not merged',
  );
});

test('COD exposure limits are enforced independently of the risk score', () => {
  /*
   * Score is an opinion; the cap is an exposure limit. A Low-risk customer with
   * two live COD orders must still be refused a third. If the cap ever moves
   * inside the band case, that separation is lost.
   */
  const sql = stripComments(readMigration('084_'));
  assert.match(
    sql,
    /if c\.cod_enforcement and v_active_cod >= c\.cod_max_active_orders then\s+v_decision := 'restrict_cod'/i,
  );
  assert.match(
    sql,
    /if c\.cod_enforcement and v_recent_cod >= c\.cod_velocity_max \* 2 then\s+v_decision := 'restrict_cod'/i,
  );
});

test('every business threshold lives in shield_config, not in code', () => {
  const sql = stripComments(readMigration('082_'));
  for (const col of [
    'cod_max_active_orders',
    'cod_high_value_paise',
    'cod_velocity_max',
    'max_delivery_attempts',
    'otp_ttl_minutes',
    'otp_max_attempts',
    'restriction_days',
  ]) {
    assert.ok(sql.includes(col), `shield_config is missing ${col}`);
  }
});

test('the OTP verification path compares hashes, never plaintext', () => {
  const sql = stripComments(readMigration('085_'));
  assert.match(sql, /v_supplied := public\.shield_otp_hash/i, 'supplied OTP must be hashed');
  assert.match(
    sql,
    /v_stored := coalesce\(v_vault\.delivery_otp_hash/i,
    'stored hash must be preferred',
  );
  /* Direct string comparison against the plaintext column is the bug. */
  assert.doesNotMatch(
    sql,
    /p_otp\s*=\s*v_vault\.delivery_otp\b/i,
    'must never compare the caller OTP to the plaintext column',
  );
});

test('a verified OTP is consumed so it cannot be replayed', () => {
  /*
   * Both `get_my_delivery_otp` and `verify_delivery_otp` test `consumed_at`, so a
   * bare /if v_vault.consumed_at is not null then/ matches the disclosure function
   * even when the *verification* guard has been disabled — mutation testing caught
   * exactly that (the OTP-replay mutation passed). The assertion is now anchored to
   * the verification function AND to its refusal payload.
   */
  const sql = stripComments(readMigration('085_'));
  const fn = sql.match(/create or replace function public\.verify_delivery_otp[\s\S]*?\$\$;/i);
  assert.ok(fn, 'verify_delivery_otp not found');
  assert.match(
    fn![0],
    /if v_vault\.consumed_at is not null then\s*return jsonb_build_object\('ok',\s*false,\s*'code',\s*'OTP_CONSUMED'/i,
    'the verification function must refuse a consumed OTP and say why',
  );
  assert.match(
    fn![0],
    /set consumed_at = now\(\)/i,
    'successful verification must consume the OTP',
  );
});

test('OTP expiry and attempt limits are enforced server-side', () => {
  /* The Edge Function used to count attempts by hand; a stale client build could
   * otherwise keep guessing past the limit. */
  const sql = stripComments(readMigration('085_'));
  assert.match(
    sql,
    /generated_at < now\(\) - make_interval\(mins => coalesce\(c\.otp_ttl_minutes, ?45\)\)/i,
  );
  assert.match(sql, /v_locked := v_next >= coalesce\(c\.otp_max_attempts, ?5\)/i);
});

test('the customer OTP disclosure withholds consumed and expired codes', () => {
  const sql = stripComments(readMigration('085_'));
  const fn = sql.match(/create or replace function public\.get_my_delivery_otp[\s\S]*?\$\$;/i);
  assert.ok(fn, 'get_my_delivery_otp not found');
  assert.match(fn![0], /consumed_at is not null then\s+return null/i);
  assert.match(fn![0], /generated_at < now\(\)/i);
  assert.match(fn![0], /v_cust <> auth\.uid\(\)/i, 'ownership must be checked');
});

test('admin-only functions check is_admin() before doing anything', () => {
  const sql = stripComments(allSql());
  for (const fn of [
    'set_shield_config',
    'set_cod_restriction',
    'lift_cod_restriction',
    'resolve_cod_shortfall',
    'resolve_review',
  ]) {
    const body = sql.match(
      new RegExp(`create or replace function public\\.${fn}\\([\\s\\S]*?\\$\\$;`, 'i'),
    );
    assert.ok(body, `${fn} not found`);
    assert.match(body![0], /if not public\.is_admin\(\) then/i, `${fn} is missing its admin gate`);
  }
});

test('a customer cannot resolve their own appeal', () => {
  /* Covered by the is_admin gate above, restated because it is the one attack the
   * brief names twice ("appeals", "unauthorized admin operations"). */
  const sql = stripComments(readMigration('086_'));
  const body = sql.match(/create or replace function public\.resolve_review[\s\S]*?\$\$;/i);
  assert.ok(body);
  assert.match(
    body![0],
    /if not public\.is_admin\(\) then\s+raise exception 'Admin access required'/i,
  );
});

test('restrictions are time-bound and expire without a cron job', () => {
  const sql = stripComments(readMigration('084_'));
  assert.match(
    sql,
    /cod_restricted_until > now\(\)/i,
    'restriction expiry must be evaluated at read time',
  );
  assert.match(
    sql,
    /set_cod_restriction[\s\S]{0,3000}?make_interval\(days => v_days\)/i,
    'restrictions must be created with an explicit end date',
  );
});

test('the customer-facing COD explanation does not leak the score', () => {
  const sql = stripComments(readMigration('086_'));
  const fn = sql.match(/create or replace function public\.my_cod_status[\s\S]*?\$\$;/i);
  assert.ok(fn, 'my_cod_status not found');
  assert.doesNotMatch(fn![0], /'score',\s*v_prof\.score/i, 'must not return the raw score');
  assert.doesNotMatch(fn![0], /'components'/i, 'must not return signal components');
});

test('the order timeline is written by a trigger, not by application code', () => {
  /* A trigger means no code path — present or future — can change a status without
   * leaving a timeline entry. Application-level logging would have gaps. */
  const sql = stripComments(readMigration('082_'));
  assert.match(sql, /after insert or update of status on public\.orders/i);
});

test('the attack suite exists and can never commit', () => {
  const path = join(root, 'infrastructure/tests/shield_tamper.sql');
  assert.ok(existsSync(path), 'shield_tamper.sql is missing');
  const suite = readFileSync(path, 'utf8');
  assert.match(suite, /^\s*BEGIN;/m);
  assert.match(suite, /^\s*ROLLBACK;/m);
  assert.doesNotMatch(suite, /^\s*COMMIT;/m, 'the tamper suite must never commit');
  for (const id of ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10']) {
    assert.match(suite, new RegExp(`-- ${id} \u00b7`), `shield_tamper.sql is missing block ${id}`);
  }
});

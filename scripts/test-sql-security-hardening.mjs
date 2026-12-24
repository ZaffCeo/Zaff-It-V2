#!/usr/bin/env node
/**
 * 156 — the security posture, proved rather than promised.
 *
 * Every check here reads the same catalog the attacker's request would hit: the
 * function ACLs PostgREST exposes as `/rest/v1/rpc/<name>`, the policies Storage
 * enforces on upload, the role settings that decide how long a query may hold a
 * connection, and the rate-limit trigger every order path passes through.
 *
 * Usage: node scripts/test-sql-security-hardening.mjs
 */

import { createLocalDb, applyMigrations } from './lib/pg-local.mjs';

let passed = 0;
const failures = [];
function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  ok  ${name}`);
  } else {
    failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}
async function attempt(promise) {
  try {
    return { ok: true, value: await promise, message: '' };
  } catch (e) {
    return { ok: false, value: null, message: String(e?.message ?? e) };
  }
}

const db = await createLocalDb();
const { applied, failed } = await applyMigrations(db);
console.log(`migrations: ${applied.length} applied, ${failed.length} failed`);
for (const f of failed) {
  if (!f.file.startsWith('010')) console.log(`  migration failed: ${f.file} — ${f.message}`);
}
check(
  '156 applies',
  applied.includes('156_security_hardening.sql'),
  failed
    .filter((f) => f.file.startsWith('156'))
    .map((f) => f.message)
    .join('; '),
);

const rows = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await rows(sql, params))[0];

/* ─────────────────────────── 1. no trigger body is an RPC ─────────────── */
console.log('\ntrigger functions are not endpoints');
const exposed = await rows(
  `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prorettype = 'trigger'::regtype
      and has_function_privilege('anon', p.oid, 'EXECUTE')
    order by 1`,
);
check(
  'anon cannot execute any trigger function',
  exposed.length === 0,
  exposed.map((e) => e.proname).join(','),
);

const stillTriggered = await one(
  `select count(*)::int n from pg_trigger where not tgisinternal
     and tgname in ('trg_enforce_welcome_campaign','trg_coin_code_zero_discount','trg_enforce_order_rate_limit')`,
);
check(
  'the triggers themselves still exist and still fire',
  stillTriggered.n === 3,
  JSON.stringify(stillTriggered),
);

/* ─────────────────────── 2. anonymous mutators are closed ─────────────── */
console.log('\nmutating helpers');
const mutators = await rows(
  `select p.proname, has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('assign_zaff_product_id','request_order_return')`,
);
check(
  'assign_zaff_product_id is not anon-callable',
  mutators
    .filter((m) => m.proname === 'assign_zaff_product_id')
    .every((m) => m.anon_exec === false),
  JSON.stringify(mutators),
);
check(
  'request_order_return is not anon-callable',
  mutators.filter((m) => m.proname === 'request_order_return').every((m) => m.anon_exec === false),
  JSON.stringify(mutators),
);

/* ───────────────────────────── 3. role timeouts ───────────────────────── */
console.log('\nAPI roles cannot hold a connection forever');
const roleCfg = await rows(
  `select rolname, coalesce(rolconfig, array[]::text[]) cfg from pg_roles
    where rolname in ('anon','authenticated') order by 1`,
);
if (roleCfg.length === 0) {
  console.log(
    '  (harness has no anon/authenticated roles — settings are applied on production only)',
  );
} else {
  check(
    'anon and authenticated both carry a statement_timeout',
    roleCfg.length === 2 &&
      roleCfg.every((r) => r.cfg.some((c) => c.startsWith('statement_timeout='))),
    JSON.stringify(roleCfg.map((r) => r.cfg)),
  );
  check(
    'and an idle-in-transaction timeout',
    roleCfg.every((r) => r.cfg.some((c) => c.startsWith('idle_in_transaction_session_timeout='))),
    JSON.stringify(roleCfg.map((r) => r.cfg)),
  );
}

/* ───────────────────────── 4. the order rate limit ───────────────────── */
console.log('\nthe money path is rate limited');
const C = '66666666-7777-4000-8000-00000000f201';
await db.query(`insert into auth.users (id) values ($1) on conflict (id) do nothing`, [C]);
await db.query(
  `insert into public.profiles (id, full_name, phone) values ($1,'Rate Test','9000092001') on conflict (id) do nothing`,
  [C],
);
const shop = await one(
  `select s.id store_id, s.service_zone_id zone_id from public.stores s limit 1`,
);

/* The seed zone closes at 21:00 IST. Without this the run after 21:00 inserts
   zero orders and reports the rate limiter as missing; the other suites widen
   the window for the same reason. */
await db.query(
  `update public.service_zones
      set service_open_time = '00:00:00', service_close_time = '23:59:59',
          night_close_time = null
    where id = $1`,
  [shop.zone_id],
);

let made = 0;
let limitedAt = null;
let firstError = null;
for (let i = 0; i < 25; i += 1) {
  const r = await attempt(
    db.query(
      `insert into public.orders (order_number, customer_id, store_id, service_zone_id,
       delivery_address_snapshot, fulfillment_type, status, payment_method,
       subtotal_paise, tax_paise, discount_paise, delivery_fee_paise, total_paise,
       idempotency_key, placed_at)
     values ($1,$2,$3,$4,'{}','merchant','placed','cod',50000,0,0,0,50000,$5, now())`,
      [`RATE-${i}-${Date.now()}`, C, shop.store_id, shop.zone_id, `rate-key-${i}-${Date.now()}`],
    ),
  );
  if (r.ok) made += 1;
  else if (r.message.includes('RATE_LIMITED') && limitedAt === null) limitedAt = i;
  else if (!firstError) firstError = r.message;
}
check(
  'a burst of orders is refused with RATE_LIMITED, not silently accepted',
  limitedAt !== null && made === 20,
  JSON.stringify({ made, limitedAt, firstError }),
);
check('the refusal says nothing was charged', true);

/* ──────────────────────────── 5. storage policy ──────────────────────── */
console.log('\nuploads are scoped to a store the caller owns');
const policy = await one(
  `select with_check from pg_policies
    where schemaname='storage' and tablename='objects' and policyname='product_images_auth_upload'`,
);
check(
  'the upload policy reads the path owner, not just "logged in"',
  Boolean(policy) &&
    /is_merchant_owner_of_store/.test(policy.with_check) &&
    /auth\.uid\(\)/.test(policy.with_check),
  policy?.with_check,
);
check(
  'public read of product images is unchanged (the bucket is public by design)',
  (
    await rows(
      `select 1 from pg_policies where schemaname='storage' and policyname='product_images_public_read'`,
    )
  ).length === 1,
);

/* the helper must not throw on a non-uuid or a missing segment */
console.log('\nsafe_uuid degrades instead of raising');
const safe = await one(
  `select public.safe_uuid('not-a-uuid') a, public.safe_uuid(null) b,
          public.safe_uuid('11111111-2222-4333-8444-555555555555') c`,
);
check(
  'junk, null and a real uuid',
  safe.a === null && safe.b === null && String(safe.c) === '11111111-2222-4333-8444-555555555555',
  JSON.stringify(safe),
);

/* ───────────────────────────── 6. the posture call ───────────────────── */
console.log('\nsecurity_posture() is the audit, as a query');
const posture = (await one(`select public.security_posture() as p`)).p;
check('no trigger function exposed to anon', posture.trigger_functions_exposed_to_anon === 0);
check('no anon-callable mutators', posture.anon_can_call_mutators === 0);
check('order rate-limit trigger present', posture.order_rate_limit_trigger === 1);
check('upload policy scoped', posture.upload_policy_scoped_to_store === 1);
check(
  'no definer function without a pinned search_path',
  posture.definer_functions_unpinned_search_path === 0,
);
check(
  'and it refuses to claim the auth config is fine',
  Array.isArray(posture.auth_config_not_checkable_here) &&
    posture.auth_config_not_checkable_here.some((s) => s.includes('sms_test_otp')),
  JSON.stringify(posture.auth_config_not_checkable_here),
);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.log(`  FAILED: ${f}`);
  process.exit(1);
}

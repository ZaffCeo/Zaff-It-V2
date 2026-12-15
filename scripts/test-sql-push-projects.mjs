#!/usr/bin/env node
/**
 * 160 — a token remembers which Expo project it belongs to.
 *
 * The customer app and the rider app are two separate EAS projects, and Expo
 * rejects a push batch that mixes them — so the sweep has to know, per token,
 * which project to send to. What can go wrong is quietly: a token that forgets
 * its project falls back to the default and the rider's phone goes silent, or a
 * second `register_device_token` overload stays callable and the routing depends
 * on which one PostgREST picks.
 *
 * Checks:
 *   - 160 applies
 *   - exactly one `register_device_token` exists, and it takes a project id
 *   - `anon` cannot execute it; `authenticated` can
 *   - registering stores the project
 *   - a later registration that does not send a project keeps the known one
 *   - a later registration with a different project replaces it
 *   - a malformed project id is refused, not stored
 *   - `select_sweep_candidates` hands the project back with the token
 *
 * Usage: node scripts/test-sql-push-projects.mjs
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

async function attempt(fn) {
  try {
    return { ok: true, value: await fn(), message: '' };
  } catch (error) {
    return { ok: false, value: null, message: String(error?.message ?? error) };
  }
}

const db = await createLocalDb();
const { applied, failed } = await applyMigrations(db);
console.log(`migrations: ${applied.length} applied, ${failed.length} failed`);
for (const f of failed) {
  if (!f.file.startsWith('010')) console.log(`  migration failed: ${f.file} — ${f.message}`);
}
const applies = applied.includes('160_push_project_routing.sql');
check(
  '160 applies',
  applies,
  failed
    .filter((f) => f.file.startsWith('160'))
    .map((f) => f.message)
    .join('; '),
);
if (!applies) process.exit(1);

const q = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];

/* ── 1. one registration door, with the project argument ─────────────────── */

const signatures = await q(
  `select pg_get_function_identity_arguments(p.oid) as args,
          has_function_privilege('anon', p.oid, 'execute') as anon_can,
          has_function_privilege('authenticated', p.oid, 'execute') as auth_can
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'register_device_token'`,
);
check(
  'exactly one register_device_token exists',
  signatures.length === 1,
  signatures.map((s) => s.args).join(' | '),
);
check(
  'it takes the Expo project id',
  (signatures[0]?.args ?? '').includes('p_expo_project_id'),
  signatures[0]?.args,
);
check('anon cannot register a token', signatures[0]?.anon_can === false);
check('an authenticated user can register a token', signatures[0]?.auth_can === true);

/* ── fixture: one customer ───────────────────────────────────────────────── */

const USER = '11111111-2222-4333-8444-555555555555';
const CUSTOMER_PROJECT = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
const RIDER_PROJECT = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb';
const TOKEN = 'ExponentPushToken[project-routing-test]';

await q(`insert into auth.users (id) select unnest($1::uuid[]) on conflict (id) do nothing`, [
  [USER],
]);
await q(
  `insert into public.profiles (id, full_name, phone)
   values ($1, 'Push Routing', '9000000160') on conflict (id) do nothing`,
  [USER],
);
await q(`insert into auth.sessions (user_id) values ($1)`, [USER]);

const asUser = async (uid) => {
  await db.exec('set role authenticated');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  await db.query(`select set_config('request.jwt.claim.role', $1, false)`, ['authenticated']);
};

const register = (project) =>
  one(`select public.register_device_token($1, 'android', '1.0.0', $2) as r`, [TOKEN, project]);

const storedProject = async () =>
  (
    await one(`select expo_project_id from public.device_tokens where expo_push_token = $1`, [
      TOKEN,
    ])
  )?.expo_project_id ?? null;

await asUser(USER);

const first = await attempt(() => register(CUSTOMER_PROJECT));
check('registering with a project succeeds', first.ok, first.message);
check(
  'the project is stored with the token',
  (await storedProject()) === CUSTOMER_PROJECT,
  String(await storedProject()),
);

/* a client that predates 160 sends no project — it must not blank the column */
const second = await attempt(() => register(null));
check('a client without a project id still registers', second.ok, second.message);
check(
  'a known project survives a registration that omits it',
  (await storedProject()) === CUSTOMER_PROJECT,
  String(await storedProject()),
);

const third = await attempt(() => register(RIDER_PROJECT));
check('a second app re-registering moves the token', third.ok, third.message);
check(
  'the newer project replaced the older one',
  (await storedProject()) === RIDER_PROJECT,
  String(await storedProject()),
);

const junk = await attempt(() => register('not a project id'));
check(
  'a malformed project id is refused',
  !junk.ok && /Invalid Expo project id/.test(junk.message),
  junk.ok ? 'accepted' : junk.message,
);
check(
  'the refused registration left the stored project alone',
  (await storedProject()) === RIDER_PROJECT,
  String(await storedProject()),
);

/* ── 2. the sweep is told which project each token belongs to ────────────── */

await db.exec('reset role');
const NOTIFICATION = '99999999-8888-4777-8666-555555555555';
await q(
  `insert into public.notifications (id, user_id, kind, title, body, data, created_at)
   values ($1, $2, 'order', 'Order packed', 'Your order is packed',
           '{"order_id": "x"}'::jsonb, now())
   on conflict (id) do nothing`,
  [NOTIFICATION, USER],
);

await db.exec('set role service_role');
const candidates = await one(`select public.select_sweep_candidates(20) as r`);
await db.exec('reset role');

const deliverable = candidates?.r?.deliverable ?? [];
const row = deliverable.find((d) => d.id === NOTIFICATION);
check('the notification is a sweep candidate', Boolean(row), `got ${deliverable.length} rows`);

const tokens = row?.tokens ?? [];
const token = tokens.find((t) => t.token === TOKEN);
check('the token is offered to the sweep', Boolean(token), JSON.stringify(tokens));
check(
  'the token carries its project id',
  token?.project_id === RIDER_PROJECT,
  JSON.stringify(token),
);
check(
  'every token object has the key, even when the project is unknown',
  tokens.every((t) => Object.prototype.hasOwnProperty.call(t, 'project_id')),
  JSON.stringify(tokens),
);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);

#!/usr/bin/env node
/**
 * Static guard over infrastructure/database/*.sql.
 *
 * Migrations are hand-ordered and reviewed by eye, which is how a table ships
 * without RLS. This asserts the invariants that must never regress:
 *
 *   1. every table exposed by PostgREST (schema `public`) has RLS enabled
 *   2. every table with NO policy is on INTERNAL_ONLY below — deny-all is the
 *      safe default for service-role/RPC-only tables, but it must be deliberate
 *   3. every SECURITY DEFINER function pins search_path (no hijack surface)
 *
 * Static analysis only (no DB connection), so it runs on every PR.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'infrastructure/database';

/**
 * Public tables intentionally readable only through SECURITY DEFINER RPCs or
 * the service role. RLS on + zero policies = deny-all, which is correct here.
 * Adding a new zero-policy table requires adding it below on purpose.
 */
const INTERNAL_ONLY = new Set([
  'catalog_ingest_queue',
  'delivery_handover_otps',
  'notification_dispatches',
  'notify_sweep_state',
  'ops_catalog_ingest_token',
  'product_provenance',
  'rate_limit_events',
  'referral_tier_grants',
  'wallet_first500_grants',
]);

const files = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();
const tables = new Map();
const problems = [];
const notes = [];
let functionCount = 0;
let definerCount = 0;

const strip = (sql) => sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');

for (const file of files) {
  let sql;
  try {
    sql = strip(readFileSync(join(DIR, file), 'utf8'));
  } catch (err) {
    problems.push(`${file}: unreadable (${err.message})`);
    continue;
  }

  const touch = (schema, name) => {
    const key = `${schema}.${name}`.toLowerCase();
    if (!tables.has(key)) tables.set(key, { schema, name, rls: false, policies: 0 });
    return tables.get(key);
  };

  // An optional `schema.` prefix is captured separately so `private.foo` is not
  // mistaken for a table called `private`.
  for (const m of sql.matchAll(
    /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:"?([a-zA-Z0-9_]+)"?\s*\.\s*)?"?([a-zA-Z0-9_]+)"?/gi,
  )) {
    touch(m[1] ?? 'public', m[2]);
  }

  for (const m of sql.matchAll(
    /alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:"?([a-zA-Z0-9_]+)"?\s*\.\s*)?"?([a-zA-Z0-9_]+)"?[^;]*?enable\s+row\s+level\s+security/gi,
  )) {
    touch(m[1] ?? 'public', m[2]).rls = true;
  }

  for (const m of sql.matchAll(
    /create\s+policy\s+\S+\s+on\s+(?:"?([a-zA-Z0-9_]+)"?\s*\.\s*)?"?([a-zA-Z0-9_]+)"?/gi,
  )) {
    touch(m[1] ?? 'public', m[2]).policies += 1;
  }

  for (const m of sql.matchAll(/create\s+(?:or\s+replace\s+)?function[\s\S]*?\$\$;/gi)) {
    const body = m[0];
    functionCount += 1;
    if (!/security\s+definer/i.test(body)) continue;
    definerCount += 1;
    if (!/set\s+search_path/i.test(body)) {
      const name = (body.match(/function\s+(?:[a-zA-Z0-9_]+\.)?"?([a-zA-Z0-9_]+)"?/i) ?? [])[1] ?? '<unnamed>';
      problems.push(`${file}: SECURITY DEFINER function "${name}" does not pin search_path`);
    }
  }
}

for (const t of [...tables.values()].sort((a, b) => a.name.localeCompare(b.name))) {
  if (!t.rls) {
    // Only `public` is reachable through PostgREST with the anon/authenticated role.
    if (t.schema === 'public') problems.push(`public.${t.name}: RLS is never enabled`);
    else notes.push(`${t.schema}.${t.name}: not exposed via the API, RLS not required`);
    continue;
  }
  if (t.policies === 0) {
    if (INTERNAL_ONLY.has(t.name)) {
      notes.push(`public.${t.name}: deny-all by design (RPC/service-role only)`);
    } else {
      problems.push(
        `public.${t.name}: RLS enabled but no policy — add a policy, or add it to INTERNAL_ONLY if it is service-role/RPC only`,
      );
    }
  }
}

const summary =
  `${files.length} migrations · ${tables.size} tables · ` +
  `${functionCount} functions (${definerCount} SECURITY DEFINER)`;

if (problems.length) {
  console.error(`DB invariants FAILED — ${problems.length} problem(s)`);
  for (const p of problems) console.error(`  x ${p}`);
  console.error(`\n${summary}`);
  process.exit(1);
}

console.log(`DB invariants OK — ${summary}`);
for (const n of notes) console.log(`  - ${n}`);

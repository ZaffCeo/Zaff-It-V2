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
 *   4. no two migrations share a number (they apply in filename order, so a
 *      collision is an ordering nobody chose)
 *
 * Static analysis only (no DB connection), so it runs on every PR.
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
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
  // A5 (089): the per-(task, rider) refusal ledger. Written only by
  // respond_to_delivery_offer, read only by auto_assign_delivery_task — both
  // definer functions. A rider learns their decline worked from the offer
  // vanishing, not from reading this.
  'delivery_offer_declines',
  'notification_dispatches',
  'notify_sweep_state',
  'ops_catalog_ingest_token',
  // 143: the payment-reconciliation shared secret. Read by the cron job and
  // compared by razorpay-reconcile; service_role only, never the app.
  'ops_payment_reconcile_token',
  // Zaffy answers: readable only through zaffy_cache_lookup(), which the edge
  // function calls with the service role. A cached answer must never be exposed
  // without the role check that produced it (070_zaffy_answer_cache.sql).
  'zaffy_answer_cache',
  // 254: ReUse certification — inspectors, certificates and the revenue
  // ledger are written/read only by definer RPCs (issue/request/revoke).
  'reuse_inspectors',
  'reuse_certificates',
  'reuse_revenue_ledger',
  'product_provenance',
  'rate_limit_events',
  // Send SMS hook attempt ledger: written and read only by the edge function
  // with the service role (072_sms_hook_attempts.sql). It records delivery
  // failures keyed by a masked phone number — useful to the founder, worthless
  // to an attacker, and never legitimately reachable from the app.
  'sms_hook_attempts',
  // 174: the Open Food Facts staging tables. Written by pg_net and the ingest
  // function, read only by `_off_candidates()` and the ingest itself. Nothing a
  // customer client can look at or write, so deny-all is the correct lock.
  '_off_req',
  '_off_stage',
  // 165: mapped external-search results, per normalised phrase. Read and written
  // only by the catalog-lookup function with the service role; exposing the table
  // would let anyone enumerate every phrase the app has ever been asked.
  'external_lookup_cache',
  // Feature switches read only through is_feature_enabled()/zone_feature_flags_for()
  // and written only by the admin console over the service role (125).
  'zone_feature_flags',
  'referral_tier_grants',
  'wallet_first500_grants',
  // 144: the tax configuration row (inclusive/exclusive, approved slabs,
  // invoice series, platform GSTIN). Read through tax_config_readiness() and the
  // invoice/credit-note functions; writable only by an admin over the service
  // role, because changing it re-prices the catalogue.
  'ops_tax_config',
  'finance_document_counters',
  // 146: the contractual gateway rate. Read through payment_fee_paise() and
  // admin_money_report(); a client that could read or write it could change
  // what "net revenue" means.
  'ops_payment_fee_config',
  // 201: the migration ledger. Written by the deploy job as the database owner,
  // read by nobody in the app — a table the API can write is a table that can be
  // made to lie about which migrations are live.
  'ops_applied_migrations',
  // 204: a leftover image-pipeline probe that no migration ever created. It lived
  // in production with RLS off and grants to `anon` and `authenticated` — a table
  // anybody with the public key could read and write. It is deny-all now, kept
  // rather than dropped (dropping is irreversible and closes nothing further).
  '_img_probe2',
  // 254/262: the ReUse certificate, inspector and revenue-ledger rows. Written
  // and read only through the SECURITY DEFINER reuse_* RPCs; 262 (and the revoke
  // lines now in 254) take the default client grants away, so deny-all is the
  // whole lock. A client query against any of them must stay impossible.
  'reuse_inspectors',
  'reuse_certificates',
  'reuse_revenue_ledger',
]);

const files = readdirSync(DIR)
  .filter((f) => f.endsWith('.sql'))
  .sort();
const tables = new Map();
const problems = [];
const notes = [];

/**
 * 4. One number per migration.
 *
 * Migrations apply in filename order, so a shared number is an ordering nobody
 * chose: `196_master_barcode_attach` runs before `196_reuse_deal_settled` only
 * because "m" sorts before "r". Two parallel workstreams each picked "the next
 * number" from their own base and five numbers on `main` are shared as a result.
 *
 * They are baselined rather than renamed. Those files are applied; renaming one
 * makes a live database see a file it has never run, and re-running DDL against
 * production is a deployment decision with a backup, not a tidy-up in a check.
 * The baseline only shrinks: fixing a collision means editing the JSON by hand.
 *
 * A letter suffix is not a collision — `063b_` … `063j_` are deliberate follow-ups
 * to `063`, applied in order, and the sweep's history depends on that order.
 */
const NUMBER_BASELINE = 'scripts/db-migration-numbers-baseline.json';
const baselineNumbers = new Set(
  existsSync(NUMBER_BASELINE)
    ? (JSON.parse(readFileSync(NUMBER_BASELINE, 'utf8')).known ?? [])
    : [],
);

const unsuffixedByNumber = new Map();
for (const file of files) {
  const match = /^(\d{3})([a-z]?)_/.exec(file);
  if (!match || (match[2] === '' && !/^\d{3}_/.test(file))) {
    problems.push(`${file}: name must be NNN_name.sql or NNN<letter>_name.sql`);
    continue;
  }
  if (match[2] !== '') continue;
  const bucket = unsuffixedByNumber.get(match[1]) ?? [];
  bucket.push(file);
  unsuffixedByNumber.set(match[1], bucket);
}
for (const [number, bucket] of [...unsuffixedByNumber].sort()) {
  if (bucket.length < 2) continue;
  const detail = `${number}: ${bucket.join(' + ')}`;
  if (baselineNumbers.has(number)) {
    notes.push(`migration number ${number} is shared (baselined) — ${bucket.join(' + ')}`);
  } else {
    problems.push(
      `migration number ${number} is used twice (${bucket.join(' + ')}) — take the next free number, ` +
        `or add ${number} to ${NUMBER_BASELINE} only if both files are already applied`,
    );
  }
}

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

  // The trailing lookahead matters. A migration that builds policy DDL inside a
  // `format('create policy %I on public.%I …')` string (159 does) would otherwise
  // be read as a policy on a table called `public` in schema `public`, because
  // the optional schema group backtracks and `public` matches as the table name.
  // `%` and `.` can never follow a real table name here, so rejecting both keeps
  // the template out without loosening the rule.
  for (const m of sql.matchAll(
    /create\s+policy\s+\S+\s+on\s+(?:"?([a-zA-Z0-9_]+)"?\s*\.\s*)?"?([a-zA-Z0-9_]+)"?(?![a-zA-Z0-9_%.])/gi,
  )) {
    touch(m[1] ?? 'public', m[2]).policies += 1;
  }

  for (const m of sql.matchAll(/create\s+(?:or\s+replace\s+)?function[\s\S]*?\$\$;/gi)) {
    const body = m[0];
    functionCount += 1;
    if (!/security\s+definer/i.test(body)) continue;
    definerCount += 1;
    if (!/set\s+search_path/i.test(body)) {
      const name =
        (body.match(/function\s+(?:[a-zA-Z0-9_]+\.)?"?([a-zA-Z0-9_]+)"?/i) ?? [])[1] ?? '<unnamed>';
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

// ── Grant hygiene ──────────────────────────────────────────────────────────
// Two traps that silently produce a no-op migration:
//  1. REVOKE … FROM anon without PUBLIC — the default `{=X/postgres,…}` PUBLIC
//     grant means anon keeps EXECUTE anyway.
//  2. A signature containing parameter NAMES (p_cart_id uuid, …) can never
//     match at grant time. Type-only, or oidvectortypes(), is required.
for (const f of files) {
  const sql = strip(readFileSync(join(DIR, f), 'utf8'));
  const revokes = sql.match(/REVOKE\s+EXECUTE\s+ON\s+FUNCTION[^;]*;/gi) ?? [];
  for (const r of revokes) {
    const m = /ON\s+FUNCTION\s+([^\s;]+)\s*\(([^)]*)\)/i.exec(r);
    if (!m) continue;
    const [, name, args] = m;
    if (/\bFROM\b[^;]*\banon\b/i.test(r) && !/\bPUBLIC\b/i.test(r)) {
      problems.push(
        `${f}: REVOKE on ${name} targets anon without PUBLIC — anon inherits the ` +
          'default PUBLIC grant, so this revoke is a no-op',
      );
    }
    if (m && /(^|,)\s*p_\w+\s+\w/.test(args)) {
      problems.push(
        `${f}: REVOKE on ${name}() uses parameter NAMES in the signature — it will ` +
          'never match. Use types only (uuid, text, …) or oidvectortypes()',
      );
    }
  }
}

// ── RLS test files must stay transaction-wrapped and self-verifying ────────
// A test that seeds data without a ROLLBACK, or that never asserts, is worse
// than no test: it looks like coverage and leaves rows behind.
const TESTS = 'infrastructure/tests';
if (existsSync(TESTS)) {
  for (const f of readdirSync(TESTS).filter((x) => x.endsWith('.sql'))) {
    const sql = readFileSync(join(TESTS, f), 'utf8');
    const body = strip(sql);
    if (!/\bROLLBACK\b/i.test(body)) {
      problems.push(`${TESTS}/${f}: seeds rows but has no ROLLBACK — not safe against prod`);
    }
    if (!/RAISE\s+EXCEPTION/i.test(body)) {
      problems.push(`${TESTS}/${f}: contains no assertion (RAISE EXCEPTION) — asserts nothing`);
    }
    /* The disposable runner treats a suite as passed only when its output carries
     * one of its end markers. A file that exits 0 without one fails in CI with an
     * empty error line — true, and useless to read. Catch it here instead. */
    if (!/ALL CHECKS PASSED|: completed|: all checks completed/.test(body)) {
      problems.push(
        `${TESTS}/${f}: no end marker — the disposable runner needs one of ` +
          `"ALL CHECKS PASSED", ": completed", ": all checks completed" in the output`,
      );
    }
    // Any trigger disabled for the run must be re-enabled in the same file.
    const disabled = [...body.matchAll(/DISABLE\s+TRIGGER\s+(\w+)/gi)].map((m) => m[1]);
    for (const t of disabled) {
      if (!new RegExp(`ENABLE\\s+TRIGGER\\s+${t}`, 'i').test(body)) {
        problems.push(`${TESTS}/${f}: disables trigger ${t} but never re-enables it`);
      }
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

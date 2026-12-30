/**
 * Grant hygiene over infrastructure/database/*.sql — the rules that would have
 * caught six production bugs found on 2026-12-06.
 *
 * Every rule below exists because the live database got it wrong and nothing
 * caught it. Each one is a static read of the migration text; the other half is
 * the verify query at the bottom of 073/074/075, which reads the live catalog.
 *
 * Kept separate from check-db-invariants.mjs on purpose: that file answers
 * "is the schema shaped safely" (RLS, deny-all, search_path), this one answers
 * "can a role reach something it should not". Two questions, two files, and a
 * failure message that names which one failed.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Absolute, so checkGrants() resolves the same tree no matter which directory a
// caller (or a test) happens to run from. The first version used a relative path
// and worked only when cwd was the repo root.
const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT_DIR, 'infrastructure', 'database');

/**
 * Functions whose ONLY caller is the service role: edge functions using the
 * admin client, or pg_cron running as service_role. Locking these down to
 * service_role is correct, so the "revoke without re-grant" rule must not fire.
 *
 * Each entry needs its reason — an entry without one is how a real lockout gets
 * waved through.
 */
export const SERVICE_ROLE_ONLY = new Set([
  'zaffy_cache_lookup', // zaffy-ai-assistant, admin client
  'zaffy_cache_store', // zaffy-ai-assistant, admin client
  'zaffy_cache_invalidate_model', // ops only
  'check_rate_limit', // edge functions, service-key client
  'escalate_stale_delivery_tasks', // pg_cron as service_role
  'build_seller_settlements', // pg_cron as service_role
  'settle_delivered_order_inventory', // delivery trigger, runs as owner
]);

/**
 * Files that pre-date these rules, grandfathered by MIGRATION NUMBER.
 *
 * 070 is the first file written under the rule (and the one that broke it, which
 * is how the rule got written). Everything before it wrote `revoke … from anon`
 * and moved on. Back-filling ~90 historical files would be churn that changes nothing —
 * they are not re-run on production, and 073/074/075 revoked the live grants
 * every one of them left behind (verified against the catalog on 2026-12-06:
 * anon EXECUTE false on all of them).
 *
 * A cutoff, not a list, on purpose: a list invites "add the next file to make it
 * pass". A number states the rule — everything from 070 onward must comply — and a
 * new migration cannot be grandfathered without renaming it, which review sees.
 */
const RULES_START_AT = 70;

/** `070_zaffy_answer_cache.sql` -> 70. Non-numeric prefixes sort first. */
export function migrationNumber(file) {
  const m = /^(\d+)/.exec(file);
  return m ? Number(m[1]) : 0;
}

export const isGrandfathered = (file) => migrationNumber(file) < RULES_START_AT;

/**
 * Strip comments WITHOUT touching SQL inside a dollar-quoted body.
 *
 * The first version ran `--[^\n]*` over the whole file. Migration comments
 * frequently contain a semicolon ("… expect 0 rows; …"), so a `--` line that
 * starts inside a `$$ … $$` body swallowed the rest of a real statement, and on
 * 070/074 it ate the revoke the rule was looking for. That is how a checker
 * reports "all good" on the exact file it was written for.
 *
 * This walks the text, copies dollar-quoted bodies verbatim, and drops `--` and
 * `/* … *\/` comments only in the outer SQL.
 */
export function stripComments(sql) {
  let out = '';
  let i = 0;
  while (i < sql.length) {
    // dollar-quoted body: $$ … $$ or $tag$ … $tag$
    const tag = /^\$[A-Za-z0-9_]*\$/.exec(sql.slice(i));
    if (tag) {
      const marker = tag[0];
      const close = sql.indexOf(marker, i + marker.length);
      if (close === -1) {
        out += sql.slice(i);
        break;
      }
      out += sql.slice(i, close + marker.length);
      i = close + marker.length;
      continue;
    }
    if (sql.startsWith('--', i)) {
      const nl = sql.indexOf('\n', i);
      i = nl === -1 ? sql.length : nl;
      continue;
    }
    if (sql.startsWith('/*', i)) {
      const endC = sql.indexOf('*/', i + 2);
      i = endC === -1 ? sql.length : endC + 2;
      continue;
    }
    out += sql[i];
    i += 1;
  }
  return out;
}

const strip = stripComments;

/**
 * Does this REVOKE grant-list name PUBLIC as a ROLE?
 *
 * `\bPUBLIC\b` over the whole statement is wrong: every one of these statements
 * contains `public.probe_fn`, and with the `i` flag that schema qualifier matches
 * as the PUBLIC role keyword. The check therefore saw "PUBLIC present" for a
 * revoke that never mentioned it — a silent no-op detector that reported no
 * problems on the exact bug it was written for. Match only the FROM list.
 */
const revokesFromPublic = (stmt) => {
  /**
   * Only the FROM list answers "is PUBLIC a role here?". SQL keywords are
   * case-insensitive, so `from public, anon` is the same grant-set as
   * `FROM PUBLIC, anon` — matching case-sensitively would fail a correct file.
   *
   * The reason the whole-statement check was wrong is different: every one of
   * these statements contains `public.probe_fn`, and with the `i` flag that
   * schema qualifier matched PUBLIC, so a revoke that never mentioned the role
   * looked like it did. Splitting the FROM list is what separates them.
   */
  const from = stmt
    .split(/\bFROM\b/i)
    .slice(1)
    .join(' FROM ');
  return /\bPUBLIC\b/i.test(from);
};

const fnName = (stmt) =>
  ((stmt.match(/FUNCTION\s+(?:public\.)?("?[a-z0-9_]+"?)/i) ?? [])[1] ?? '')
    .replace(/"/g, '')
    .toLowerCase();

/**
 * Collect `.rpc('name')` call sites from shipped clients.
 *
 * WHO calls it decides whether a revoke is safe. A `.rpc()` inside
 * supabase/functions is normally `service_role` (edge functions use the service
 * key), so revoking `authenticated` does not break it. A `.rpc()` under apps/ is
 * a real user client — revoking `authenticated` breaks that screen. Recording
 * the path without this distinction produced ten false alarms on notify-sweep.
 */
export function collectClientCalls(
  roots = ['apps/mobile/src', 'apps/web/src', 'supabase/functions'].map((r) => join(ROOT_DIR, r)),
) {
  const calls = new Map(); // fn -> [file paths of USER clients only]
  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === 'dist') continue;
        walk(full);
      } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
        const src = readFileSync(full, 'utf8');
        for (const m of src.matchAll(/\.rpc\(\s*['"`]([a-z0-9_]+)['"`]/gi)) {
          const fn = m[1].toLowerCase();
          if (!calls.has(fn)) calls.set(fn, []);
          // Paths are absolute now; compare on the repo-relative part.
          if (!full.includes(`${'supabase'}/functions`)) calls.get(fn).push(full);
        }
      }
    }
  };
  for (const root of roots) walk(root);
  return calls;
}

export function checkGrants() {
  const files = readdirSync(DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const problems = [];
  const clientCalls = collectClientCalls();

  for (const f of files) {
    const raw = readFileSync(join(DIR, f), 'utf8');
    const sql = strip(raw);
    const grandfathered = isGrandfathered(f);

    // ── 1. REVOKE … FROM anon without PUBLIC ────────────────────────────────
    // `{=X/postgres,…}` is a grant to PUBLIC and anon inherits it, so
    // `revoke … from anon` alone is a no-op. 070 shipped exactly this and left
    // the SECURITY DEFINER cache writer callable by any unauthenticated client.
    for (const r of sql.match(/REVOKE\s+(?:ALL|EXECUTE)\s+ON\s+FUNCTION[^;]*;/gi) ?? []) {
      if (grandfathered) continue;
      const name = fnName(r);
      if (SERVICE_ROLE_ONLY.has(name)) continue;
      if (/\b(?:anon|authenticated)\b/i.test(r) && !revokesFromPublic(r)) {
        problems.push(
          `${f}: REVOKE on ${name}() targets a role without PUBLIC — anon inherits ` +
            'the default PUBLIC grant, so this revoke is a no-op. Add `public,` to the FROM list.',
        );
      }
    }

    // ── 2. CREATE OR REPLACE after a REVOKE ─────────────────────────────────
    // A replace resets the ACL to the DEFAULT privileges. 021 revoked
    // settle_delivered_order_inventory at line 25, re-created it at line 29, and
    // any signed-in user could call it live. Revoke AFTER the last replace.
    if (!grandfathered) {
      const revokedAt = [
        ...sql.matchAll(
          /REVOKE\s+(?:ALL|EXECUTE)[^;]*?ON\s+FUNCTION\s+(?:public\.)?([a-z0-9_]+)/gi,
        ),
      ].map((m) => ({ name: m[1].toLowerCase(), index: m.index }));
      for (const m of sql.matchAll(
        /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?([a-z0-9_]+)/gi,
      )) {
        const name = m[1].toLowerCase();
        const before = revokedAt.filter((r) => r.name === name && r.index < m.index);
        if (before.length === 0) continue;
        const reRevoked = revokedAt.some((r) => r.name === name && r.index > m.index);
        if (reRevoked) continue;
        problems.push(
          `${f}: CREATE OR REPLACE FUNCTION ${name}() runs AFTER its REVOKE — the ` +
            'replace resets the ACL to the default grants. Re-apply the revoke after it.',
        );
      }
    }

    // ── 3. TRUNCATE granted to anon ─────────────────────────────────────────
    // RLS does not filter TRUNCATE. Measured live 2026-12-06: anon could empty
    // 72 of 105 public tables, including orders, payments and wallet_ledger.
    // Unreachable over PostgREST today (anon cannot log in, PostgREST never
    // emits TRUNCATE) — one SQL-side mistake away, which is why 074 removed it.
    for (const g of sql.match(/GRANT\s+[^;]*\bTRUNCATE\b[^;]*\bTO\s+[^;]*\banon\b[^;]*;/gi) ?? []) {
      problems.push(`${f}: grants TRUNCATE to anon — RLS does not apply to TRUNCATE (${g.trim()})`);
    }

    // ── 4. A new table without its own revoke ───────────────────────────────
    // Supabase's DEFAULT PRIVILEGES hand anon ALL on every new public table.
    // `_security_audit_applied` exists in production with no migration at all —
    // that is the proof. A revoke only counts if it names a TABLE.
    if (
      !grandfathered &&
      /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?public\.[a-z0-9_]+/i.test(sql)
    ) {
      const revokesTables =
        /REVOKE\s+(?:ALL|INSERT|UPDATE|DELETE)[^;]*\sON\s+(?:ALL\s+TABLES\s+IN\s+SCHEMA\s+public|(?:TABLE\s+)?public\.[a-z0-9_]+)[^;]*FROM\s+[^;]*\b(?:PUBLIC|anon)\b/i.test(
          sql,
        );
      if (!revokesTables) {
        problems.push(
          `${f}: creates a public table but never revokes anon/PUBLIC write grants — ` +
            "Supabase's DEFAULT PRIVILEGES give anon ALL on every new table. Add " +
            '`revoke all on <table> from public, anon, authenticated;`.',
        );
      }
    }

    // ── 5. A revoke that locks out a function the app calls ─────────────────
    // 075 revoked get_ad_pricing() as "internal, no guard" and broke the
    // merchant ads screen, which calls it from a Promise.all for today's rates.
    // The function was never internal. This rule asks the only question that
    // matters: does a shipped USER client call it, and was it granted back?
    for (const r of sql.match(/REVOKE\s+(?:ALL|EXECUTE)\s+ON\s+FUNCTION[^;]*;/gi) ?? []) {
      const name = fnName(r);
      if (!name || SERVICE_ROLE_ONLY.has(name)) continue;
      const sites = clientCalls.get(name);
      if (!sites || sites.length === 0) continue;
      // A revoke followed by a re-grant (in the same file, e.g. 069, or a later
      // migration like 030 re-granting 028's review_ad_booking with an internal
      // admin check) keeps the shipped client working cleanly.
      const grantRe = new RegExp(
        `^GRANT\\s+EXECUTE\\s+ON\\s+FUNCTION\\s+(?:public\\.)?${name}\\b[^;]*\\bTO\\b[^;]*\\b(?:authenticated|public)\\b`,
        'i',
      );
      const revokeRe = new RegExp(
        `^REVOKE\\s+(?:ALL|EXECUTE)\\s+ON\\s+FUNCTION\\s+(?:public\\.)?${name}\\b[^;]*\\bFROM\\b[^;]*\\b(?:authenticated|public)\\b`,
        'i',
      );
      const stmtRe = /(?:GRANT|REVOKE)\s+(?:ALL|EXECUTE)\s+ON\s+FUNCTION[^;]*;/gi;
      const tailFiles = files.slice(files.indexOf(f));
      let effectiveGranted = false;
      for (const tf of tailFiles) {
        const tSql = tf === f ? sql : strip(readFileSync(join(DIR, tf), 'utf8'));
        for (const stmt of tSql.match(stmtRe) ?? []) {
          if (grantRe.test(stmt)) effectiveGranted = true;
          else if (revokeRe.test(stmt)) effectiveGranted = false;
        }
      }
      if (effectiveGranted) continue;
      problems.push(
        `${f}: revokes EXECUTE on ${name}() and never re-grants it, but a client ` +
          `calls it with .rpc() (${sites[0]}) — that screen gets "permission denied". ` +
          'Either grant it back to authenticated, or add it to SERVICE_ROLE_ONLY with a reason.',
      );
    }
  }

  return { files: files.length, problems };
}

// ── CLI ────────────────────────────────────────────────────────────────────
// `node scripts/check-grant-hygiene.mjs`. Importable too, so the test file can
// drive checkGrants() against a probe directory without spawning node.
if (process.argv[1] && process.argv[1].endsWith('check-grant-hygiene.mjs')) {
  const { files, problems } = checkGrants();
  if (problems.length) {
    console.error(`grant hygiene FAILED — ${problems.length} problem(s) over ${files} migrations`);
    for (const p of problems) console.error(`  x ${p}`);
    process.exit(1);
  }
  console.log(
    `grant hygiene OK — ${files} migrations, ${SERVICE_ROLE_ONLY.size} service-role-only exception(s)`,
  );
}

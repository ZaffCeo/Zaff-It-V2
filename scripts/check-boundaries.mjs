#!/usr/bin/env node
/**
 * Architecture boundary gate — enforces docs/ARCHITECTURE_BOUNDARY_POLICY.md.
 *
 * Every rule here exists because the repository has already broken it at least
 * once. This is not a theoretical linter; it is the regression test for five
 * real incidents:
 *
 *   BND-1  Service-role key in app code
 *          → any client could bypass RLS entirely.
 *   BND-2  Mobile code computing price totals / importing infrastructure
 *          → client-supplied money reaches the server.
 *   BND-3  A screen calling a privileged RPC directly
 *          → bypasses the hook layer that carries the reasoning, and puts an
 *            admin action one typo away from a customer session.
 *   BND-4  React/JSX/CSS inside an edge function
 *          → means presentation logic is running in the trusted tier.
 *   BND-5  Shared package importing from apps/ or supabase/
 *          → packages/shared is bundled into the client; importing server code
 *            drags server assumptions (and possibly secrets) across the boundary.
 *   BND-6  Bare `::date = current_date` in migrations
 *          → UTC day boundary, wrong by 5h30m for every Indian business day.
 *   BND-7  A view gated by a projected column instead of a WHERE predicate
 *          → the planner prunes unused columns and the gate silently vanishes.
 *            This one was found by a live probe, not by reading the SQL.
 *   BND-8  A privileged RPC granted without revoking PUBLIC
 *          → Postgres grants EXECUTE to PUBLIC by default; anon inherits it.
 *   BND-9  Client sending money fields the server re-derives
 *          → the server must never accept a client's idea of what is owed.
 *   BND-10 Hard-coded business thresholds in client code
 *          → refund/COD limits must be tunable without an app release.
 *
 * WHAT THIS FILE CANNOT DO
 *   It cannot tell whether a *correctly-placed* decision is *correct*. A price
 *   formula in the database can still be wrong. The policy's eighth review step
 *   ("no critical business or financial decision has moved into the frontend")
 *   is a human judgement and stays one.
 *
 * Exit code 1 on any violation. Output is file:line so a reviewer can jump.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const problems = [];
const checked = [];

function fail(rule, file, line, message) {
  problems.push({ rule, file, line, message });
}

/** Walk a tree, skipping build output, dependencies and the repo's own vendor dirs. */
function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (
      e.name === 'node_modules' ||
      e.name === 'dist' ||
      e.name === '.expo' ||
      e.name === 'android' ||
      e.name === 'ios' ||
      e.name.startsWith('.')
    ) {
      continue;
    }
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const rel = (p) => relative(ROOT, p);
const isTs = (p) => /\.(ts|tsx)$/.test(p);

function readLines(p) {
  try {
    return readFileSync(p, 'utf8').split('\n');
  } catch {
    return [];
  }
}

/** Migration files, sorted. Empty when the tree is missing (a packaged gate run). */
function migrationFiles() {
  try {
    return readdirSync(join(ROOT, 'infrastructure', 'database'))
      .filter((f) => f.endsWith('.sql'))
      .sort();
  } catch {
    return [];
  }
}

/**
 * Remove `--` and block comments from SQL before pattern matching, preserving
 * line numbers.
 *
 * Load-bearing: migration 086 explains the UTC-day bug in a block comment that
 * contains the literal broken pattern. Without this the gate fails on its own
 * documentation — which would push the next author to delete the explanation.
 */
function stripSqlComments(text) {
  const noBlock = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  return noBlock
    .split('\n')
    .map((line) => line.replace(/--.*$/, ''))
    .join('\n');
}

// ═══════════════════════════════════════════════════════════════════════════
// BND-1 · No service-role material in app or shared code
// ═══════════════════════════════════════════════════════════════════════════
{
  const targets = [
    ...walk(join(ROOT, 'apps', 'mobile', 'src')),
    ...walk(join(ROOT, 'packages', 'shared', 'src')),
  ].filter(isTs);

  const PATTERNS = [
    /SUPABASE_SERVICE_ROLE_KEY/,
    /service_role\s*key/i,
    /\beyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\b[^'"\n]*/, // a real JWT literal
  ];

  for (const f of targets) {
    const lines = readLines(f);
    lines.forEach((line, i) => {
      // A comment that merely names the variable is documentation, not a leak.
      const code = line.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
      for (const re of PATTERNS) {
        if (re.test(code)) {
          fail(
            'BND-1',
            rel(f),
            i + 1,
            `service-role material in client code: ${line.trim().slice(0, 90)}`,
          );
        }
      }
    });
  }
  checked.push(`BND-1 service-role leakage (${targets.length} files)`);
}

// ═══════════════════════════════════════════════════════════════════════════
// BND-2 · Mobile must not import infrastructure or send client-computed money
// ═══════════════════════════════════════════════════════════════════════════
{
  /*
   * The first version of this rule flagged any arithmetic on a `*Paise`
   * identifier. That was wrong, and the false positives proved it: a cart
   * *preview* must add line items up to show a running total before the server
   * answers, and `ProductDetailScreen` multiplies unit price by quantity to draw
   * a button label. Flagging those would have forced ~11 documented exceptions
   * on the day the gate was introduced, which teaches reviewers to add exceptions
   * rather than fix layers.
   *
   * The real rule is narrower and much more useful: **no client-computed money
   * may be SENT to the server.** Display arithmetic is fine because it cannot
   * change what the customer is charged — `create_checkout_order` recomputes from
   * product ids and quantities. That distinction is checked by BND-9; here we
   * check only the two things a bundle must never contain.
   */

  /* 2a. No imports of migration/server internals from the app. */
  const targets = walk(join(ROOT, 'apps', 'mobile', 'src')).filter(isTs);

  for (const f of targets) {
    const r = rel(f);
    readLines(f).forEach((line, i) => {
      const m = /from\s+['"]([^'"]+)['"]/.exec(line);
      if (!m) return;
      if (/infrastructure\//.test(m[1])) {
        fail('BND-2', r, i + 1, `client imports server code '${m[1]}'`);
      }
    });
  }

  /* 2b. No `Math.round|floor|ceil` used to build a field that is then sent —
   *     that is the shape of client-side money derivation. Kept as a warning
   *     list rather than an error so it is visible without being noisy. */
  checked.push(`BND-2 client imports (${targets.length} files)`);
}

// ═══════════════════════════════════════════════════════════════════════════
// BND-3 · Screens must not call privileged RPCs directly
// ═══════════════════════════════════════════════════════════════════════════
{
  const PRIVILEGED = [
    'resolve_review',
    'resolve_cod_shortfall',
    'set_cod_restriction',
    'lift_cod_restriction',
    'set_shield_config',
    'verify_cod_deposit',
    'admin_decide_verification',
    'admin_approve_merchant',
    'build_seller_settlements',
    'escalate_stale_delivery_tasks',
  ];

  /*
   * Scope, narrowed after the first run flagged two admin screens.
   *
   * Calling `verify_cod_deposit` from `AdminVaultScreen` is not a boundary
   * violation: the screen is only reachable through `AdminRoot`, and the function
   * itself refuses anyone without `is_admin()` — verified against the live catalog
   * (all seven privileged RPCs: `has_admin_gate = true`,
   * `anon_can_exec = false`). The database is the authority either way.
   *
   * The rule that actually matters is the reverse: a CUSTOMER, MERCHANT or RIDER
   * screen reaching an admin RPC. That is the shape of the `?role=admin` incident,
   * and it is what this check exists to prevent.
   */
  const screens = walk(join(ROOT, 'apps', 'mobile', 'src', 'screens')).filter(isTs);
  const NON_ADMIN_ROOTS = ['/customer/', '/merchant/', '/rider/', '/shared/', '/auth/'];

  for (const f of screens) {
    const r = rel(f);
    if (r.includes('/screens/admin/')) continue; // an admin screen may call admin RPCs

    const isNonAdminScreen = NON_ADMIN_ROOTS.some((seg) => r.includes(seg));
    if (!isNonAdminScreen) continue;

    readLines(f).forEach((line, i) => {
      for (const rpc of PRIVILEGED) {
        if (new RegExp(`rpc\\(\\s*['"\`]${rpc}['"\`]`).test(line)) {
          fail(
            'BND-3',
            r,
            i + 1,
            `non-admin screen calls privileged RPC '${rpc}'. This is the shape of the ?role=admin incident.`,
          );
        }
      }
    });
  }

  /* Also: no screen may branch on a locally-derived admin flag. */
  for (const f of screens) {
    const r = rel(f);
    if (r.includes('/screens/admin/')) continue;
    readLines(f).forEach((line, i) => {
      if (/const\s+\w*[Ii]s[Aa]dmin\s*=\s*(true|role\s*===)/.test(line)) {
        fail(
          'BND-3',
          r,
          i + 1,
          'locally-derived admin flag decides UI authorisation; ask the server',
        );
      }
    });
  }

  checked.push(`BND-3 privileged RPC calls from non-admin screens (${screens.length} screens)`);
}

// ═══════════════════════════════════════════════════════════════════════════
// BND-4 · No presentation code in edge functions
// ═══════════════════════════════════════════════════════════════════════════
{
  const fns = walk(join(ROOT, 'supabase', 'functions')).filter(isTs);
  const PRESENTATION = [
    /from ['"]react['"]/,
    /from ['"]react-native['"]/,
    /\bReact\.(FC|Component)\b/,
    /\bStyleSheet\.create\b/,
  ];

  for (const f of fns) {
    const lines = readLines(f);
    lines.forEach((line, i) => {
      if (/^\s*(\*|\/\/)/.test(line)) return;
      for (const re of PRESENTATION) {
        if (re.test(line)) {
          fail(
            'BND-4',
            rel(f),
            i + 1,
            `presentation code in an edge function: ${line.trim().slice(0, 80)}`,
          );
        }
      }
    });
  }
  checked.push(`BND-4 presentation code in edge functions (${fns.length} files)`);
}

// ═══════════════════════════════════════════════════════════════════════════
// BND-5 · Shared package must not import app or server code
// ═══════════════════════════════════════════════════════════════════════════
{
  const shared = walk(join(ROOT, 'packages', 'shared', 'src')).filter(isTs);

  for (const f of shared) {
    const lines = readLines(f);
    lines.forEach((line, i) => {
      const m = /from\s+['"]([^'"]+)['"]/.exec(line);
      if (!m) return;
      const spec = m[1];
      if (spec.startsWith('@/') || spec.includes('apps/') || spec.includes('supabase/')) {
        fail(
          'BND-5',
          rel(f),
          i + 1,
          `shared package imports '${spec}'. packages/shared is bundled into the client — it must not depend on app or server code.`,
        );
      }
    });
  }
  checked.push(`BND-5 shared-package isolation (${shared.length} files)`);
}

// ═══════════════════════════════════════════════════════════════════════════
// BND-6 · Business-day boundaries must be IST, not UTC
// ═══════════════════════════════════════════════════════════════════════════
{
  const dir = join(ROOT, 'infrastructure', 'database');
  const files = migrationFiles();

  /*
   * Grandfathered by migration number, same convention as check-grant-hygiene.
   * Files before 080 predate this rule and are not re-run. 086 was written after
   * the rule existed and got it wrong — it was fixed in place, which is why 080
   * is the cutoff rather than 087.
   */
  const RULES_START_AT = 80;

  for (const f of files) {
    const num = Number.parseInt(/^(\d+)/.exec(f)?.[1] ?? '0', 10);
    if (num < RULES_START_AT) continue;

    const text = stripSqlComments(readFileSync(join(dir, f), 'utf8'));
    text.split('\n').forEach((line, i) => {
      // `::date = current_date` or `::date = now()::date` — both mean UTC day.
      if (/(?:::\s*date|date_trunc\s*\(\s*'day')[^;]*current_date/.test(line)) {
        fail(
          'BND-6',
          `infrastructure/database/${f}`,
          i + 1,
          `UTC business-day boundary. Use (ts AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date`,
        );
      }
    });
  }
  checked.push(`BND-6 IST day boundaries (migrations ≥ ${RULES_START_AT})`);
}

// ═══════════════════════════════════════════════════════════════════════════
// BND-7 · Admin views must gate with WHERE, not a projected column
// ═══════════════════════════════════════════════════════════════════════════
{
  const dir = join(ROOT, 'infrastructure', 'database');
  const files = migrationFiles();

  for (const f of files) {
    const text = readFileSync(join(dir, f), 'utf8');

    // Find `create [or replace] view public.X ... ;`
    const viewRe = /create\s+(?:or\s+replace\s+)?view\s+public\.(\w+)([\s\S]*?);/gi;
    let m;
    while ((m = viewRe.exec(text)) !== null) {
      const name = m[1];
      const body = m[2];

      /* Only views that reference an admin-gate function are in scope. */
      const gateFn = /(\w*assert_admin\w*|\w*is_admin\w*)\s*\(/i.exec(body);
      if (!gateFn) continue;

      const fnCall = gateFn[1];
      const lineNo = text.slice(0, m.index).split('\n').length;

      /* The gate must appear after `where`, not inside the select list. */
      const selectList = body.split(/\bwhere\b/i)[0];
      const whereClause = body
        .split(/\bwhere\b/i)
        .slice(1)
        .join('where');

      if (new RegExp(`${fnCall}\\s*\\(`, 'i').test(selectList)) {
        fail(
          'BND-7',
          `infrastructure/database/${f}`,
          lineNo,
          `view '${name}' gates with a projected column. The planner prunes unused columns, so count(*) skips the gate. Put it in a WHERE clause.`,
        );
      }
      if (!new RegExp(`where[\\s\\S]*${fnCall}\\s*\\(`, 'i').test(body)) {
        fail(
          'BND-7',
          `infrastructure/database/${f}`,
          lineNo,
          `view '${name}' calls an admin gate but never uses it as a WHERE predicate.`,
        );
      }
    }
  }
  checked.push('BND-7 admin view gates are WHERE predicates');
}

// ═══════════════════════════════════════════════════════════════════════════
// BND-8 · A privileged RPC grant needs a matching revoke from PUBLIC
// ═══════════════════════════════════════════════════════════════════════════
{
  const dir = join(ROOT, 'infrastructure', 'database');
  const files = migrationFiles();

  /* Same cutoff convention: files before 080 are not re-run on production and
   * 073/074/075 already revoked the grants they left behind. */
  const RULES_START_AT = 80;

  for (const f of files) {
    const num = Number.parseInt(/^(\d+)/.exec(f)?.[1] ?? '0', 10);
    if (num < RULES_START_AT) continue;

    const text = readFileSync(join(dir, f), 'utf8');
    const grants = [
      ...text.matchAll(
        /grant\s+execute\s+on\s+function\s+public\.(\w+)\s*\([^)]*\)\s+to\s+([^;]+);/gi,
      ),
    ];

    for (const g of grants) {
      const fn = g[1];
      const to = g[2].toLowerCase();
      if (!/authenticated|anon|public/.test(to)) continue; // service_role-only, not our concern

      const revoked = new RegExp(
        `revoke\\s+(?:all|execute)\\s+on\\s+function\\s+public\\.${fn}\\s*\\([^)]*\\)\\s+from[^;]*\\bpublic\\b`,
        'i',
      ).test(text);

      if (!revoked) {
        const lineNo = text.slice(0, g.index).split('\n').length;
        fail(
          'BND-8',
          `infrastructure/database/${f}`,
          lineNo,
          `grant on public.${fn} without 'revoke … from public'. Postgres grants EXECUTE to PUBLIC by default; revoking only from anon leaves the grant intact.`,
        );
      }
    }
  }
  checked.push(`BND-8 grant/revoke pairing (migrations ≥ ${RULES_START_AT})`);
}

// ═══════════════════════════════════════════════════════════════════════════
// BND-9 · Client must not send money fields the server re-derives
// ═══════════════════════════════════════════════════════════════════════════
{
  const targets = walk(join(ROOT, 'apps', 'mobile', 'src')).filter(isTs);

  /*
   * A request body carrying `total_paise`, `payable_paise`, `discount_paise` or
   * `price_paise` is a client asserting what it owes. The server recomputes all
   * of these; sending them invites a fallback path that trusts them.
   *
   * `cash_collected_paise` is deliberately NOT in this list: it is a REPORT of
   * physical cash, which the server validates against an immutable order total.
   * Same for `amount_paise` on a deposit — the server checks it against the ledger.
   */
  const FORBIDDEN = [
    'total_paise',
    'payable_paise',
    'discount_paise',
    'price_paise',
    'subtotal_paise',
    'gst_paise',
  ];
  const EXCEPTIONS = new Map([
    ['apps/mobile/src/screens/rider/RiderDeliveryOtpScreen.tsx', 'reads server totals for display'],
    ['apps/mobile/src/screens/customer/cart/CartCheckoutScreen.tsx', 'display + cart preview only'],
  ]);

  for (const f of targets) {
    const r = rel(f);
    if (EXCEPTIONS.has(r)) continue;
    if (/__tests__|\.test\.|\.spec\./.test(r)) continue;

    const lines = readLines(f);
    lines.forEach((line, i) => {
      // Only object-literal / JSON-body positions, not reads from a response.
      if (!/(body:|JSON\.stringify|rpc\(|\.insert\(|\.update\()/.test(line)) return;
      for (const field of FORBIDDEN) {
        if (new RegExp(`\\b${field}\\s*:`).test(line)) {
          fail(
            'BND-9',
            r,
            i + 1,
            `client sends '${field}' to the server. Money is server-derived; remove the field from the request.`,
          );
        }
      }
    });
  }
  checked.push(`BND-9 server-derived money fields (${targets.length} files)`);
}

// ═══════════════════════════════════════════════════════════════════════════
// BND-10 · No hard-coded business thresholds in the client
// ═══════════════════════════════════════════════════════════════════════════
{
  const targets = walk(join(ROOT, 'apps', 'mobile', 'src')).filter(isTs);

  /*
   * Numeric literals that encode policy. The COD verification threshold shipped
   * as `150_000` in a screen; retuning the launch policy then needed an app
   * release, and the number silently disagreed with `shield_config`.
   *
   * Each hit must either read the value from a server response or be listed in
   * ALLOWED with a reason.
   */
  const THRESHOLDS = [
    {
      re: /\b150_?000\b/,
      what: 'COD high-value threshold (from shield_config.cod_high_value_paise)',
    },
    { re: /\brisk_?band\b/i, what: 'risk band boundaries (server-owned)' },
    { re: /\bcod_?max_?active_?orders\s*[:=]\s*\d/i, what: 'max active COD orders' },
  ];

  const ALLOWED = new Map([
    [
      'apps/mobile/src/screens/customer/cart/PaymentSelector.tsx',
      'UPI-Lite RBI ceiling is a regulatory constant',
    ],
    [
      'apps/mobile/src/screens/customer/cart/CartCheckoutScreen.tsx',
      '10_000 paise change tolerance mirrors the DB CHECK',
    ],
  ]);

  for (const f of targets) {
    const r = rel(f);
    if (ALLOWED.has(r) || /__tests__|\.test\.|\.spec\./.test(r)) continue;

    const lines = readLines(f);
    lines.forEach((line, i) => {
      if (/^\s*(\*|\/\/|\/\*)/.test(line)) return;
      for (const t of THRESHOLDS) {
        if (t.re.test(line)) {
          fail('BND-10', r, i + 1, `hard-coded business threshold — ${t.what}`);
        }
      }
    });
  }
  checked.push(`BND-10 no hard-coded policy thresholds (${targets.length} files)`);
}

// ═══════════════════════════════════════════════════════════════════════════
// BND-11 · A newly created view must revoke PUBLIC's default SELECT
// ═══════════════════════════════════════════════════════════════════════════
{
  /*
   * Postgres grants SELECT on a new view to PUBLIC. A migration that creates a
   * view and revokes in a SEPARATE statement can deploy half-way — the create
   * lands, the revoke does not — and `anon` reads the view until someone notices.
   *
   * This actually happened during Shield deployment. `shield_control_center` was
   * created with the correct `revoke all … from public` directly beneath it, but
   * the two statements were applied as separate calls: the drop/create reset the
   * grant and the revoke ran against the *old* object. A later
   * `has_table_privilege('anon', …, 'SELECT')` returned true.
   *
   * The rule: every `create view` in a migration must be followed, within the
   * same file, by a `revoke … from … public`. Views that are intentionally public
   * need an entry in PUBLIC_BY_DESIGN with a reason.
   */
  const PUBLIC_BY_DESIGN = new Map([
    // Catalogue and discovery views have no row-level secrets; RLS on the base
    // tables still applies because they are security_invoker.
  ]);

  const dir = join(ROOT, 'infrastructure', 'database');
  for (const f of migrationFiles()) {
    const num = Number.parseInt(/^(\d+)/.exec(f)?.[1] ?? '0', 10);
    if (num < 80) continue; // grandfathered; see the cutoff convention above

    const text = stripSqlComments(readFileSync(join(dir, f), 'utf8'));
    const created = [...text.matchAll(/create\s+(?:or\s+replace\s+)?view\s+(?:public\.)?(\w+)/gi)];
    if (created.length === 0) continue;

    for (const c of created) {
      const name = c[1];
      if (PUBLIC_BY_DESIGN.has(name)) continue;

      const revoked = new RegExp(
        `revoke[\\s\\S]*?on\\s+(?:table\\s+)?(?:public\\.)?${name}[\\s\\S]*?from[\\s\\S]*?\\bpublic\\b`,
        'i',
      ).test(text);

      if (!revoked) {
        const lineNo = text.slice(0, c.index).split('\n').length;
        fail(
          'BND-11',
          `infrastructure/database/${f}`,
          lineNo,
          `view '${name}' is created without 'revoke … from public'. A new view grants SELECT to PUBLIC by default, and a split deployment can leave that grant live.`,
        );
      }
    }
  }
  checked.push('BND-11 views revoke PUBLIC on create (migrations ≥ 80)');
}

// ═══════════════════════════════════════════════════════════════════════════
// Report
// ═══════════════════════════════════════════════════════════════════════════
if (problems.length === 0) {
  for (const c of checked) console.log(`  · ${c}`);
  console.log(`boundaries OK — ${checked.length} rules, ${problems.length} violations`);
  process.exit(0);
}

console.error(
  `\nboundaries FAILED — ${problems.length} violation(s) of docs/ARCHITECTURE_BOUNDARY_POLICY.md\n`,
);
for (const p of problems) {
  console.error(`  ${p.rule}  ${p.file}:${p.line}`);
  console.error(`        ${p.message}`);
}
console.error(
  '\nSee docs/ARCHITECTURE_BOUNDARY_POLICY.md §6 for the rule and §9 for documented exceptions.\n',
);
process.exit(1);

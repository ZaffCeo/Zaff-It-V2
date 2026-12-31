#!/usr/bin/env node
/**
 * Feature & dead-code audit — "what works, what is dead, what did we delete?"
 *
 * ── WHY THIS EXISTS ────────────────────────────────────────────────────────
 * The founder asked a fair and uncomfortable question after nine structure
 * passes: *did any of this delete something that worked?* Answering it by hand
 * each time is how mistakes happen — so this script answers it from git and the
 * source tree, and can be re-run after every pass.
 *
 * It reports four things, in the order they matter:
 *
 *  1. **DELETED** — files removed since a given commit, with the commit that did
 *     it. A file disappearing is the highest-risk change and must be visible.
 *  2. **UNREACHABLE** — screens that no navigator references. A screen nobody can
 *     navigate to either is dead or has a broken route.
 *  3. **BROKEN** — RPCs the app calls that no migration defines, and screens
 *     importing modules that do not exist. This is where real user-facing bugs
 *     live.
 *  4. **UNUSED DB SURFACE** — SQL functions that no app code calls *and* no
 *     trigger, RLS policy, cron job or other function uses. Those are the only
 *     genuinely dead database objects; the rest are infrastructure.
 *
 * It is read-only: it never deletes anything. Deleting is a decision, and the
 * decision is the founder's.
 *
 * Usage:
 *   node scripts/audit-features.mjs                 # since the structure work began
 *   node scripts/audit-features.mjs --since <sha>
 *   node scripts/audit-features.mjs --json
 */
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const SRC = 'apps/mobile/src';
const SQL_DIR = 'infrastructure/database';
/** Default baseline: the commit before the structure passes started (PR #164). */
const DEFAULT_SINCE = '4f73c60~1';

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const since = args.includes('--since') ? args[args.indexOf('--since') + 1] : DEFAULT_SINCE;

const run = (cmd) => {
  try {
    return execSync(cmd, {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
};

const walk = (dir, out = [], filter = /\.(ts|tsx)$/) => {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name === 'node_modules' || name === 'dist') continue;
    if (statSync(p).isDirectory()) walk(p, out, filter);
    else if (filter.test(name)) out.push(p);
  }
  return out;
};

// ── 1. Deleted files ───────────────────────────────────────────────────────
const deletedFiles = run(
  `git log --diff-filter=D --name-only --pretty=format:"%h|%s" ${since}..HEAD`,
)
  .split('\n')
  .reduce((acc, line) => {
    if (line.includes('|') && !line.startsWith(' ') && line.split('|')[0].length <= 10) {
      acc.push({ commit: line.split('|')[0], subject: line.split('|')[1], files: [] });
    } else if (line.trim() && acc.length) {
      acc[acc.length - 1].files.push(line.trim());
    }
    return acc;
  }, [])
  .filter((c) => c.files.some((f) => /^(apps|packages)\//.test(f)));

// ── 2. Unreachable screens ─────────────────────────────────────────────────
/*
 * Reachability is "some mount surface references this screen", not "a file under
 * navigation/ does". The admin screens live in `variants/web/` — the web root mounts
 * seven of them — and the first version of this script reported all seven as dead,
 * which is exactly the false alarm that makes a person distrust the whole report.
 */
const navigatorText = [
  ...walk(join(SRC, 'navigation')),
  ...walk(join(SRC, 'variants')),
  join(ROOT, 'apps/mobile/App.tsx'),
]
  .filter(existsSync)
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n');
const screens = walk(join(SRC, 'screens'), [], /Screen\.tsx$/);
const unreachable = screens
  .filter((f) => {
    const name = f.split('/').pop().replace('.tsx', '');
    return !new RegExp(`\\b${name}\\b`).test(navigatorText);
  })
  .map((f) => relative(ROOT, f));

// ── 3. Broken references ───────────────────────────────────────────────────
const sql = walk(SQL_DIR, [], /\.sql$/)
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n');
const sqlFunctions = new Set(
  [...sql.matchAll(/create\s+or\s+replace\s+function\s+(?:public\.)?([a-z_][a-z0-9_]*)/gi)].map(
    (m) => m[1].toLowerCase(),
  ),
);

/*
 * Every source that can legitimately touch the database: the app, the app entry
 * point (outside src/), and the edge functions. Leaving out `supabase/functions`
 * once made `audit_logs` look dead when the Razorpay webhook writes to it on every
 * payment — a false "dead feature" is exactly the mistake this script exists to
 * prevent.
 */
const appSources = [
  ...walk(SRC),
  join(ROOT, 'apps/mobile/App.tsx'),
  ...walk('supabase/functions'),
  ...walk('worker'),
  ...walk('workers'),
]
  .filter(existsSync)
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n');

const rpcCalls = new Set([
  ...[...appSources.matchAll(/\.rpc\(\s*['"]([a-z_][a-z0-9_]*)['"]/gi)].map((m) =>
    m[1].toLowerCase(),
  ),
  ...[...appSources.matchAll(/\b[A-Z0-9_]*_RPC\s*=\s*['"]([a-z_][a-z0-9_]*)['"]/g)].map((m) =>
    m[1].toLowerCase(),
  ),
]);
const rpcMissing = [...rpcCalls].filter((r) => !sqlFunctions.has(r)).sort();

// ── 4. Unused database surface ─────────────────────────────────────────────
const defIndex = new Map();
for (const m of sql.matchAll(
  /create\s+or\s+replace\s+function\s+(?:public\.)?([a-z_][a-z0-9_]*)/gi,
)) {
  if (!defIndex.has(m[1].toLowerCase())) defIndex.set(m[1].toLowerCase(), m.index);
}

const dbUnused = [];
for (const [fn, defAt] of defIndex) {
  if (appSources.includes(fn)) continue; // called from app / edge code
  const isTrigger = new RegExp(
    `create\\s+trigger[^;]*execute\\s+function\\s+(?:public\\.)?${fn}\\b`,
    'is',
  ).test(sql);
  const isPolicy = new RegExp(`policy[\\s\\S]{0,400}?\\b${fn}\\s*\\(`, 'i').test(sql);
  const isCron = new RegExp(
    `(cron\\.schedule|cron\\.unschedule)[\\s\\S]{0,300}?${fn}\\b`,
    'i',
  ).test(sql);
  const calledInternally = [...sql.matchAll(new RegExp(`\\b${fn}\\s*\\(`, 'ig'))].some(
    (m) => m.index > defAt + 200,
  );
  if (!isTrigger && !isPolicy && !isCron && !calledInternally) dbUnused.push(fn);
}

// ── 5. Backend built, frontend missing ─────────────────────────────────────
/*
 * What this asks: which database functions is a CLIENT allowed to call that no
 * client code calls? A function granted to `authenticated` and referenced only by
 * other SQL is infrastructure; a function granted to a client role and called by
 * nobody is a promise with no door — the shape of "the backend is ready, the screen
 * is not".
 *
 * Grants are read from the migration text, because that is where they live: `revoke
 * ... from public, anon` followed by `grant execute ... to authenticated` is the
 * repo's standard, so a function is client-callable when the last grant in the file
 * names `authenticated` or `anon`.
 */
const clientCallable = new Set();
const grantEvents = [];
for (const m of sql.matchAll(
  /grant\s+execute\s+on\s+function\s+(?:public\.)?([a-z_][a-z0-9_]*)\s*\([^)]*\)\s*to\s+([^;]+);/gi,
)) {
  grantEvents.push({
    at: m.index,
    fn: m[1].toLowerCase(),
    add: /authenticated|anon/.test(m[2].toLowerCase()),
  });
}
for (const m of sql.matchAll(
  /revoke\s+all\s+on\s+function\s+(?:public\.)?([a-z_][a-z0-9_]*)\s*\([^)]*\)\s*from\s+([^;]+);/gi,
)) {
  grantEvents.push({
    at: m.index,
    fn: m[1].toLowerCase(),
    add: false,
    scoped: /authenticated|anon/.test(m[2].toLowerCase()),
  });
}
/*
 * Applied in document order. The repo's idiom is
 *   REVOKE ALL … FROM PUBLIC, anon, authenticated;   -- lock it
 *   GRANT EXECUTE … TO authenticated;                -- then open exactly one door
 * so a pass that applies all grants and then all revokes (the first version of this
 * function) deletes the very grants it just found, and reports 12 instead of 162.
 */
grantEvents.sort((a, b) => a.at - b.at);
for (const event of grantEvents) {
  if (event.add) clientCallable.add(event.fn);
  else if (event.scoped === false) clientCallable.add(event.fn);
  else clientCallable.delete(event.fn);
}

const sqlOnlySources = sql;
/*
 * A client-callable RPC the app never calls is one of two things:
 *   - infrastructure another function calls (a door for the server, not the app), or
 *   - a feature that was built and never wired.
 * Both are reported, because "granted to authenticated, called by nobody the customer
 * can reach" is exactly the question this section exists to answer. The distinction
 * is printed so the two are not confused again.
 */
const callableButUncalled = [...clientCallable.keys()]
  .filter((fn) => !rpcCalls.has(fn))
  .map((fn) => ({
    fn,
    usedInternally: [...sqlOnlySources.matchAll(new RegExp(`\\b${fn}\\s*\\(`, 'ig'))].length > 1,
  }))
  .sort((a, b) => Number(a.usedInternally) - Number(b.usedInternally) || a.fn.localeCompare(b.fn));

// ── 6. Edge functions: defined vs invoked ──────────────────────────────────
const edgeDirs = existsSync('supabase/functions')
  ? readdirSync('supabase/functions').filter((name) => {
      const p = join('supabase/functions', name);
      return statSync(p).isDirectory() && !name.startsWith('_');
    })
  : [];
/*
 * The app reaches edge functions two ways: `supabase.functions.invoke('name')`, and a
 * plain `fetch(`${SUPABASE_FUNCTIONS_URL}/name`)` where the response shape matters.
 * Only looking for `invoke` reported `cart-preview` and the three checkout functions
 * as uncalled — the three calls that move money.
 */
const invoked = new Set([
  ...[...appSources.matchAll(/functions\.invoke\(\s*['"`]([a-z0-9-]+)['"`]/gi)].map((m) =>
    m[1].toLowerCase(),
  ),
  ...[...appSources.matchAll(/FUNCTIONS_URL\}\/([a-z0-9-]+)/gi)].map((m) => m[1].toLowerCase()),
  ...[...appSources.matchAll(/\b[A-Z0-9_]*_FN\s*=\s*['"]([a-z0-9-]+)['"]/g)].map((m) =>
    m[1].toLowerCase(),
  ),
  ...[...appSources.matchAll(/functions\/v1\/([a-z0-9-]+)/gi)].map((m) => m[1].toLowerCase()),
]);

/* Server-to-server endpoints have no app caller by design: webhooks (Razorpay, SMS,
 * catalog ingest) and the cron-driven sweeps. Parse both package.json and
 * deploy-functions.yml OPEN="--no-verify-jwt" list so neither drifts. */
const deployScript = readFileSync('package.json', 'utf8');
const serverToServer = new Set(
  [...deployScript.matchAll(/functions deploy ([a-z0-9-]+)[^&]*--no-verify-jwt/gi)].map((m) =>
    m[1].toLowerCase(),
  ),
);
const deployWorkflowPath = '.github/workflows/deploy-functions.yml';
if (existsSync(deployWorkflowPath)) {
  const wf = readFileSync(deployWorkflowPath, 'utf8');
  const openBlock = wf.match(/OPEN="([^"]*)"/s);
  if (openBlock) {
    for (const token of openBlock[1].replace(/\\/g, ' ').split(/\s+/)) {
      if (token && /^[a-z0-9-]+$/i.test(token)) serverToServer.add(token.toLowerCase());
    }
  }
}
const edgeUncalled = edgeDirs
  .filter((name) => !invoked.has(name.toLowerCase()) && !serverToServer.has(name.toLowerCase()))
  .sort();

// ── 7. Under development, measured ─────────────────────────────────────────
/*
 * "Under development" means a promise in the product, not the word "placeholder" in
 * a prop name. So: TODO/FIXME comments, ComingSoon components, "coming soon" in copy,
 * and explicit "not implemented". The i18n locale files and anything whose own name
 * says Placeholder are excluded — counting them made the first version of this report
 * claim 442 markers when the real number is a handful.
 */
const placeholders = [];
for (const file of walk(SRC)) {
  const rel = relative(ROOT, file);
  if (rel.includes('/i18n/locales/') || rel.endsWith('i18n/types.ts')) continue;
  if (/Placeholder/i.test(rel)) continue;
  const text = readFileSync(file, 'utf8');
  const hits = [
    ...text.matchAll(
      /(\/\/[^\n]*(TODO|FIXME)|\/\*[^*]*(TODO|FIXME)|<ComingSoon\w*|'(coming soon|not implemented)[^']*'|"(coming soon|not implemented)[^"]*")/gi,
    ),
  ];
  if (hits.length > 0) placeholders.push({ file: rel, hits: hits.length });
}
placeholders.sort((a, b) => b.hits - a.hits);

// ── Report ─────────────────────────────────────────────────────────────────
const result = {
  since,
  deleted: deletedFiles,
  unreachableScreens: unreachable,
  rpcMissing,
  rpcCalls: rpcCalls.size,
  sqlFunctions: sqlFunctions.size,
  dbUnused: dbUnused.sort(),
  screens: screens.length,
  clientCallable: clientCallable.size,
  callableButUncalled,
  edgeFunctions: edgeDirs.length,
  edgeUncalled,
  placeholders,
};

if (asJson) {
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}

console.log(`Feature & dead-code audit — since ${since}\n`);

console.log(
  `1. DELETED FILES since ${since}: ${deletedFiles.reduce((n, c) => n + c.files.length, 0)}`,
);
for (const c of deletedFiles) {
  console.log(`   ${c.commit}  ${c.subject}`);
  for (const f of c.files) if (/^(apps|packages)\//.test(f)) console.log(`      - ${f}`);
}
if (!deletedFiles.length) console.log('   (none)');

console.log(
  `\n2. SCREENS: ${screens.length} total, ${unreachable.length} unreachable from any navigator`,
);
for (const s of unreachable) console.log(`      ? ${s}`);
if (!unreachable.length) console.log('   (all reachable)');

console.log(
  `\n3. BROKEN REFERENCES: ${rpcMissing.length} RPC(s) called but not defined in SQL (${rpcCalls.size} calls checked)`,
);
for (const r of rpcMissing) console.log(`      ! ${r}`);
if (!rpcMissing.length) console.log('   (none)');

console.log(
  `\n4. DATABASE SURFACE: ${sqlFunctions.size} SQL functions, ${dbUnused.length} unreachable`,
);
for (const f of dbUnused) console.log(`      ? ${f}`);
if (!dbUnused.length)
  console.log(
    '   (none — every function is reached by the app, a trigger, a policy, a cron job or another function)',
  );

console.log(
  `\n5. BACKEND READY, FRONTEND MISSING: ${callableButUncalled.length} of ${clientCallable.size} client-callable RPCs are never called by the app or an edge function`,
);
for (const f of callableButUncalled) {
  console.log(
    `      ~ ${f.fn}${f.usedInternally ? '  (callable by clients, only other SQL calls it)' : '  (NO caller at all)'}`,
  );
}
if (!callableButUncalled.length) console.log('   (none — every client-callable RPC has a caller)');

console.log(
  `\n6. EDGE FUNCTIONS: ${edgeDirs.length} defined, ${edgeDirs.length - edgeUncalled.length - serverToServer.size} called from the app, ${serverToServer.size} server-to-server, ${edgeUncalled.length} with no caller at all`,
);
for (const f of edgeUncalled) console.log(`      ~ ${f}`);
if (!edgeUncalled.length) console.log('   (all invoked, or called by an outside system)');

console.log(
  `\n7. UNDER DEVELOPMENT: ${placeholders.reduce((n, p) => n + p.hits, 0)} placeholder marker(s) in ${placeholders.length} file(s)`,
);
for (const p of placeholders.slice(0, 12))
  console.log(`      · ${p.hits.toString().padStart(3)}  ${p.file}`);

console.log('\nRead-only. Nothing here deletes anything.');

if (rpcMissing.length > 0) process.exit(1);

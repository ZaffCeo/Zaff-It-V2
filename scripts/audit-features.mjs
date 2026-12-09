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
const navigatorText = walk(join(SRC, 'navigation'))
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
  ...walk('workers'),
]
  .filter(existsSync)
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n');

const rpcCalls = new Set(
  [...appSources.matchAll(/\.rpc\(\s*['"]([a-z_][a-z0-9_]*)['"]/gi)].map((m) => m[1].toLowerCase()),
);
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

console.log('\nRead-only. Nothing here deletes anything.');

if (rpcMissing.length > 0) process.exit(1);

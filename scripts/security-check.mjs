#!/usr/bin/env node
/**
 * Security regression gate — static, runs on every PR (no DB connection).
 *
 * These are the invariants that a previous audit found broken in production.
 * Each one is a real, verified incident, not a hypothetical:
 *
 *   AUTH-1  Demo sign-in must not exist. It was gated by `__DEV__` after the
 *           2026-12-02 incident (a production build with no env vars still
 *           exposed the `?role=admin` path), and deleted outright for launch on
 *           2026-12-04. The check now fails if any demo-auth marker reappears.
 *
 *   AUTH-2  The `?role=` dev session switch must never be reachable in a
 *           release bundle.
 *
 *   CALL-1  Config predicates must be called: `isSupabaseConfigured()`, never
 *           the bare function object (always truthy -> guard silently gone).
 *
 *   AUTH-3  No auth token / password / secret may be written to AsyncStorage
 *           (SecureStore only). Zustand persists to AsyncStorage — that is
 *           fine for cart/language, fatal for a JWT.
 *
 *   GRANT-1 Privileged RPCs must not be EXECUTE-able by anon. Revokes must
 *           target PUBLIC as well as anon, because Postgres grants EXECUTE to
 *           PUBLIC by default and `anon` inherits it (proved live: a
 *           `REVOKE … FROM anon` alone left `has_function_privilege('anon')`
 *           returning TRUE).
 *
 *   EDGE-1  Every edge function with verify_jwt = false must implement its own
 *           caller check. Fail-open on a missing secret (`?? ''` compared
 *           against a header default of '') is the pattern to catch.
 *
 *   SEC-1   No service-role key material in app code.
 *
 * Exit code 1 on any violation. Output is file:line so a reviewer can jump.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const problems = [];
const notes = [];

/**
 * A gate that reads a moved file crashes with ENOENT and the whole check exits
 * non-zero with a stack trace, which reads as "security regression" in CI. Fail
 * with the path instead, so a refactor is fixed by editing one line here.
 */
const read = (p) => {
  try {
    return readFileSync(join(ROOT, p), 'utf8');
  } catch {
    problems.push(
      `SEC-CHECK-FILE: ${p} is missing — the gate follows a file that moved. Update this script.`,
    );
    return '';
  }
};
const walk = (dir, out = []) => {
  let entries;
  try {
    entries = readdirSync(join(ROOT, dir));
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e === 'node_modules' || e === 'dist' || e === '.git') continue;
    const rel = join(dir, e);
    const st = statSync(join(ROOT, rel));
    if (st.isDirectory()) walk(rel, out);
    else if (/\.(ts|tsx)$/.test(e)) out.push(rel);
  }
  return out;
};
const lineOf = (src, idx) => src.slice(0, idx).split('\n').length;
const find = (src, re) => {
  const m = re.exec(src);
  return m ? { at: m.index, match: m[0] } : null;
};

const SRC = [...walk('apps/mobile/src'), 'apps/mobile/App.tsx'];

// Strip comments and string literals before rule matching: a doc comment that
// *quotes* the dangerous pattern (as this audit's own fix does) must not fail
// the gate. Line numbers are preserved by replacing with spaces.
const codeOnly = (src) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/[^\n]*/g, (m, p1) => p1 + ' '.repeat(m.length - p1.length))
    .replace(/'(?:[^'\\\n]|\\.)*'/g, (m) => "'" + ' '.repeat(Math.max(0, m.length - 2)) + "'");

// ── AUTH-1 / AUTH-2 ────────────────────────────────────────────────────────
//
// AUTH-1 used to require that demo OTP be *gated* by __DEV__. The feature has
// since been deleted outright (launch decision 2026-12-04: real app only, no
// demo mode), so the rule inverts: demo sign-in must not exist in the source at
// all. A gate is always one env var away from being a bypass; absence is not.
// The old rule is kept as a second check so a re-introduced demo path cannot
// pass by being "properly gated".
/*
 * The demo channel used to have a file of its own (`core/auth/otpAuth.ts`), and
 * these rules read that one file. Pass 35 deleted the file — its last export was a
 * caption the login screen no longer rendered — so the rule now scans **every**
 * source file instead. That is not a like-for-like replacement, it is a wider one:
 * the markers were previously only fatal in the one file that was allowed to hold
 * them, and a demo path pasted into `LoginOtpScreen` would have passed.
 */
const DEMO_AUTH_MARKERS = [
  [/DEMO_OTP_ENABLED/, 'DEMO_OTP_ENABLED'],
  [/generateDemoOtp/, 'generateDemoOtp'],
  [/DEMO_LOGIN_(PHONE|OTP|EMAIL|PASSWORD)/, 'DEMO_LOGIN_* constants'],
  [/EXPO_PUBLIC_DEMO_OTP/, 'EXPO_PUBLIC_DEMO_OTP'],
];
for (const f of SRC) {
  const src = codeOnly(read(f));
  for (const [re, label] of DEMO_AUTH_MARKERS) {
    const hit = find(src, re);
    if (!hit) continue;
    problems.push(
      `AUTH-1 ${f}:${lineOf(src, hit.at)} — ${label} is back. Demo sign-in was removed for ` +
        'launch (2026-12-04) and the app signs in only through Supabase SMS/email. A gate is ' +
        'one env var away from a bypass; absence is not. Use a real test account instead.',
    );
  }
  // The old fail-open pattern: an unset env var must never enable a dev session.
  const failOpen = find(src, /EXPO_PUBLIC_ENV\s*!==\s*['"]production['"]/);
  if (failOpen) {
    problems.push(
      `AUTH-1 ${f}:${lineOf(src, failOpen.at)} — fail-open comparison ` +
        '`EXPO_PUBLIC_ENV !== "production"` is back. An unset env var must NOT enable a dev session.',
    );
  }
}
/*
 * KEY-EXPORT — the anon key is a client credential: it is *meant* to ship, and
 * exporting it as a named value adds nothing except an invitation to log it.
 * `core/api/supabase.ts` did exactly that; the export was deleted (pass 36) once
 * two docs had called it "should be removed, not kept". Any `ANON_KEY` binding
 * outside the client's own construction is now a failure.
 */
for (const f of SRC) {
  const src = codeOnly(read(f));
  const hit = find(src, /export\s+(?:const|let)\s+[A-Z_]*ANON_KEY\b/);
  if (hit) {
    problems.push(
      `KEY-EXPORT ${f}:${lineOf(src, hit.at)} — a Supabase anon key is exported as a value. ` +
        'The client already holds it; a named export only makes it easy to log. Keep it local.',
    );
  }
}

for (const f of SRC) {
  const src = codeOnly(read(f));
  const hit = find(src, /isDevelopmentEnv\s*=\s*(?!__DEV__)(?![\s\S]{0,20}__DEV__)/);
  if (hit && /role/i.test(src)) {
    problems.push(
      `AUTH-2 ${f}:${lineOf(src, hit.at)} — dev role switch not gated by __DEV__ ` +
        '(the `?role=admin` deep link would work in a release build).',
    );
  }
}

// ── AUTH-3 ─────────────────────────────────────────────────────────────────
// Tokens in AsyncStorage. The Zustand store is AsyncStorage-backed, so a
// session/token/refresh field in AppState would be persisted in the clear.
for (const f of SRC) {
  const src = read(f);
  for (const m of src.matchAll(/AsyncStorage\.setItem\(\s*[^,]+,\s*([^)]{0,200})\)/g)) {
    if (/(access_token|refresh_token|password|jwt|secret|bearer)/i.test(m[1])) {
      problems.push(
        `AUTH-3 ${f}:${lineOf(src, m.index)} — auth material written to AsyncStorage. ` +
          'Use expo-secure-store (see services/supabase.ts ExpoSecureStoreAdapter).',
      );
    }
  }
}
// Only real credential fields. `setSession` / `session` naming is fine —
// AppState holds userId + phone + role, never a token (verified).
const store = codeOnly(read('apps/mobile/src/store/useAppStore.ts'));
const credField = /^\s*(access_token|refresh_token|jwt|password|auth_token)\s*:/im.exec(store);
if (credField) {
  problems.push(
    `AUTH-3 store/useAppStore.ts:${lineOf(store, credField.index)} — "${credField[1]}" ` +
      'field in a Zustand-persisted (AsyncStorage) state tree.',
  );
}

// ── SEC-1 ──────────────────────────────────────────────────────────────────
for (const f of [...SRC, ...walk('packages')]) {
  const src = read(f);
  for (const m of src.matchAll(/['"`]([A-Za-z0-9_\-.]*service_role[A-Za-z0-9_\-.]*)['"`]/g)) {
    if (/^\s*\/\//.test(src.slice(src.lastIndexOf('\n', m.index) + 1, m.index))) continue;
    problems.push(
      `SEC-1 ${f}:${lineOf(src, m.index)} — service_role reference in client code (${m[1]}).`,
    );
  }
}

// ── GRANT-1 — grant migrations must revoke from PUBLIC, not only anon ──────
const DB = 'infrastructure/database';
for (const f of readdirSync(join(ROOT, DB)).filter((x) => x.endsWith('.sql'))) {
  const src = read(join(DB, f));
  for (const m of src.matchAll(/REVOKE\s+EXECUTE\s+ON\s+FUNCTION[^;]*?FROM\s+([^;]*);/gi)) {
    const targets = m[1].split(',').map((s) => s.trim().toLowerCase());
    if (targets.includes('anon') && !targets.includes('public')) {
      problems.push(
        `${DB}/${f}:${lineOf(src, m.index)} — REVOKE … FROM anon without PUBLIC. ` +
          'Functions carry a default PUBLIC grant, so anon keeps EXECUTE. ' +
          'Use `FROM PUBLIC, anon`.',
      );
    }
  }
}
// The money/dispatch RPCs must be revoked somewhere.
const allSql = readdirSync(join(ROOT, DB))
  .filter((x) => x.endsWith('.sql'))
  .map((x) => read(join(DB, x)))
  .join('\n');
// A REVOKE that names a function signature built with parameter NAMES will
// silently skip the function: pg_get_function_identity_arguments() returns
// "p_cart_id uuid, p_delivery_address_id uuid, …", which can never equal a
// type-only literal. This bit us on 2026-12-02 — two RPCs stayed anon-callable
// after a "successful" migration. Match type-only, or use oidvectortypes().
const namedArgSignature = /REVOKE[\s\S]{0,200}?ON\s+FUNCTION\s+public\.\w+\s*\(\s*p_\w+\s+\w/gi;
if (namedArgSignature.test(allSql)) {
  problems.push(
    'GRANT-1: a REVOKE names a function with PARAMETER NAMES in the signature ' +
      '(e.g. `public.create_checkout_order(p_cart_id uuid, …)`). Parameter names ' +
      'never match at match-time — use types only, e.g. ' +
      '`public.create_checkout_order(uuid, uuid, text, …)`.',
  );
}

for (const fn of ['escalate_stale_delivery_tasks', 'create_checkout_order']) {
  // 065 revokes in a loop built from a literal array, so look for the name
  // appearing inside a REVOKE-bearing migration that also mentions PUBLIC.
  const migrated = readdirSync(join(ROOT, DB))
    .filter((x) => x.endsWith('.sql'))
    .some((x) => {
      const src = read(join(DB, x));
      return src.includes(fn) && /REVOKE\s+EXECUTE/i.test(src) && /PUBLIC/.test(src);
    });
  if (!migrated) {
    problems.push(
      `GRANT-1 ${fn}: no migration revokes anon/PUBLIC EXECUTE. ` +
        'Any caller can invoke this SECURITY DEFINER function.',
    );
  }
}

// ── EDGE-1 — verify_jwt=false functions must check their own caller ────────
const FN = 'supabase/functions';
const OPEN_BY_DESIGN = new Set([
  // verify_jwt=false + own credential check (Bearer secret / HMAC webhook).
  'razorpay-webhook', // HMAC-SHA256 signature over the raw body, timing-safe
  'notify-sweep', // Bearer NOTIFY_SWEEP_SECRET, fails closed when unset
  'catalog-enrich', // x-enrich-token, fails closed when unset
  'catalog-ingest', // x-ingest-token + pg_net caller
  'send-sms-hook', // Standard-Webhooks signature verify
  'order-lifecycle', // auth.getUser() on the caller's JWT
  'parchi-ocr', // auth.getUser()
  'geocode-makrana', // auth.getUser()
]);
for (const fn of readdirSync(join(ROOT, FN))) {
  // Only directories are functions. `supabase/functions/` also holds deno.json,
  // which is not a function and has no index.ts — treating it as one made this
  // gate report a missing file.
  let isDir;
  try {
    isDir = statSync(join(ROOT, FN, fn)).isDirectory();
  } catch {
    continue;
  }
  if (!isDir) continue;
  /*
   * `_shared/` holds modules the functions import (`modelRouting.ts`,
   * `answerCache.ts`), not a deployable function — it has no index.ts and no
   * route. Supabase treats a leading underscore the same way: folders starting
   * with `_` are not deployed. Skipping it here keeps the gate pointed at real
   * functions instead of reporting a file that was never supposed to exist.
   */
  if (fn.startsWith('_')) continue;

  const p = join(FN, fn, 'index.ts');
  let src;
  try {
    src = read(p);
  } catch {
    continue;
  }
  if (!OPEN_BY_DESIGN.has(fn)) continue;
  const hasCallerCheck =
    /auth\.getUser\(\)/.test(src) ||
    /verifyRazorpaySignature|timingSafeEqual/.test(src) ||
    /\.verify\(|Webhook\(/.test(src) ||
    /Bearer|authorization/i.test(src) ||
    /x-[a-z-]*token/i.test(src);
  if (!hasCallerCheck) {
    problems.push(`EDGE-1 ${p} — verify_jwt=false but no caller check found.`);
  }
  // Fail-open pattern: secret defaulting to '' compared against a header that
  // also defaults to ''.
  if (/Deno\.env\.get\(['"][A-Z_]*(SECRET|TOKEN)['"]\)\s*\?\?\s*''/.test(src)) {
    const m = /Deno\.env\.get\(['"]([A-Z_]*(?:SECRET|TOKEN))['"]\)\s*\?\?\s*''/.exec(src);
    const window = src.slice(m.index, m.index + 900);
    /* Accept either gate shape: `!secret || …` (bare local) or
     * `!secret.length || …` (property test). Both fail closed when the
     * secret is unconfigured; requiring only the bare form made this gate
     * flag notify-sweep's check after the S-7 rewrite introduced the
     * `!sweepSecret ||` local-gate shape within 900 chars of the env read. */
    const guarded =
      new RegExp(`!\\s*\\w+\\s*\\|\\|`).test(window) ||
      new RegExp(`!\\s*(?:\\w+\\.)?\\w+\\|\\|`).test(window);
    if (!guarded) {
      problems.push(
        `EDGE-1 ${p}:${lineOf(src, m.index)} — ${m[1]} defaults to '' without an ` +
          '"is it configured?" guard. Revokes/checks must fail closed.',
      );
    }
  }
}

// ── CALL-1 ─────────────────────────────────────────────────────────────────
//
// Config guards must CALL the predicate, not test the function object.
//
// `isSupabaseConfigured` is a function. `!isSupabaseConfigured` is therefore
// always false and `isSupabaseConfigured && x` is always `x` — TypeScript
// accepts both, so this bug type-checks, ships, and silently removes every
// "backend missing" guard in the app. It was found in four places on
// 2026-12-04 (ReorderRail, LaundryScreen, ProductDetailScreen, the new
// MedicineScreen) — the last one only because it was written next to the
// fixed others. A type-level hole needs a scanner, not review vigilance.
const CONFIG_PREDICATES = ['isSupabaseConfigured'];
for (const f of SRC) {
  const src = codeOnly(read(f));
  for (const name of CONFIG_PREDICATES) {
    // Every occurrence NOT followed by `(`, skipping import/export lines.
    const re = new RegExp('\\b' + name + '\\b(?!\\s*\\()', 'g');
    for (const m of src.matchAll(re)) {
      // Skip import/export specifiers. Those can span lines
      // (`import {\n  a,\n  b,\n} from ...`), so look back to the statement.
      const before = src.slice(Math.max(0, m.index - 400), m.index);
      const stmtStart = Math.max(before.lastIndexOf(';'), before.lastIndexOf('\n\n'));
      const stmt =
        (stmtStart >= 0 ? before.slice(stmtStart + 1) : before) + src.slice(m.index, m.index + 120);
      if (/^\s*(import|export)\b/.test(stmt)) continue;
      /*
       * A *binding* is not a use. `const { isSupabaseConfigured, supabase } = await
       * import('@/core/api/supabase')` mentions the name, and the call comes later
       * (`isSupabaseConfigured()`); flagging the destructuring made the gate red on
       * correct code, which is how a gate teaches people to ignore it.
       *
       * Narrow on purpose: only `{ name }`, `{ name,` and `, name }` in an object
       * pattern are skipped. `if (!isSupabaseConfigured)` and `x && isSupabaseConfigured`
       * still fail, which is the bug this rule exists for.
       */
      const after = src.slice(m.index + name.length, m.index + name.length + 40);
      if (/^\s*[,}]/.test(after) && /[{,]\s*$/.test(before)) continue;
      problems.push(
        'CALL-1 ' +
          f +
          ':' +
          lineOf(src, m.index) +
          ' — ' +
          name +
          ' used without (). It is a function, so the condition is always ' +
          'truthy and the guard silently disappears. Write ' +
          name +
          '().',
      );
    }
  }
}

// ── report ─────────────────────────────────────────────────────────────────
console.log(`security-check: ${SRC.length} app files + ${FN}/ scanned`);
for (const n of notes) console.log(`  note  ${n}`);
if (problems.length === 0) {
  console.log('security-check: OK — no regressions');
  process.exit(0);
}
for (const p of problems) console.error(`  FAIL  ${p}`);
console.error(`\nsecurity-check: ${problems.length} problem(s)`);
process.exit(1);

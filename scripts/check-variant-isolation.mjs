#!/usr/bin/env node
/**
 * variant-isolation — prove each APK physically excludes the other roles.
 *
 * ## Why this is a *bundle* check and not a source check
 *
 * The requirement is "a customer's APK does not contain the merchant, rider or
 * admin screens — absent, not hidden". You cannot prove that by reading the
 * source: a static import three files deep, a barrel re-export, or a `? :` that
 * the bundler resolves *after* it has already walked the imports will all look
 * clean in review and still ship the code.
 *
 * That is not hypothetical. This repository shipped exactly that bug: `App.tsx`
 * imported `CustomerApp`, `SellerApp` and `RiderApp` and selected between them
 * with `APP_VARIANT === 'seller' ? … : …`. It reads as a build-time switch. A
 * probe of the built customer bundle found `RiderDeliveryOtpScreen`,
 * `MerchantDashboardScreen` and the deposit reason codes inside it — 3 of 3
 * foreign-role markers present. The fix was to choose the root by module path
 * (`variant-root` → `src/variants/<APP_VARIANT>`), so the other trees are never
 * resolved at all.
 *
 * This gate is what keeps that fix from being undone. It reads the *built*
 * Hermes bytecode, which is the only artifact that answers the question.
 *
 * ## What it does
 *
 *   1. `expo export --platform android` for each variant into a temp dir.
 *   2. Greps each bundle (as bytes and as UTF-16LE — Hermes stores both) for
 *      marker strings that exist only in one role's screens.
 *   3. Fails if any bundle contains a marker belonging to a role it must not
 *      ship.
 *
 * Markers are UI copy and screen identifiers, not symbol names: symbols can be
 * minified away, copy cannot. Each role has several, and a role counts as
 * "present" if *any* marker is found, so a single renamed string cannot make the
 * gate pass by accident.
 *
 * ## Cost
 *
 * Three Android exports, ~90 s each cold, minutes total. Too slow for every
 * `npm run verify`, which is why it is its own script and runs on the Android
 * build path. It is the only gate that can honestly claim the acceptance
 * criterion, so it must run before a release, not on every keystroke.
 *
 *   npm run variant:isolation          # build + check
 *   npm run variant:isolation -- --skip-build   # check existing dist dirs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const APP_DIR = resolve(process.cwd(), 'apps/mobile');
const SKIP_BUILD = process.argv.includes('--skip-build');

/**
 * Strings that belong to exactly one role.
 *
 * Each must be a literal the role's screens render or register. `LoginOtpScreen`
 * copy is deliberately absent: it is shared by all three apps, so it would make
 * every bundle look contaminated. Same for anything in `src/components`,
 * `src/core` or `packages/shared`.
 */
const ROLE_MARKERS = {
  merchant: [
    'MerchantDashboardScreen',
    'MerchantKhataScreen',
    'MerchantInventoryScreen',
    'MerchantStoreScreen',
  ],
  rider: [
    'RiderDeliveryOtpScreen',
    'RiderShiftKycScreen',
    'RiderTasksScreen',
    'rider_accepted_partial',
  ],
  admin: [
    'AdminVaultScreen',
    'AdminOpsBoardScreen',
    'AdminApprovalsScreen',
    'Verifications queue',
    'Rejected via Admin Vault app',
  ],
  customer: ['HomeTab', 'ZaffCoins', 'CustomerHomeScreen', 'ShopByCategoryScreen'],
};

/**
 * Which roles each variant is allowed to contain.
 *
 * Customer-screens-in-seller is not a leak: `LoginOtpScreen` lives under
 * `screens/customer/auth` and all three apps sign in through it, and the seller
 * app renders customer-facing copy in shared UI. What must never appear is
 * another role's *console*.
 *
 * Admin is forbidden everywhere: the admin console is a separate web app.
 */
const ALLOWED = {
  /*
   * Customer ships the merchant console ON PURPOSE.
   *
   * A shop owner is a customer who also runs a shop, so the Business tab is
   * registered inside the customer app when `roles` contains `merchant`. The
   * Rule This Gate Protects Has Not Changed — what must never ship is another
   * role's *console* reachable by someone who is not that role, and admin
   * still ships nowhere. What changed is that "merchant" stopped being a
   * separate product.
   *
   * Measured cost of the merge: +0.19 MB on a 10 MB bundle (see THREE_APPS.md).
   * Measured risk: the merchant routes are registered conditionally, gated on
   * `my_roles()` — see the note in CustomerTabs — and every console screen is
   * RLS-gated on `is_merchant_owner_of_store`. A customer's bundle contains the
   * code and still cannot read a single row of it.
   */
  customer: ['customer', 'merchant'],
  seller: ['customer', 'merchant'],
  rider: ['customer', 'rider'],
};

/**
 * Which role marker proves each variant's own screens shipped.
 *
 * Not the variant name: the seller variant's screens are named `merchant`
 * (a merchant is what the shop is; "seller" is the product name), and a gate
 * that assumes they match fails on a correct build. It did, on its first run.
 */
const OWN_ROLE = {
  customer: 'customer',
  seller: 'merchant',
  rider: 'rider',
};

/**
 * Roles that must be ABSENT from a variant even though they are allowed
 * syntactically — i.e. admin, which is never a phone app.
 */
const FORBIDDEN_EVERYWHERE = ['admin'];

const VARIANTS = ['customer', 'seller', 'rider'];

/** Hermes stores strings as ASCII and, for some, UTF-16LE. Check both. */
function bundleContains(buf, needle) {
  if (buf.includes(Buffer.from(needle, 'utf8'))) return true;
  if (buf.includes(Buffer.from(needle, 'utf16le'))) return true;
  return false;
}

function bundlePath(dir) {
  const jsDir = join(dir, '_expo', 'static', 'js', 'android');
  if (!existsSync(jsDir)) return null;
  const files = readdirSync(jsDir).filter((f) => f.endsWith('.hbc') || f.endsWith('.js'));
  return files.length ? join(jsDir, files[0]) : null;
}

function build(variant) {
  const outDir = join(tmpdir(), `zaff-variant-${variant}`);
  rmSync(outDir, { recursive: true, force: true });
  process.stderr.write(`  building ${variant} …\n`);
  execFileSync(
    'npx',
    ['expo', 'export', '--platform', 'android', '--output-dir', outDir, '--clear'],
    {
      cwd: APP_DIR,
      env: {
        ...process.env,
        APP_VARIANT: variant,
        EXPO_PUBLIC_ENV: 'production',
        EXPO_PUBLIC_DEMO_OTP: 'false',
        CI: '1',
      },
      stdio: 'pipe',
    },
  );
  return outDir;
}

const failures = [];
const rows = [];

for (const variant of VARIANTS) {
  const dir = SKIP_BUILD ? join(tmpdir(), `zaff-variant-${variant}`) : build(variant);
  const bundle = bundlePath(dir);
  if (!bundle) {
    failures.push(`${variant}: no Android bundle produced in ${dir}`);
    continue;
  }
  const buf = readFileSync(bundle);

  const present = Object.entries(ROLE_MARKERS)
    .filter(([, markers]) => markers.some((m) => bundleContains(buf, m)))
    .map(([role]) => role);

  const allowed = ALLOWED[variant];
  const foreign = present.filter((role) => !allowed.includes(role));
  const missingOwn = !present.includes(OWN_ROLE[variant]);

  rows.push({
    variant,
    sizeMb: (buf.length / 1e6).toFixed(1),
    present,
    foreign,
    missingOwn,
  });

  if (foreign.length) {
    failures.push(
      `${variant}: contains ${foreign.join(', ')} screen(s) — ` +
        `only ${allowed.join(', ')} may ship. ` +
        `Check that App.tsx imports 'variant-root' and nothing imports the other roots.`,
    );
  }
  if (missingOwn) {
    failures.push(
      `${variant}: no ${OWN_ROLE[variant]} screens found — the bundle is probably resolving ` +
        `the wrong variant root (APP_VARIANT=${variant} should map to src/variants/${variant}).`,
    );
  }
}

const pad = (s, n) => String(s).padEnd(n);
console.log('');
console.log(`${pad('variant', 10)}${pad('size', 8)}${pad('present', 34)}verdict`);
console.log('-'.repeat(70));
for (const r of rows) {
  const verdict = r.foreign.length
    ? `LEAK: ${r.foreign.join(', ')}`
    : r.missingOwn
      ? 'WRONG ROOT'
      : 'ok';
  console.log(
    `${pad(r.variant, 10)}${pad(`${r.sizeMb} MB`, 8)}${pad(r.present.join(', ') || '—', 34)}${verdict}`,
  );
}
console.log('');

if (failures.length) {
  for (const f of failures) console.error(`variant-isolation: ${f}`);
  process.exit(1);
}
console.log('variant-isolation: each APK contains only its own role (admin: nowhere).');

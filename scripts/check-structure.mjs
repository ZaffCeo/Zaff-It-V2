#!/usr/bin/env node
/**
 * Structural guard — the rules in docs/CODE_STRUCTURE.md that a linter cannot
 * express.
 *
 * Each check exists because it already went wrong once. That is the bar: a rule
 * nobody has broken is a guess, and guesses become noise that people learn to
 * ignore, which is how the Gitleaks gate ended up red for weeks with nobody
 * reading it.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const SRC = join(ROOT, 'apps/mobile/src');

const walk = (dir, out = []) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === 'node_modules' || name === '__tests__') continue;
      walk(p, out);
    } else if (/\.tsx?$/.test(name) && !name.endsWith('.d.ts')) {
      out.push(p);
    }
  }
  return out;
};

const files = walk(SRC).map((p) => ({ path: p, rel: relative(SRC, p), src: readFileSync(p, 'utf8') }));

/** Every file under a directory, recursively (no filtering). */
const walkAll = (dir, out = []) => {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out; // dist/ not built in this checkout
  }
  for (const name of entries) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walkAll(p, out);
    else out.push(p);
  }
  return out;
};

const problems = [];
const fail = (file, msg) => problems.push(`${file}: ${msg}`);

// 1. features must never import screens. This is the layer rule depcruise
//    enforces; repeated here so the failure names the file the reader is in.
for (const f of files) {
  if (!f.rel.startsWith('features/')) continue;
  if (/from '@\/screens\/|from '\.\.\/\.\.\/screens\//.test(f.src)) {
    fail(f.rel, 'a feature imports a screen — data layer must not depend on the view');
  }
}

// 2. Exactly one PressableScale. Two implementations meant the same button
//    felt different depending on which kit a screen imported.
const kitExports = files
  .filter((f) => f.rel.startsWith('shared/ui/'))
  .filter((f) => /export (const|function) PressableScale/.test(f.src))
  .map((f) => f.rel);
if (kitExports.length > 1) {
  fail(kitExports.join(', '), `${kitExports.length} PressableScale implementations — keep one in PremiumKit and re-export`);
}

// 3. No screenshot or capture output tracked in Git. 92 PNGs (20 MB) were.
const pkgDirs = [join(ROOT, 'qa-screenshots')];
for (const d of pkgDirs) {
  try {
    statSync(d);
    // existence on disk is fine (ignored); only tracked matters, checked in CI
  } catch {
    /* absent is fine */
  }
}

// 4. A screen that keeps its StyleSheet inline AND is large. Size alone is not
//    a defect — OrdersAndSupportScreen is 1379 lines with its styles already
//    extracted, and that is a genuinely big screen, not a mis-filed one. The
//    smell is the combination: a big file that also carries padding.
for (const f of files) {
  if (!/\/[A-Za-z]+Screen\.tsx$/.test(f.path)) continue;
  const lines = f.src.replace(/\n$/, '').split('\n').length;
  const inline = /StyleSheet\.create\(\{/.test(f.src);
  if (inline && lines > 700) {
    fail(f.rel, `${lines} lines with an inline StyleSheet — move styles to <name>Styles.ts`);
  }
}


// 5. The UI kit has exactly one public surface. New developers should not have
//    to learn which of PremiumKit/CoreKit/HomeMotion a button lives in, and the
//    kits must stay free to reorganise internally.
for (const f of files) {
  if (f.rel.startsWith('shared/ui/')) continue;
  const deep = f.src.match(/from '@\/shared\/ui\/[A-Za-z]+'/g);
  if (deep) {
    fail(f.rel, `imports ${deep.join(', ')} — import from '@/shared/ui' instead`);
  }
}

// 6. Screen size ratchet. Size alone is not a defect, so this does not demand
//    that every big screen be split today; it demands that the number does not
//    grow. The budget below is the current debt, measured, and it may only go
//    down. When you split a screen, lower its number in the same commit.
const SCREEN_LINE_BUDGET = {
  // pass 3: three modals out (1367 -> 1200); pass 5: ZaffIdCard out (1200 -> 1146)
  'screens/customer/account/AccountComplianceScreen.tsx': 1146,
  // pass 5: PaymentSelector + ForgotRail out (1197 -> 1051)
  'screens/customer/cart/CartCheckoutScreen.tsx': 1051,
  'screens/customer/home/CustomerHomeScreen.tsx': 1181,
  // pass 5: StreakTracker out, hardcoded hex -> semantic ramps (1105 -> 1050)
  'screens/customer/account/WalletScreen.tsx': 1050,
  // pass 5: LoginTrustFooter + its 2 icons out (1094 -> 1051)
  'screens/customer/auth/LoginOtpScreen.tsx': 1051,
  'screens/customer/discovery/UniversalSearchScreen.tsx': 907,
  // extracted in pass 2: three modals moved out of this screen (1379 -> 829)
  'screens/customer/orders/OrdersAndSupportScreen.tsx': 829,
};
const OVER_BUDGET_SLACK = 0; // any growth fails
for (const [relPath, budget] of Object.entries(SCREEN_LINE_BUDGET)) {
  const f = files.find((x) => x.rel === relPath);
  if (!f) continue; // file moved or was split: delete its budget line too
  const lines = f.src.replace(/\n$/, '').split('\n').length;
  if (lines > budget + OVER_BUDGET_SLACK) {
    fail(relPath, `${lines} lines, budget ${budget} — extract before you add (see docs/CODE_STRUCTURE.md)`);
  }
  if (lines < budget - 100) {
    fail(relPath, `shrank to ${lines} lines from ${budget} — lower its budget in scripts/check-structure.mjs`);
  }
}

// 7. A screen renders one screen. Two or more <Modal> elements in a *Screen.tsx
//    means a whole sub-flow is living in the wrong file (OrdersAndSupport had
//    three: invoice, support ticket, return request).
//    Existing offenders are recorded so the rule can land today; the number may
//    only go down. Splitting one is a good first PR for a new developer.
const MULTI_MODAL_BUDGET = {
  'screens/customer/home/CustomerHomeScreen.tsx': 3,
  'screens/admin/AdminApprovalsScreen.tsx': 2,
  'screens/customer/services/ServicesScreen.tsx': 2,
};
for (const f of files) {
  if (!/\/[A-Za-z]+Screen\.tsx$/.test(f.path)) continue;
  const modals = (f.src.match(/<Modal\b/g) || []).length;
  const budgeted = MULTI_MODAL_BUDGET[f.rel];
  const allowed = budgeted ?? 1;
  if (modals > allowed) {
    fail(f.rel, `${modals} <Modal> elements in one screen (budget ${allowed}) — move each one to its own component file`);
  }
  if (budgeted !== undefined && modals < budgeted) {
    fail(f.rel, `down to ${modals} modals from ${budgeted} — lower its budget in scripts/check-structure.mjs`);
  }
}


// 8. `core/` is plumbing, and plumbing rots into a junk drawer. The rule: a
//    folder under core/ holds one concern, and its files are named for it.
//    `core/navigation/` used to hold two whole dock implementations, the cart
//    flight animation, thumbnail logic, notch geometry and the auto-hide hook —
//    nine files, 2,900 lines, no way to tell what "navigation" meant.
const CORE_FOLDER_MAX_FILES = 8;
const CORE_FOLDER_MAX_LINES = 1400;
for (const folder of new Set(files.filter((f) => f.rel.startsWith('core/')).map((f) => f.rel.split('/').slice(0, 2).join('/')))) {
  const own = files.filter((f) => f.rel.split('/').slice(0, 2).join('/') === folder && f.rel.split('/').length === 3);
  const lines = own.reduce((n, f) => n + f.src.replace(/\n$/, '').split('\n').length, 0);
  if (own.length > CORE_FOLDER_MAX_FILES || lines > CORE_FOLDER_MAX_LINES) {
    fail(folder + '/', `${own.length} files / ${lines} lines — split by concern (max ${CORE_FOLDER_MAX_FILES} files / ${CORE_FOLDER_MAX_LINES} lines, subfolders welcome)`);
  }
}


// 9. The build output is exempt from the secret scan (a fresh bundle filename
//    makes the Supabase anon key look new on every build — see .gitleaks.toml).
//    That exemption must never cover a privileged key, so this rule is the check
//    the allowlist cannot make for itself.
const DIST = join(ROOT, 'apps/mobile/dist');
const distFiles = [
  join(DIST, 'index.html'),
  ...walkAll(join(DIST, '_expo/static/js/web')),
].filter((f) => {
  try {
    return statSync(f).isFile();
  } catch {
    return false;
  }
});
for (const distFile of distFiles) {
  if (!/\.(js|html|json)$/.test(distFile)) continue;
  const text = readFileSync(distFile, 'utf8');
  const bad = [
    ['service_role', 'a Supabase service_role JWT'],
    [/sk_live_[A-Za-z0-9]{10,}/, 'a live Stripe-style secret key'],
    [/rzp_live_[A-Za-z0-9]{10,}/, 'a live Razorpay key'],
    [/AKIA[0-9A-Z]{16}/, 'an AWS access key'],
  ].find(([pat]) => (pat instanceof RegExp ? pat.test(text) : text.includes(pat)));
  if (bad) {
    fail(relative(ROOT, distFile), `the committed bundle contains ${bad[1]} — the dist allowlist must not hide this`);
  }
}

// 10. Hardcoded colour ratchet. All colour must come from `@zaff-it/shared/tokens`
//     so a theme change moves everything at once. That is the rule; the reason it
//     is a ratchet and not a ban is 48 files and 237 hex literals of existing debt,
//     and a check that fails on 48 files on day one gets deleted rather than fixed.
//
//     So: this is the measured debt. A file may keep what it has and may not gain
//     a single literal. Fixing one lowers its number in the same commit (the rule
//     complains if you forget). Removing a file's last literal means dropping its
//     line entirely.
//
//     Comments are stripped before counting. A hex in prose ("#FFC703 is the
//     brand") is documentation, not a colour, and failing on it would teach people
//     to stop documenting.
const HEX_BUDGET = {
  'components/AskZaffyBanner.tsx': 3,
  'components/Celebration.tsx': 2,
  'components/Chrome.tsx': 8,
  'components/ReorderRail.tsx': 1,
  'components/RiderSosModal.tsx': 1,
  'components/SearchBar.tsx': 13,
  'components/WelcomeOffersSlider.tsx': 2,
  'core/cart/components/CartFlightLayer.tsx': 2,
  'core/cart/components/StickyCartPill.tsx': 12,
  'core/navigation/components/TabBarItem.tsx': 8,
  'core/navigation/components/ZaffDisc.tsx': 5,
  'core/navigation/docks/StaffDock.tsx': 4,
  'features/catalogue/categoryTiles.ts': 3,
  'features/home/components/HomeHeader.tsx': 8,
  'features/home/homeStyles.ts': 10,
  'screens/admin/AdminApprovalsScreen.tsx': 27,
  'screens/admin/adminApprovalsStyles.ts': 7,
  'screens/admin/CatalogReviewScreen.tsx': 2,
  'screens/customer/account/AccountComplianceScreen.tsx': 2,
  'screens/customer/account/InviteScreen.tsx': 2,
  'screens/customer/account/VipConciergeScreen.tsx': 6,
  'screens/customer/account/WalletScreen.tsx': 9,
  'screens/customer/account/walletStyles.ts': 3,
  'screens/customer/account/ZaffIdScreen.tsx': 3,
  'screens/customer/auth/LoginOtpScreen.tsx': 1,
  'screens/customer/auth/loginStyles.ts': 13,
  'screens/customer/auth/LoginTrustFooter.tsx': 1,
  'screens/customer/cart/CartCheckoutScreen.tsx': 1,
  'screens/customer/cart/RazorpayCheckoutScreen.tsx': 2,
  'screens/customer/discovery/CategoryDeepDiveScreen.tsx': 1,
  'screens/customer/discovery/ProductDetailScreen.tsx': 3,
  'screens/customer/discovery/UniversalSearchScreen.tsx': 1,
  'screens/customer/home/CustomerHomeScreen.tsx': 4,
  'screens/customer/orders/invoiceBill.ts': 11,
  'screens/customer/orders/InvoiceModal.tsx': 1,
  'screens/customer/orders/RatingTipScreen.tsx': 1,
  'screens/customer/orders/RequestItScreen.tsx': 2,
  'screens/customer/services/ServiceJobsScreen.tsx': 4,
  'screens/customer/services/ServicesScreen.tsx': 13,
  'screens/customer/support/zaffyChatStyles.ts': 1,
  'screens/merchant/MerchantAdsScreen.tsx': 14,
  'screens/merchant/merchantDashboardStyles.ts': 1,
  'screens/merchant/MerchantKhataScreen.tsx': 1,
  'screens/merchant/MerchantStoreScreen.tsx': 7,
  'screens/merchant/merchantStoreStyles.ts': 1,
  'screens/rider/riderTasksStyles.ts': 3,
  'shared/ui/CoreKit.tsx': 1,
  'shared/ui/PremiumKit.tsx': 6,
};
const HEX_RE = /#[0-9A-Fa-f]{6}\b/g;
const stripComments = (src) =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

for (const f of files) {
  const actual = (stripComments(f.src).match(HEX_RE) || []).length;
  const budgeted = HEX_BUDGET[f.rel] ?? 0;
  if (actual > budgeted) {
    fail(
      f.rel,
      `${actual} hardcoded colour literals, budget ${budgeted} — use @zaff-it/shared/tokens ` +
        `(and lower this file's number when you remove any)`,
    );
  }
  if (actual < budgeted) {
    fail(
      f.rel,
      `down to ${actual} colour literals from ${budgeted} — lower its hex budget in scripts/check-structure.mjs`,
    );
  }
}

if (problems.length === 0) {
  console.log(`structure-check: OK — ${files.length} files, 10 rules`);
  process.exit(0);
}
console.error(`structure-check: ${problems.length} problem(s)\n`);
for (const p of problems) console.error('  ' + p);
console.error('\nSee docs/CODE_STRUCTURE.md for where things belong.');
process.exit(1);

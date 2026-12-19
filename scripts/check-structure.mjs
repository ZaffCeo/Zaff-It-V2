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
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT_OF_REPO = process.cwd();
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

const files = walk(SRC).map((p) => ({
  path: p,
  rel: relative(SRC, p),
  src: readFileSync(p, 'utf8'),
}));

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
  fail(
    kitExports.join(', '),
    `${kitExports.length} PressableScale implementations — keep one in PremiumKit and re-export`,
  );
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
  // pass 15: persona cards -> PersonaWorkspace (1146 -> 971)
  // pass 27: merchant-recruit banner extracted (971 -> 953)
  // round 43: identity hero, ZaffID row and partner section extracted; the
  // services strip, the duplicate sign-in banner and the persona cards removed
  // (951 -> 767). Budget set to the measured value: the growth ratchet is slack 0.
  // round 61: 767 -> 776, re-wrapped by the Prettier sweep. Not one token changed
  // (proven by comparing stripped token streams before/after), but Prettier breaks
  // JSX attributes onto their own lines, so a 100-column screen gains lines. The
  // ratchet tracks lines as a proxy for "how much is in this file"; a formatting
  // pass that adds no code still has to be recorded, or the next real growth hides
  // behind the same number.
  'screens/customer/account/AccountComplianceScreen.tsx': 776,
  // pass 5: PaymentSelector + ForgotRail out (1197 -> 1051)
  // round 63: 1051 -> 950. The order-submit flow (quote request, PRICE_CHANGED
  // handling, Razorpay hand-off) moved to `placeOrderFlow.ts` and the refused-
  // charge notice to `PriceChangeNotice.tsx` — the screen is layout again.
  'screens/customer/cart/CartCheckoutScreen.tsx': 950, // line budget (pre-existing debt, never grow)
  // pass 6: ParchiSheet modal out (1181 -> 918)
  // pass 14: CartPreviewSheet + ReplaceBasketModal out (918 -> 790)
  // round 62: 791 -> 803. The catalogue read gained a load watchdog (a request
  // that never settles on 3G used to leave the "Trending now" skeleton shimmering
  // forever) and the skeleton is now suppressed once the shelf has rows. Twelve
  // lines of behaviour, no formatting churn — the next growth still has to
  // extract, which is what keeps this number meaningful.
  // round 63: 803 -> 804. One prop: `onOpenDetail`, which the feed's deal,
  // restock, collection and featured shapes need to open a product. The blocks
  // themselves live in `features/home/components/FeedStyleSlots.tsx`; this is the
  // single line that hands them the screen's navigate call.
  'screens/customer/home/CustomerHomeScreen.tsx': 808, // 2026-11-26 +4: analytics — import, add_to_cart tap, view_item tap, and the wrapper call's line break. The screen is the next extraction target; this is instrumenting what is already there, not adding UI.

  // pass 5: StreakTracker out, hardcoded hex -> semantic ramps (1105 -> 1050)
  // pass 16: four booster-mission cards -> BoosterMissions.tsx (1050 -> 1011 cap)
  // round 61: 1011 -> 1051, Prettier re-wrap (same tokens; see the note above).
  'screens/customer/account/WalletScreen.tsx': 1046,
  // pass 5: LoginTrustFooter + its 2 icons out (1094 -> 1051)
  // round 61: 1051 -> 1111, Prettier re-wrap (same tokens; see the note above).
  // 1111 -> 1117: the OTP boxes' screen-reader labels now go through
  // `translateTemplate`, which costs one import and one hook in a file that has
  // none to spare. Extraction is still the rule; this records the 6 lines.
  'screens/customer/auth/LoginOtpScreen.tsx': 954,

  // A2: 859 -> 790; card + filter strip extracted to real files, paging added
  // inside the reclaimed room. round 61: 790 -> 824, Prettier re-wrap.
  // 824 → 812: the replace-basket modal moved to BasketReplaceDialog (same markup was
  // written twice); the a11y labels it needed are dictionary keys, not literals.
  // 812 -> 817: same batch (result counts and the search a11y labels).
  'screens/customer/discovery/UniversalSearchScreen.tsx': 821, // 2026-11-26 +4: analytics import + trackSearch call, so a zero-result query is recorded instead of lost.

  // extracted in pass 2: three modals moved out of this screen (1379 -> 829)
  'screens/customer/orders/OrdersAndSupportScreen.tsx': 660, // paging to useOrderPaging/PagingFooter, card to OrderCard, order types to orderStatus
};
const OVER_BUDGET_SLACK = 0; // any growth fails
for (const [relPath, budget] of Object.entries(SCREEN_LINE_BUDGET)) {
  const f = files.find((x) => x.rel === relPath);
  if (!f) continue; // file moved or was split: delete its budget line too
  const lines = f.src.replace(/\n$/, '').split('\n').length;
  if (lines > budget + OVER_BUDGET_SLACK) {
    fail(
      relPath,
      `${lines} lines, budget ${budget} — extract before you add (see docs/CODE_STRUCTURE.md)`,
    );
  }
  if (lines < budget - 100) {
    fail(
      relPath,
      `shrank to ${lines} lines from ${budget} — lower its budget in scripts/check-structure.mjs`,
    );
  }
}

// 7. A screen renders one screen. Two or more <Modal> elements in a *Screen.tsx
//    means a whole sub-flow is living in the wrong file (OrdersAndSupport had
//    three: invoice, support ticket, return request).
//    Existing offenders are recorded so the rule can land today; the number may
//    only go down. Splitting one is a good first PR for a new developer.
const MULTI_MODAL_BUDGET = {
  // pass 14: PostJobModal + ProviderApplyModal extracted (2 -> 0), and
  // CartPreviewSheet + ReplaceBasketModal out of CustomerHomeScreen (2 -> 0).
  // pass 25: AddAddressModal out of AddressBookScreen (1 -> 0, so 0 is the cap now).
  'screens/customer/account/AddressBookScreen.tsx': 0,
};
for (const f of files) {
  if (!/\/[A-Za-z]+Screen\.tsx$/.test(f.path)) continue;
  const modals = (f.src.match(/<Modal\b/g) || []).length;
  const budgeted = MULTI_MODAL_BUDGET[f.rel];
  const allowed = budgeted ?? 1;
  if (modals > allowed) {
    fail(
      f.rel,
      `${modals} <Modal> elements in one screen (budget ${allowed}) — move each one to its own component file`,
    );
  }
  if (budgeted !== undefined && modals < budgeted) {
    fail(
      f.rel,
      `down to ${modals} modals from ${budgeted} — lower its budget in scripts/check-structure.mjs`,
    );
  }
}

// 8. `core/` is plumbing, and plumbing rots into a junk drawer. The rule: a
//    folder under core/ holds one concern, and its files are named for it.
//    `core/navigation/` used to hold two whole dock implementations, the cart
//    flight animation, thumbnail logic, notch geometry and the auto-hide hook —
//    nine files, 2,900 lines, no way to tell what "navigation" meant.
const CORE_FOLDER_MAX_FILES = 8;
const CORE_FOLDER_MAX_LINES = 1400;
for (const folder of new Set(
  files.filter((f) => f.rel.startsWith('core/')).map((f) => f.rel.split('/').slice(0, 2).join('/')),
)) {
  const own = files.filter(
    (f) => f.rel.split('/').slice(0, 2).join('/') === folder && f.rel.split('/').length === 3,
  );
  const lines = own.reduce((n, f) => n + f.src.replace(/\n$/, '').split('\n').length, 0);
  if (own.length > CORE_FOLDER_MAX_FILES || lines > CORE_FOLDER_MAX_LINES) {
    fail(
      folder + '/',
      `${own.length} files / ${lines} lines — split by concern (max ${CORE_FOLDER_MAX_FILES} files / ${CORE_FOLDER_MAX_LINES} lines, subfolders welcome)`,
    );
  }
}

// 9. The build output is exempt from the secret scan (a fresh bundle filename
//    makes the Supabase anon key look new on every build — see .gitleaks.toml).
//    That exemption must never cover a privileged key, so this rule is the check
//    the allowlist cannot make for itself.
const DIST = join(ROOT, 'apps/mobile/dist');
const distFiles = [join(DIST, 'index.html'), ...walkAll(join(DIST, '_expo/static/js/web'))].filter(
  (f) => {
    try {
      return statSync(f).isFile();
    } catch {
      return false;
    }
  },
);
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
    fail(
      relative(ROOT, distFile),
      `the committed bundle contains ${bad[1]} — the dist allowlist must not hide this`,
    );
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
  'components/Celebration.tsx': 2,
  'components/Chrome.tsx': 8,
  'components/ReorderRail.tsx': 1,
  'components/RiderSosModal.tsx': 1,
  'components/WelcomeOffersSlider.tsx': 2,
  'core/cart/components/CartFlightLayer.tsx': 2,
  'core/cart/components/StickyCartPill.tsx': 0, // round 64: the approved palette moved to dockTheme.ts
  /*
   * The sticky pill's palette: three literals, all from the approved brief and all
   * in the one file that also declares the metrics they were approved with.
   *
   *   #121416  the capsule (near-black, cooler than the dock's espresso)
   *   #191D21  the capsule's top edge — four points of fall, so it reads as an
   *            object rather than a hole cut in the screen
   *   #FFC703  the CTA gold, per the brief
   *
   * Everything else in the pill — the rim metal, the pearl thumbnail ring, the
   * verified green, the blocked red, white ink — comes from `dockTheme` or is an
   * `rgba()` of the shell's own ink. Budget 3 so a fourth colour has to be argued
   * for rather than typed.
   */
  'core/cart/pill/pillTheme.ts': 2,
  /*
   * The smart search system's palette, in one file per surface.
   *
   * These are the only four files in the app allowed to name a colour outside
   * `@zaff-it/shared/tokens`, and they do it for one reason: the aurora is a
   * *gradient*, and a gradient stop is not a token — it is a position on a ramp
   * (`#C4B5FD` → `#7DD3FC` → `#FDA4AF`) that only means anything next to its
   * neighbours. Splitting those three into tokens would put a lavender and a rose
   * in a brand palette they are not part of.
   *
   *   features/search/searchTheme.ts     the capsule, the pills, the panel
   *   features/home/…/askZaffyTheme.ts   the same aurora, one card
   *   features/search/components/ZaffyMark.tsx  the mark's two fills
   *   features/search/components/FilterPill.tsx the pill's two white overlays
   *
   * Every component file that draws them is at zero: the palettes live in these
   * four and nowhere else, which is why `components/SearchBar.tsx` went 13 → gone.
   */
  // 11 → 8: the three gold rim stops left with the rim itself (2026-12-09). What
  // remains is one shadow tint, the ink trio, two pill stops, their glow, and the
  // badge ink.
  'features/search/searchTheme.ts': 8,
  /*
   * 9 → 13 (2026-11-26): the founder's multi-language banner reference replaced the
   * charcoal card, and its palette is three gradient stops (lavender → mint → cream)
   * plus the indigo action sampled from the reference (`#312DC0`) and the violet it
   * casts. Same rule as the search palette: a wash and a sampled action are not
   * brand tokens, and splitting a three-stop gradient across three token names
   * would put a mint in the brand palette it does not belong to.
   */
  'features/home/components/ask-zaffy/askZaffyTheme.ts': 13,
  /*
   * 16 literals, all in the Infinity-Z slider's `InfinitySplitLoopSlider.theme.ts` —
   * the founder's own slider artwork, named rather than scattered.
   *
   * Same argument as `dockTheme.ts` below: these are *specification* values. The
   * designer drew a near-black capsule (`#181A20`), a three-stop brushed-gold ramp
   * (`#FFE270 → #F5A623 → #B87914`), a warm-white prompt ink and exactly one mint
   * (`#22C55E`) that means *paid*. They are not brand tokens and must not be
   * rounded toward `WARM.*`: a gold gradient read against cream is a different
   * object from the same gold on the dark hero, and this slider only has the dark
   * one. The budget is the whole set in one file, so a second copy of the gold
   * cannot appear anywhere else without failing here — before the ratchet the
   * ramp was typed into three of the design's five files.
   */
  'features/checkout/components/InfinitySplitLoopSlider/InfinitySplitLoopSlider.theme.ts': 13,
  /*
   * 6 literals, all in `features/launch/launchSplash.theme.ts` — the founder's
   * splash artwork's own palette, sampled from the file rather than invented: the
   * ring's green-to-gold hairline, the fill's green tail and gold head, the paper
   * cream the art is printed on, and the olive ink of its word.
   *
   * Same argument as the slider's ramp below: the bar is *drawn on top of a
   * picture*, and a bar built from brand tokens is one that is almost the
   * picture's colour, which reads as a mistake. Nothing else in the app may use
   * these, which is what the budget enforces.
   */
  'features/launch/launchSplash.theme.ts': 7,
  'features/search/components/ZaffyMark.tsx': 2,
  'features/search/components/FilterPill.tsx': 3,
  /*
   * The home header's two palettes. Eleven literals per scheme, and every one is
   * either a *wash* or a surface the app has no token for yet: the champagne
   * ambient ramp, the warm glow, the frost, the hairline, the two speed-badge inks,
   * the amber warning ink and the two dropdown cards (`#FFFFFF` / `#1E1A14` — solid,
   * because there is no blur engine to frost them with). A gradient stop is a
   * position on a ramp, not a brand token: the champagne only works because it cools
   * toward the page. Same reasoning as the aurora above.
   */
  'features/home/components/header/headerTheme.ts': 11,
  'core/navigation/components/TabBarItem.tsx': 0, // round 64: ditto
  'core/navigation/components/ZaffDisc.tsx': 0, // round 64: ditto
  /*
   * 16 literals, all in `dockTheme.ts` — the approved dock/pill palette as a
   * single set (three gold rim stops, three 3D gold stops, the pearl trio, the
   * espresso trio, the inks, the badge red and the free-delivery green).
   *
   * These are *specification* values, not theme values: they were approved as a
   * set and their job is to look identical on cream, on the dark hero and in the
   * pill between them. The budget exists so that one set of them is all the app
   * is allowed — before this the same three golds were typed into four files and
   * drifting by one hex was undetectable.
   *
   * 19 → 16: the sticky pill was the last user of `GOLD_SOLID`, `ESPRESSO_TOP`
   * and `ESPRESSO_RAISED`. The pill now carries the brief's own near-black and
   * gold in `core/cart/pill/pillTheme.ts`, so those three espresso/cold-gold
   * shades were deleted rather than left as a second palette to choose from.
   */
  'core/navigation/docks/dockTheme.ts': 7,
  'core/navigation/docks/StaffDock.tsx': 2,
  'features/catalogue/categoryTiles.ts': 3,
  'features/home/components/HomeHeader.tsx': 0, // the store card's status colours moved to STATUS_COLORS // Zaff Fresh + Makrana cards moved out; see docs
  /*
   * 1 literal: `HERO_INK.base` — white type on a photograph. This is the one
   * colour in the app that cannot be a token, because the background is an image
   * and white is the only ink that survives an arbitrary photograph. It is named
   * and commented at its declaration; the budget exists so a second one has to be
   * argued for rather than added.
   */
  'screens/customer/explore/exploreHubStyles.ts': 1,
  'features/home/homeStyles.ts': 1, // pass 13: 69 dead style keys removed (10 -> 1 literal)
  'screens/admin/AdminApprovalsScreen.tsx': 24,
  'screens/admin/adminApprovalsStyles.ts': 4,
  'screens/admin/CatalogReviewScreen.tsx': 2,
  'screens/customer/account/AccountComplianceScreen.tsx': 1, // round 43: the hero's literal moved out with IdentityHero
  'screens/customer/account/InviteScreen.tsx': 2,
  'screens/customer/account/VipConciergeScreen.tsx': 6,
  'screens/customer/account/WalletScreen.tsx': 7,
  'screens/customer/account/walletStyles.ts': 3,
  // round 44: ZaffIdScreen's last literal moved into zaffIdTheme.ts — a zero-
  // literal file drops its line entirely (see the rule's comment above).
  'screens/customer/auth/LoginOtpScreen.tsx': 0,
  'screens/customer/auth/loginStyles.ts': 11, // pass 13: 13 dead demo-OTP/channel keys removed
  'screens/customer/auth/LoginTrustFooter.tsx': 1,
  'screens/customer/cart/CartCheckoutScreen.tsx': 0,
  // payment-engine pass: the two raw hex literals moved into the shared tokens
  // (verify call + native handler); 2 -> 0.
  'screens/customer/cart/RazorpayCheckoutScreen.tsx': 0,
  'screens/customer/discovery/CategoryDeepDiveScreen.tsx': 0, // pass 38: street redesign is token-only (1 -> 0)
  /*
   * 3 -> 0: the PDP's hero chip, cart pill and stock colours became tokens when
   * the page was rebuilt (round 51) — the last three literals were `#E11D48` for
   * a liked heart, the gold CTA and a stock red, and all three now come from
   * WARM / SEMANTIC. Zero, so the next literal has to be argued for.
   */
  'screens/customer/discovery/ProductDetailScreen.tsx': 0,
  'screens/customer/discovery/UniversalSearchScreen.tsx': 0, // A2: the card's one literal moved out with the card, and it became SEMANTIC.danger
  'screens/customer/orders/invoiceBill.ts': 11,
  'screens/customer/orders/InvoiceModal.tsx': 1,
  'screens/customer/orders/RatingTipScreen.tsx': 1,
  'screens/customer/orders/RequestItScreen.tsx': 2,
  'screens/customer/services/ServiceJobsScreen.tsx': 2,
  // pass 14: modal markup (and its literals) moved to PostJobModal/ProviderApplyModal
  'screens/customer/services/ServicesScreen.tsx': 6,
  'screens/customer/services/PostJobModal.tsx': 4,
  'screens/customer/services/ProviderApplyModal.tsx': 3,
  'screens/customer/support/zaffyChatStyles.ts': 1,
  'screens/merchant/MerchantAdsScreen.tsx': 14,
  'screens/merchant/merchantDashboardStyles.ts': 1,
  'screens/merchant/MerchantKhataScreen.tsx': 1,
  'screens/merchant/MerchantStoreScreen.tsx': 7,
  'screens/merchant/merchantStoreStyles.ts': 1,
  'screens/rider/riderTasksStyles.ts': 3,
  'shared/ui/CoreKit.tsx': 1,
  'shared/ui/PremiumKit.tsx': 5,
  /*
   * 0 -> 9: the four UPI marks' own colours (Paytm, Google Pay, PhonePe's purple, and BHIM's
   * green + orange) plus the four wallet tints. `theme:check` wants them in a *Theme.ts file,
   * and they are (upiMarksTheme.ts) — but a brand colour must not come from our palette, so
   * these literals are budgeted here and nowhere else. Lower this number whenever a mark's
   * colour stops being a literal; do not raise it for anything that is not a third-party brand.
   */
  'screens/customer/cart/upiMarksTheme.ts': 9,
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

// 11. Untranslated-copy ratchet. 396 customer-facing strings across 60 files are
//     still hardcoded English. A rule that demanded they all be translated today
//     would fail every PR and get deleted, so — same shape as rule 10 — this pins
//     the measured debt: a file may keep its count and may not gain one.
//
//     Fixing strings lowers the number in the same commit. Translating a file
//     completely removes its line. Run `node scripts/i18n-audit.mjs --file <x>` to
//     see what a file owes.
//
//     The audit is heuristic by design and over-reports slightly (an English-only
//     legal line counts too). Over-reporting is the safe direction: under-reporting
//     is how a Hindi screen ships with English buttons.
const I18N_BUDGET = {
  /*
   * Admin tab titles are English on purpose, including this one.
   *
   * "COD Vault" was already here unflagged before the audit could see data-shaped
   * copy; adding a sibling tab raised the count by one rather than by design. The
   * admin surface is internal — its operators read English — and translating
   * "Coin Vault" into four languages would be translation debt for an audience of
   * one. The budget records that decision as a number so it cannot creep.
   */
  'variants/web/index.tsx': 1,
  /*
   * Admin screens are English-only by the same decision as the tab titles above.
   * AdminOpsBoardScreen (20) and AdminApprovalsScreen (11) already carry their
   * counts; this is the third admin surface and it does what they do.
   */
  // 4: the "Record funding" a11y label joins the heading and two body strings.
  'screens/admin/AdminCoinVaultScreen.tsx': 4,
  // Same decision: admin surface, English by design. See the note above.
  // 7: the "Create campaign draft" a11y label joins six visible strings.
  'features/zaffcoin/components/CampaignComposer.tsx': 7,
  /*
   * PASS 15 — why so many numbers moved up at once.
   *
   * The audit used to only see copy written inline in JSX (`<Text>Post a job</Text>`).
   * Copy declared as data (`{ title: 'Admin Control Tower' }`) was invisible, so
   * moving strings out of JSX silently *lowered* the count while the debt stayed
   * put — PersonaWorkspace measured 0 with nine hardcoded strings in it.
   *
   * The audit now also counts copy-bearing object fields. That is a wider ruler,
   * not new debt: every raised number was checked by hand against the file and
   * the strings are real UI text (status labels, category hints, SOS options).
   * The total went 396 -> 510 for the same reason. From here the ratchet means
   * what it always meant. */
  'components/Celebration.tsx': 1,
  'components/EdgeStates.tsx': 4,
  'components/ReorderRail.tsx': 2,
  'components/RiderSosModal.tsx': 13,
  'components/StateViews.tsx': 1,
  'features/admin/components/RejectReasonDialog.tsx': 4,
  'features/catalogue/components/CategoryGrid.tsx': 1,
  'features/home/components/HomeHeader.tsx': 1, // assurance strip's three claims now come from the dictionary (2 -> 1)
  'screens/admin/AdminApprovalsScreen.tsx': 11,
  'screens/admin/AdminMerchantsScreen.tsx': 2,
  'screens/admin/AdminOpsBoardScreen.tsx': 20,
  'screens/admin/CatalogReviewScreen.tsx': 2,
  'screens/customer/account/AccountComplianceScreen.tsx': 2, // round 43: services strip + passkey copy removed/translated
  'screens/customer/account/MerchantRecruitBanner.tsx': 2,
  // round 43: PersonaWorkspace merged into PartnerSection (see i18n-audit-coverage test)
  'screens/customer/account/PartnerSection.tsx': 0,
  // pass 16: mission copy is a data list inside the screen now, and the wider
  // audit sees it — these four were always hardcoded, just never counted.
  'screens/customer/account/WalletScreen.tsx': 4,
  'screens/customer/account/AddressBookScreen.tsx': 2, // pass 25: 11 -> 2 for the list
  'screens/customer/account/AddAddressModal.tsx': 0, // round 156: 9 -> 0; the form speaks all four languages
  'screens/customer/account/InviteScreen.tsx': 9,
  'screens/customer/account/NameEditorModal.tsx': 2,
  'screens/customer/account/NotificationCenterScreen.tsx': 2,
  'screens/customer/account/ProScreen.tsx': 5,
  'screens/customer/account/StreakTracker.tsx': 1,
  'screens/customer/account/VipConciergeScreen.tsx': 0, // pass 24: 16 -> 0
  'screens/customer/account/ZaffIdScreen.tsx': 0, // pass 32: all copy in i18n
  'screens/customer/auth/LoginOtpScreen.tsx': 1, // round 155: 8 -> 1; the last one is the brand lockup "ZaffmIND Technology"
  'screens/customer/auth/LoginHero.tsx': 3,
  'screens/customer/auth/LoginTrustFooter.tsx': 1,
  'screens/customer/auth/SplashAndOnboardingScreen.tsx': 1,
  'screens/customer/cart/CartCheckoutScreen.tsx': 2, // 3 -> 2: the coins checkbox copy left with the toggle
  'screens/customer/cart/PromoCodeCard.tsx': 4,
  // 7 → 1: the whole payment surface took a dictionary; the 1 left is the
  // `postMessage` diagnostic ('Checkout failed to start: '), which no customer sees.
  'screens/customer/cart/RazorpayCheckoutScreen.tsx': 1,
  'screens/customer/discovery/CategoryDeepDiveScreen.tsx': 2,
  'screens/customer/discovery/ProductDetailScreen.tsx': 1, // pass 21: 18 -> 1 (the 1 is the demo FALLBACK_PRODUCT description)
  // 5 → 2: the replace-basket modal became BasketReplaceDialog, and its two scrim/card
  // names are dictionary keys rather than literals.
  'screens/customer/discovery/StoreDetailScreen.tsx': 2,
  // 9 → 6: the modal's Cancel/Replace labels are now the shared dialog's props, and the
  // scrim/card names are dictionary keys (a11yClearRecents, a11ySearchAgain, a11yDismiss…).
  'screens/customer/discovery/UniversalSearchScreen.tsx': 6,
  'screens/customer/home/CustomerHomeScreen.tsx': 0,
  'screens/customer/home/ParchiSheet.tsx': 6,
  'screens/customer/merchant/MerchantRegistrationScreen.tsx': 2,
  'screens/customer/orders/InvoiceModal.tsx': 8,
  'screens/customer/orders/OrderTrackingScreen.tsx': 9,
  'screens/customer/orders/OrdersAndSupportScreen.tsx': 3, // card copy moved to OrderCard.tsx, which carries the rest
  'screens/customer/orders/RequestItScreen.tsx': 6, // R60: the backend-named offline string became OFFLINE_MESSAGE, which is translated once for the whole app
  'screens/customer/orders/ReturnRequestModal.tsx': 4,
  'screens/customer/orders/SupportTicketModal.tsx': 9,
  // 5 → 0: the bill's own labels go through the injected translator now, and the
  // text bill says the same words as the HTML one instead of 'Handling'/'Discount'.
  'screens/customer/orders/invoiceBill.ts': 0,
  'screens/customer/services/LaundryScreen.tsx': 0, // pass 22: 12 -> 0
  'screens/customer/services/MedicineScreen.tsx': 0, // pass 19: 21 strings -> medicine* keys
  'screens/customer/services/ServiceJobsScreen.tsx': 5,
  // pass 14: the two modal forms moved to PostJobModal/ProviderApplyModal, and
  // their untranslated strings moved with them (19 -> 10 + 5 + 4).
  'screens/customer/services/ServicesScreen.tsx': 4, // pass 20: 20 -> 4
  'screens/customer/home/CartPreviewSheet.tsx': 1,
  'screens/customer/services/PostJobModal.tsx': 5,
  'screens/customer/services/ProviderApplyModal.tsx': 4,
  'screens/customer/support/ZaffyChatScreen.tsx': 10,
  'shared/ui/CoreKit.tsx': 2,
  'core/auth/emailOtpErrors.ts': 4,
  'features/catalogue/categoryMeta.ts': 1, // pass 27: 16 -> 1 (titleKey fallbacks are not debt; the 1 is the dormant Request-It tile)
  'features/customer/hooks/useOrderReturn.ts': 5,
  'features/home/homeData.ts': 4,
  'screens/customer/account/ZaffIdCard.tsx': 0, // pass 32: status pills + copy now translated
  'screens/customer/account/walletRewards.ts': 11,
  // Extracted from WalletScreen, which is itself at 11 (walletRewards) — the
  // passbook copy has always been English-literal; extracting it did not add debt,
  // it moved it somewhere it can be counted. Translating the wallet is one pass.
  // Budget 2: the empty-state copy plus the retry label (an a11y label, which the
  // audit only counts, not renders).
  'screens/customer/account/PassbookList.tsx': 2,
  // Two sentences at the end of a list. The paging footer is the next thing to
  // translate with the orders screen it belongs to (currently 7 there).
  'screens/customer/orders/PagingFooter.tsx': 2,
  'screens/customer/orders/orderStatus.ts': 1, // status pill labels (DELIVERED/CANCELLED) — read as badges, Hinglish keeps them
  'screens/customer/orders/OrderCard.tsx': 3, // item/payment/return labels; the order card's dictionary pass is with the screen's
  /*
   * 0 -> 3: wallet brand names on the payment page. These are payment instruments, not
   * copy — a translated wallet name would name a different instrument. Everything the
   * customer *reads as instruction* on that page goes through `line(t, ...)`.
   */
  'screens/customer/cart/PaymentMethodsPage.tsx': 3,
};
try {
  const audit = JSON.parse(
    execFileSync('node', ['scripts/i18n-audit.mjs', '--json'], {
      cwd: ROOT_OF_REPO,
      encoding: 'utf8',
    }),
  );
  for (const [rel, actual] of Object.entries(audit.files)) {
    const budgeted = I18N_BUDGET[rel] ?? 0;
    if (actual > budgeted) {
      fail(
        rel,
        `${actual} untranslated customer strings, budget ${budgeted} — add them to i18n ` +
          `(and lower this file's number when you translate any)`,
      );
    }
    if (actual < budgeted) {
      fail(rel, `down to ${actual} untranslated strings from ${budgeted} — lower its i18n budget`);
    }
  }
} catch (e) {
  fail('scripts/i18n-audit.mjs', `the i18n audit could not run: ${String(e).slice(0, 120)}`);
}

// 12. Dead style keys. A `*Styles.ts` module is a static object, so nothing
//     type-checks its keys against usage: a key whose component was deleted or
//     renamed stays behind forever, and tsc is happy because the object is still
//     valid. Pass 13 found **95** of them (69 in homeStyles alone, plus a whole
//     block of `demoBand`/`channelChip` rules left over from the demo-OTP screen
//     that was deleted in CRIT-1). That is 500+ lines of CSS-shaped junk that
//     every reader has to skim past to find the six rules they came for.
//
//     The check is per module: collect the module's own keys, then see which are
//     referenced by the files that import it. Names are matched as whole words in
//     the importer's source, because styles are used as `styles.foo` and also
//     spread (`[styles.a, cond && styles.b]`), so a narrower pattern would produce
//     false positives. A key only ever used inside its own module is dead.
//
//     Files whose styles are consumed dynamically (`styles[name]`) are exempt and
//     listed below — there is no way to see that usage statically, and pretending
//     otherwise would teach people to ignore this rule.
const STYLE_KEYS_DYNAMIC = new Set([]);
for (const f of files) {
  if (!/Styles\.ts$/.test(f.rel)) continue;
  if (STYLE_KEYS_DYNAMIC.has(f.rel)) continue;
  /* Keys of the exported StyleSheet object, i.e. two-space-indented entries. */
  const keys = [...f.src.matchAll(/^ {2}([A-Za-z][A-Za-z0-9_]*):\s*\{/gm)].map((m) => m[1]);
  if (keys.length === 0) continue;

  /* Every other file that mentions this module by name. */
  const stem = f.rel.split('/').pop().replace(/\.ts$/, '');
  const importers = files.filter(
    (x) => x.rel !== f.rel && new RegExp(`from '[^']*${stem}'`).test(x.src),
  );
  const usage = importers.map((x) => x.src).join('\n');
  if (usage.length === 0) continue; // imported nowhere: rule 13's problem, not this one

  const dead = keys.filter((k) => !new RegExp(`\\b${k}\\b`).test(usage));
  if (dead.length > 0) {
    fail(
      f.rel,
      `${dead.length} dead style key(s) — no importer mentions them: ${dead.slice(0, 8).join(', ')}` +
        (dead.length > 8 ? `, +${dead.length - 8} more` : ''),
    );
  }
}

if (problems.length === 0) {
  console.log(`structure-check: OK — ${files.length} files, 12 rules`);
  process.exit(0);
}
console.error(`structure-check: ${problems.length} problem(s)\n`);
for (const p of problems) console.error('  ' + p);
console.error('\nSee docs/CODE_STRUCTURE.md for where things belong.');
process.exit(1);

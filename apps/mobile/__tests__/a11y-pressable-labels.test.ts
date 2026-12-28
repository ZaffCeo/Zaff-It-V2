/**
 * Accessibility ceiling: unlabelled pressables, per file.
 *
 * ── WHERE THIS CAME FROM ────────────────────────────────────────────────────
 * An audit on 2026-12-07 found 107 pressable elements with no label across 35
 * files. The first pass reported 29, because it asked a different question —
 * "does this file have *any* label?" A file with one label and nine bare buttons
 * passes that test and fails a screen-reader user completely.
 *
 * The absolute numbers matter less than where they sit: the worst offenders
 * included fulfilment (accept/reject/pack an order), cash verification, and the
 * two irreversible account modals. A screen-reader user could not tell "Delete
 * my account" from "Cancel" — the same element, twice.
 *
 * ── WHY A CEILING AND NOT A PERCENTAGE ──────────────────────────────────────
 * A ratio is satisfiable by labelling decorative chips while leaving the
 * destructive modal bare. A per-file ceiling cannot be gamed: adding a bare
 * button fails, and so does *fixing* a file without lowering its number — the
 * second half is what keeps the debt from quietly reappearing.
 *
 * Debt as measured: 66 unlabelled of 382 pressables (83% labelled).
 * Every number below may only go down. Deleting a line means that file is clean.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');

/*
 * All zero as of 2026-12-23: every pressable in the app either names itself or is
 * explicitly hidden from assistive tech. The table stays as a ratchet — a file
 * that regresses fails, and the number has to be argued for in a diff.
 */
const UNLABELLED_DEBT: Record<string, number> = {
  // 6 → 0: the severity chips speak the dictionary and state their selection;
  // both exception actions name the exception they act on; the confirm modal's
  // Cancel and Enable now read from keys (2026-12-23).
  'screens/admin/AdminOpsBoardScreen.tsx': 0,
  // 7 → 0: suggestions, new chat, history rows (title), language chips
  // (selected state) and memory approve (memory text); both sheet backdrops
  // announce a close action for VoiceOver (2026-12-23).
  'screens/customer/support/ZaffyChatScreen.tsx': 0,
  // 7 → 0: address row, generic-substitute and Schedule-H checkboxes, add line,
  // retry, submit and per-order cancel — each with the dictionary's own wording
  // (2026-12-23).
  'screens/customer/services/MedicineScreen.tsx': 0,
  'screens/rider/RiderTasksScreen.tsx': 0,
  // 5 → 0: recents, prompts and both modal layers named (2026-12-09).
  'screens/customer/discovery/UniversalSearchScreen.tsx': 0,
  'screens/customer/orders/RatingTipScreen.tsx': 0,
  'screens/customer/account/WalletScreen.tsx': 0,
  // 4 → 0: product row carries name+price+stock; scrim and card explained not annouced.
  'screens/customer/discovery/StoreDetailScreen.tsx': 0,
  'screens/merchant/MerchantInventoryScreen.tsx': 0,
  'screens/rider/RiderDeliveryOtpScreen.tsx': 0,
  'components/Chrome.tsx': 0,
  'screens/customer/discovery/CategoryDeepDiveScreen.tsx': 0,
  'screens/customer/home/ParchiSheet.tsx': 0,
  'screens/customer/services/LaundryScreen.tsx': 0,
  'screens/merchant/MerchantStoreScreen.tsx': 0,
  'screens/rider/RiderShiftKycScreen.tsx': 0,
  'shared/ui/PremiumKit.tsx': 0,
  'features/admin/components/RejectReasonDialog.tsx': 0,
  // 2 → 1: the empty "Trending now" See-all got a label while its section
  // was made conditional.
  'features/home/components/HomeHeader.tsx': 0,
  'screens/customer/account/AddAddressModal.tsx': 0,
  // 2 → 0: the replace-basket dialog (scrim + Replace) is gone with the dialog.
  'screens/customer/discovery/ProductDetailScreen.tsx': 0,
  'screens/merchant/MerchantAdsScreen.tsx': 0,
  'screens/merchant/MerchantDashboardScreen.tsx': 0,
  'components/WelcomeOffersSlider.tsx': 0,
  'screens/customer/account/AccountComplianceScreen.tsx': 0,
  'screens/customer/auth/SplashAndOnboardingScreen.tsx': 0,
  'screens/customer/home/CartPreviewSheet.tsx': 0,
  'screens/customer/orders/RequestItScreen.tsx': 0,
  'screens/customer/orders/ReturnRequestModal.tsx': 0,
  'screens/customer/orders/SupportTicketModal.tsx': 0,
  'screens/customer/services/ServicesScreen.tsx': 0,
};

/*
 * 99 -> 92 when the smart search bar was decomposed: the old 659-line file had six
 * unlabelled pressables of its own, and its replacement (the capsule, the pill row,
 * the suggestion panel) labels every one of them — including each result row with
 * the row's identity. The ceiling comes down with the debt, never ahead of it.
 */
const TOTAL_CEILING = 0;

const sourceFiles = (): string[] =>
  execFileSync('git', ['ls-files', 'apps/mobile/src'], { cwd: root, encoding: 'utf8' })
    .trim()
    .split('\n')
    .filter((f) => f.endsWith('.tsx'));

/**
 * Opening tags, read as whole units.
 *
 * A naive `/<Pressable[^>]*>/` ends at the first `>` — which is inside
 * `style={{...}}` or an arrow function — and then "sees" the rest of the props as
 * a different element. That produced a false pass for the first script, so the
 * brace depth is tracked here instead.
 */
const openingTags = (src: string): { tag: string; line: number }[] => {
  const out: { tag: string; line: number }[] = [];
  const re = /<(Pressable|TouchableOpacity|TouchableHighlight|PressableScale)\b/g;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    let depth = 0;
    let i = m.index;
    for (; i < src.length; i += 1) {
      const ch = src[i];
      if (ch === '{') depth += 1;
      else if (ch === '}') depth -= 1;
      else if (ch === '>' && depth === 0) break;
    }
    out.push({ tag: src.slice(m.index, i + 1), line: src.slice(0, m.index).split('\n').length });
    re.lastIndex = i;
  }
  return out;
};

/**
 * A pressable is answerable either way: it names itself, or it is explicitly
 * hidden from assistive tech.
 *
 * The second form is not a loophole — it is what a modal card does. The card
 * sits inside a scrim that closes the sheet, and swallows the tap so the scrim
 * is not the target; announcing it would give VoiceOver two identical stop
 * points, one of which does nothing. `accessible={false}` (plus the Android
 * mirror) is the honest declaration, and it has to be spelled out on the same
 * tag, so it cannot be added by accident.
 */
const isLabelled = (tag: string): boolean =>
  /accessibilityLabel\s*=/.test(tag) ||
  /aria-label\s*=/.test(tag) ||
  (/accessible=\{false\}/.test(tag) && /importantForAccessibility="no"/.test(tag)) ||
  // A primitive that spreads `...rest` into the platform Pressable takes its
  // label from the caller, exactly like every other prop (`PremiumKit`'s
  // `PressableScale` is the only one).
  /\{\.\.\.rest\}/.test(tag);

test('no file grows its unlabelled-pressable debt', () => {
  const offenders: string[] = [];
  for (const rel of sourceFiles()) {
    const short = rel.replace('apps/mobile/src/', '');
    const tags = openingTags(readFileSync(join(root, rel), 'utf8'));
    if (tags.length === 0) continue;
    const unlabelled = tags.filter((t) => !isLabelled(t.tag));
    const ceiling = UNLABELLED_DEBT[short] ?? 0;
    if (unlabelled.length > ceiling) {
      offenders.push(
        `${short}: ${unlabelled.length} unlabelled, ceiling ${ceiling} — line(s) ${unlabelled
          .slice(0, 5)
          .map((t) => t.line)
          .join(', ')}`,
      );
    }
    if (unlabelled.length < ceiling) {
      offenders.push(
        `${short}: down to ${unlabelled.length} from ${ceiling} — lower its number in a11y-pressable-labels.test.ts`,
      );
    }
  }
  assert.deepEqual(
    offenders,
    [],
    `accessibility debt moved (a11y-pressable-labels.test.ts):\n  ${offenders.join('\n  ')}\n` +
      `Add accessibilityLabel="<what it does>" — for list rows, include the row identity.`,
  );
});

test('the total never rises', () => {
  let unlabelled = 0;
  let total = 0;
  for (const rel of sourceFiles()) {
    const tags = openingTags(readFileSync(join(root, rel), 'utf8'));
    total += tags.length;
    unlabelled += tags.filter((t) => !isLabelled(t.tag)).length;
  }
  assert.ok(
    unlabelled <= TOTAL_CEILING,
    `${unlabelled} unlabelled pressables of ${total}; ceiling ${TOTAL_CEILING}`,
  );
  assert.equal(
    Object.values(UNLABELLED_DEBT).reduce((n, v) => n + v, 0),
    unlabelled,
    'the debt table and the code disagree — update one of them',
  );
});

test('the files that were fixed stay fixed', () => {
  /* These four were the reason the audit existed: fulfilment, cash handling, and
   * two irreversible modals. Each is now fully labelled (ceiling 0 above), and a
   * regression here is the one that actually harms someone. */
  for (const rel of [
    'screens/merchant/MerchantOrdersScreen.tsx',
    'screens/customer/account/DeleteAccountModal.tsx',
    'screens/customer/account/NameEditorModal.tsx',
    'screens/admin/AdminVaultScreen.tsx',
    'screens/admin/AdminMerchantsScreen.tsx',
    'screens/admin/AdminZonesScreen.tsx',
    'features/merchant/components/MerchantInsightsCard.tsx',
  ]) {
    const tags = openingTags(readFileSync(join(root, 'apps/mobile/src', rel), 'utf8'));
    const bare = tags.filter((t) => !isLabelled(t.tag)).map((t) => t.line);
    assert.deepEqual(
      bare,
      [],
      `${rel} regressed: unlabelled pressables at line(s) ${bare.join(', ')}`,
    );
  }
});

test('destructive controls state their effect, not just "button"', () => {
  /* "Delete my account" and "Cancel" as two unlabelled Pressables are the same
   * element read aloud. The label must carry the verb. */
  for (const rel of [
    'screens/customer/account/DeleteAccountModal.tsx',
    'screens/customer/account/NameEditorModal.tsx',
  ]) {
    const src = readFileSync(join(root, 'apps/mobile/src', rel), 'utf8');
    /* `{` and `"` only: a template literal's interpolations contain `}`, so
     * stopping at the first `}` truncated every `${...}` label. */
    /*
     * Labels can now arrive as props (`accessibilityLabel={labels.a11yConfirm}`)
     * — the modals are presentation-only and receive all copy, including the
     * screen-reader strings, from the screen that owns the translation. So the
     * check reads either a literal or a label key, and when it is a key it
     * follows it to the caller's dictionary instead of failing on the shape.
     */
    const literals = [...src.matchAll(/accessibilityLabel=\{?["'`]([^"'`]+)/g)].map((m) => m[1]);
    const keys = [...src.matchAll(/accessibilityLabel=\{labels\.(\w+)\}/g)].map((m) => m[1]);
    const fromScreen = readFileSync(
      join(root, 'apps/mobile/src/screens/customer/account/AccountComplianceScreen.tsx'),
      'utf8',
    );
    const labels = [
      ...literals,
      /* a11yConfirm -> a11yConfirmDeleteAccount / a11ySaveName in the screen */
      ...keys.map((k) => {
        const at = fromScreen.indexOf(`${k}:`);
        return at === -1 ? k : fromScreen.slice(at, at + 90);
      }),
    ];
    assert.ok(labels.length > 0, `${rel}: no labels at all`);
    assert.ok(
      labels.some((l) => /delet|cancel|close|save/i.test(l)),
      `${rel}: no label names the destructive or escaping action (labels: ${labels.join(' | ')})`,
    );
  }
});

test('list rows name the item they act on', () => {
  /* "Accept" spoken ten times down a list is useless. MerchantOrders taught this
   * rule: its labels now carry the order code. */
  /* The rows moved to MerchantOrderCard when the screen hit its line budget
   * (258 extraction); the rule — labels carry the order code — did not move. */
  const src = readFileSync(
    join(root, 'apps/mobile/src/features/merchant/components/MerchantOrderCard.tsx'),
    'utf8',
  );
  const labels = [...src.matchAll(/accessibilityLabel=\{`([^`]+)`/g)].map((m) => m[1]);
  assert.ok(labels.length >= 4, 'merchant order actions must be labelled');
  for (const l of labels) {
    assert.match(l, /\$\{/, `label "${l}" does not include the row identity`);
  }
});

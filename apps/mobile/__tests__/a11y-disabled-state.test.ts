/**
 * A button that cannot be pressed must say so.
 *
 * ── WHERE THIS CAME FROM ────────────────────────────────────────────────────
 * A scan on 2026-12-25 found **97 of 125** pressables that can be disabled and
 * never declared it: `PaymentMethodsPage` every payment tile, both OTP screens,
 * the admin approvals queue, `ParchiSheet`, the Zaffy chat. Each one dims itself
 * with `opacity: 0.6` — a signal that only exists for people who can see it. A
 * screen-reader user gets "Pay with card, button", taps it, and nothing happens,
 * with no reason given. The label was never the problem: 100% of pressables are
 * labelled as of 2026-12-23. The *state* was missing.
 *
 * ── WHY A CEILING OF ZERO ───────────────────────────────────────────────────
 * The fix is one prop and the value is already written next to it (`disabled={x}`
 * → `accessibilityState={{ disabled: x }}`), so there is no judgement to defer
 * and no file that is too big to fix. The codemod that closed the 97 is
 * mechanical, and this test is what stops the 98th from shipping.
 *
 * A pressable may also hand its state to the platform another way:
 * `aria-disabled` (RN accepts it for web), or `{...rest}` on a primitive that
 * spreads into a real `Pressable` (`PremiumKit`'s `PressableScale`). Those are
 * declared, not missing, so they pass.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');

const sourceFiles = (): string[] =>
  execFileSync('git', ['ls-files', 'apps/mobile/src'], { cwd: root, encoding: 'utf8' })
    .trim()
    .split('\n')
    .filter((f) => f.endsWith('.tsx'));

/**
 * Opening tags as whole units, brace depth tracked.
 *
 * A `/<Pressable[^>]*>/` regex stops at the first `>` inside `style={{ | }}` or an
 * arrow function and then mistakes the rest of the props for another element —
 * the same trap `a11y-pressable-labels.test.ts` documents.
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

/** `disabled={x}`, `disabled` shorthand, or a `disabled` prop on a primitive. */
const canBeDisabled = (tag: string): boolean => /\sdisabled(?=[\s/>=])/.test(tag);

const declaresState = (tag: string): boolean =>
  /accessibilityState\s*=/.test(tag) || /aria-disabled/.test(tag) || /\{\.\.\.rest\}/.test(tag);

test('every pressable that can be disabled says it is disabled', () => {
  const offenders: string[] = [];
  let total = 0;
  for (const rel of sourceFiles()) {
    const short = rel.replace('apps/mobile/src/', '');
    for (const { tag, line } of openingTags(readFileSync(join(root, rel), 'utf8'))) {
      if (!canBeDisabled(tag)) continue;
      total += 1;
      if (!declaresState(tag)) offenders.push(`${short}:${line}`);
    }
  }
  assert.ok(total >= 100, `expected the scan to see the app's disabled pressables, saw ${total}`);
  assert.deepEqual(
    offenders,
    [],
    `a disabled pressable that does not declare it is invisible to a screen reader:\n  ${offenders.join('\n  ')}\n` +
      'add `accessibilityState={{ disabled: <the same expression> }}` next to `disabled=`.',
  );
});

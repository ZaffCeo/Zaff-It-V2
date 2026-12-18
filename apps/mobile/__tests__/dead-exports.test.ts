/**
 * Keeps the dead-export count from growing.
 *
 * A sweep of `apps/mobile/src` found seven exported values that nothing imports.
 * Not all of them are junk — `CoreKit`'s SecondaryButton/PriceText and
 * EdgeStates' NoInternetState are design-system surface waiting for a screen to
 * adopt them, and deleting them would just mean rewriting them later. So the
 * answer is not "delete everything unused", it is "know what is unused, and do
 * not let the list grow silently".
 *
 * This test pins the current list. A new unused export fails here, which is the
 * moment to decide whether it is a leftover to delete or deliberate API to
 * record in docs/architecture/DEAD_CODE_DECISIONS.md.
 *
 * Deliberately NOT counted:
 *   - `*Props` types — they are the public shape of a component and are used
 *     inside their own file.
 *   - anything a test file imports — a tested contract constant is live.
 *   - values used more than once inside their own module — they are live
 *     implementation, just not shared.
 *   - `App.tsx` imports — the app entry point lives outside src/, so anything
 *     it pulls in is live. useIndicFonts is the case that proved this matters.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..', '..');

/* Every .ts/.tsx under src/ and __tests__/, plus the entry point outside them. */
import { execFileSync } from 'node:child_process';

const listFiles = (): string[] => {
  const tracked = execFileSync('git', ['ls-files', 'apps/mobile/src', 'apps/mobile/__tests__'], {
    cwd: repoRoot,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean);
  return (
    tracked
      .filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'))
      // This file names every "unused" symbol in KNOWN_UNUSED, so scanning it
      // would make each entry look used. Exclude it by its own path.
      .filter((f) => !f.endsWith('__tests__/dead-exports.test.ts'))
      .map((f) => join(repoRoot, f))
  );
};

/** Exported values (not types) that appear exactly once in their own file. */
function deadExports(files: string[], extraSources: string[]): string[] {
  const sources = new Map<string, string>();
  for (const f of files) sources.set(f, readFileSync(f, 'utf8'));
  const outside = extraSources.map((f) => [f, readFileSync(f, 'utf8')] as const);

  const dead: string[] = [];
  for (const [file, text] of sources) {
    const decls = [...text.matchAll(/^export (?:const|function) (\w+)([^=;\n]*)/gm)];
    for (const m of decls) {
      const name = m[1];
      if (name.endsWith('Props')) continue;

      // No /g flag: a global regex is stateful across .test() calls and would
      // silently skip hits (this bug made App.tsx's imports invisible).
      const word = new RegExp(`\\b${name}\\b`);
      const ownHits = (text.match(new RegExp(word.source, 'g')) ?? []).length;
      if (ownHits > 1) continue; // live inside its own module

      const usedElsewhere =
        [...sources.entries()].some(
          ([other, otherText]) => other !== file && word.test(otherText),
        ) || outside.some(([, otherText]) => word.test(otherText));
      if (!usedElsewhere) dead.push(`${relative(repoRoot, file)} :: ${name}`);
    }
  }
  return dead.sort();
}

/* The accepted list. Each entry has a reason in DEAD_CODE_DECISIONS.md. */
const KNOWN_UNUSED = [
  'apps/mobile/src/components/welcomeOffersConfig.ts :: WELCOME_TRANSITION_MS',
  'apps/mobile/src/core/api/supabase.ts :: SUPABASE_ANON_KEY',
  'apps/mobile/src/core/auth/otpAuth.ts :: activeOtpChannelLabel',
  'apps/mobile/src/core/navigation/useScrollVisibility.ts :: revealBar',
  'apps/mobile/src/core/security/appLock.ts :: APP_LOCK_STORAGE_KEY',
  // Shelved on purpose (round 147: "abhi nahi banate") — the split-payment UI and its
  // tested math stay until the founder approves the spec.
  'apps/mobile/src/features/checkout/components/InfinityZSplitLoopSlider.tsx :: InfinityZSplitLoopSlider',
  // The generic "UPI app" glyph. After the four per-app marks landed nothing renders it;
  // kept as the fallback for a fifth rail rather than re-drawn later.
  'apps/mobile/src/screens/customer/cart/upiAppMarks.tsx :: AnyUpiMark',
];

test('no new unused exports appeared', () => {
  const dead = deadExports(listFiles(), [join(repoRoot, 'apps/mobile/App.tsx')]);
  const unexpected = dead.filter((d) => !KNOWN_UNUSED.includes(d));
  assert.deepEqual(
    unexpected,
    [],
    'new exported values that nothing imports — either use them, delete them, or ' +
      'add them to KNOWN_UNUSED with a reason in docs/architecture/DEAD_CODE_DECISIONS.md',
  );
});

test('the accepted list does not rot (entries that got used or deleted must go)', () => {
  const dead = deadExports(listFiles(), [join(repoRoot, 'apps/mobile/App.tsx')]);
  const stale = KNOWN_UNUSED.filter((k) => !dead.includes(k));
  assert.deepEqual(
    stale,
    [],
    'these are in KNOWN_UNUSED but are no longer unused — remove them from the list',
  );
});

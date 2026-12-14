# Upgrade plan — what can move, what must not, and what needs a build I cannot see

Written after the instruction "update every single file to latest 2026". This file
is the honest version of that: a measured gap list, split by what can be done
without a device, and by what would be reckless to do blind.

Measured with `node scripts/check-doc-drift.mjs` (asks the npm registry, so it is
current as of the commit that added this line):

| package | here | latest | gap | can I verify it? |
|---|---|---|---|---|
| expo | 58.1.1 | 58.1.3 | patch | partly — `tsc` + tests, not the native runtime |
| expo-image | 58.0.19 | 58.0.19 | same | — |
| react-native | 0.88.1 | 0.89.0 | **minor** | **no** — needs a native build |
| react / react-dom | 19.3.0 | 19.3.1 | patch | partly |
| @shopify/flash-list | 2.3.3 | 2.3.3 | same | — |
| react-native-reanimated | 4.7.1 | 4.8.1 | **minor** | **no** — worklets + native ABI |
| react-native-safe-area-context | 5.11.1 | 5.11.1 | same | — |
| react-native-screens | 4.31.0 | 4.31.0 | same | — |
| @react-navigation/native | 7.5.3 | 7.5.3 | same | — |
| @react-navigation/native-stack | 7.21.2 | 7.21.2 | same | — |
| @supabase/supabase-js | 2.120.0 | 2.120.0 | same | — |
| typescript | 5.8.3 | **7.0.2** | **major** | **no — and it must not move** |

## Why "everything to latest" is not a safe instruction

Three of the four packages that are actually behind are **native**:

- **react-native 0.89** changes the native runtime. The JSX compiles, the tests
  pass, and the app still fails to boot on a device or an EAS build. There is no
  simulator, emulator or EAS run available in this sandbox — so a green
  `test:node` after this bump would be evidence of nothing.
- **reanimated 4.8** ships worklets that must match the babel plugin and the
  native library version. A mismatch is a runtime crash on animating screens,
  not a type error. Nine screens animate.
- **typescript 7.0** is deliberately *not* adopted: every dependency's `.d.ts`
  in `node_modules` was written against 5.8. `AGENTS.md` §3 already says this.
  "Newest compiler" here means "a compiler nobody wrote types for yet".

The gates we do have (`tsc`, `test:node`, `check-structure`, `i18n-audit`, web
export) cannot see any of those three failures. Claiming an upgrade works because
the unit tests pass is exactly the kind of claim this repo's docs forbid.

## What I will do without a build (safe now)

```bash
npm i -w @zaff-it/mobile expo@58.1.3             # patch, same SDK
npm i react@19.3.1 react-dom@19.3.1              # patch
node scripts/check-doc-drift.mjs && npm run test:node && npx tsc --noEmit -p apps/mobile
npm run build                                     # web export — the one runtime check we have
```

Even these are worth doing as their own commit with the web export re-run, because
`dist/` is committed and the export gate fails on a stale fingerprint.

## What needs a build (and therefore needs you or CI)

1. **reanimated 4.7.1 → 4.8.1.** Bump both `react-native-reanimated` and its babel
   plugin, run an EAS build, open a screen with a spring (Home product card,
   AppLock gate). If animations are static or the app is blank, the worklets
   version is wrong — roll back.
2. **react-native 0.88.1 → 0.89.0.** Upgrade through `expo install` (not raw npm)
   so the Expo SDK's version map decides the companions. Needs a full EAS build
   and a smoke pass: splash, login OTP, home feed, cart, checkout, merchant
   dashboard, rider task list.
3. **expo 58.1.x → SDK 59** (when it lands). `npx expo-doctor`, `expo install
   --fix`, rebuild native projects. This is a day of work with a device, not an
   edit.

## Order I recommend

1. The safe patch commit (above), with the web export re-run.
2. The three open bug classes from this pass — duplicate policy lists (done),
   the 36 raw-brand-on-dark usages, the semantic-green savings role.
3. Reanimated 4.8 with an EAS build, alone, so a rollback is one commit.
4. RN 0.89 + Expo, last, because it touches everything.

## What this plan deliberately does not do

- It does not run `npm update` across the tree. A lockfile that moves 300
  transitive packages produces a diff nobody can review and a failure nobody can
  bisect.
- It does not raise any version "because it is newer". Each row above names what
  would have to be true for the bump to be justified — and for three rows that is
  a native build, which this environment cannot produce.

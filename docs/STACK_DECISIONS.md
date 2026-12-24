# Stack decisions — what we use, what we measured, what we did not adopt

Three tools get proposed repeatedly: **Tailwind**, **Lottie**, **Kotlin**. Two of
them are already here or already decided against for this codebase; one was
missing. This file records the measurements so the argument does not restart
every session. Numbers are from the tree at the time of writing and are re-runnable
(the commands are inline).

---

## Lottie — adopted, and now actually used

`lottie-react-native@7.5.0` plus `@lottiefiles/dotlottie-web` were already
installed, and `LocalLottie` already solves the hard part: native uses the
platform renderer, web uses our own origin's WASM (no CDN), and
`core/platform/lottieAffordability.ts` refuses to load 1.8 MB of WASM on 2G/3G or
on a two-core device.

What was missing was _use_. Four animations shipped, one was referenced:

| asset                  | size   | before              | now                                 |
| ---------------------- | ------ | ------------------- | ----------------------------------- |
| `zaff-sparkle.json`    | 1.3 KB | welcome offers card | unchanged                           |
| `zaff-indicator.json`  | 2.6 KB | **unused**          | Zaffy's thinking bubble             |
| `zaff-cart-burst.json` | 7.7 KB | **unused**          | — (the pill already pulses)         |
| `zaff-shimmer.json`    | 1.0 KB | **unused**          | — (skeletons are static, see below) |

`ZaffyThinkingBubble` is the case Lottie was bought for: a one-to-three-second
wait with no visual feedback. It is pinned by
`apps/mobile/__tests__/zaffy-thinking-bubble.test.ts`.

Rule that follows: **an animation must carry meaning that survives without it.**
The bubble's label is the signal; the ring is garnish, because the renderer is
skipped on the networks our median customer is on.

---

## Tailwind — not adopted, and here is the number

```bash
find apps/mobile/src -name '*.ts*' | wc -l          # 572
grep -rl 'StyleSheet.create' apps/mobile/src | wc -l # 152
grep -rl '@zaff-it/shared/tokens' apps/mobile/src | wc -l # 241
grep -rho 'style={{' apps/mobile/src | wc -l        # 293
```

152 files hold `StyleSheet.create` blocks, 241 import design tokens, and 293
inline style objects exist. Those literals are what our gates read:

- `scripts/check-structure.mjs` — 12 rules over the tree, including per-file line,
  hex-literal and modal budgets.
- `apps/mobile/__tests__/hex-ratchet.test.ts` and `design-scale-baseline.json` —
  refuse new raw hex and off-scale spacing/radius.
- `scripts/i18n-audit.mjs` — every customer string in four locales.

A Tailwind class string (`text-[13px]`, `bg-[#FFC700]`, `p-[7px]`) is **invisible
to all three**: they parse object properties, not class names. Adopting
NativeWind therefore does not just restyle the app, it silently disables the
enforcement that the last several rounds were spent building. The second problem
is mechanical: `nativewind@4.2.7` declares exactly one peer,
`tailwindcss >3.3.0`, and nothing about react-native — v5 is still `rc`. RN 0.88
with the New Architecture is not a combination the package claims.

**When it becomes the right call:** if the app is ever re-authored screen by
screen _with_ a replacement ratchet that parses the class strings (a
`tailwind.config` mapped to `packages/shared/src/tokens.ts`, plus a lint rule that
bans arbitrary values like `[#…]` and `[13px]`). That is a project, not a
config change, and it should be priced as one.

**What we do instead:** tokens stay the single source of truth
(`packages/shared/src/tokens.ts`, `warm.ts`, `premium.ts`), and `api-lookup.mjs`
answers "does this key exist" in one command. That is the same ergonomic win
Tailwind sells — named scales, no magic numbers — with the enforcement intact.

---

## Kotlin — not applicable to this app, and not verifiable here

```bash
ls apps/mobile | grep -E '^(android|ios)$'   # (nothing — Expo CNG, no native dirs)
which kotlinc gradle java                    # (nothing — no JDK in this sandbox)
```

The app is Expo with Continuous Native Generation: `android/` and `ios/` are
generated at build time by EAS from `app.config.ts`, so there is no Kotlin file to
edit, and this sandbox has no JDK, no Gradle and no Android SDK — a Kotlin change
here could not be compiled, let alone verified on a device.

Kotlin becomes relevant for exactly one class of work: **something the JS layer
cannot do** — a home-screen widget, a custom splash/notification channel, an
on-device model, or a measured native performance path. The shape for that is a
local Expo module, not a `android/` folder checked in:

```bash
npx create-expo-module --local zaff-widget   # modules/zaff-widget/android/…/ZaffWidgetModule.kt
```

That needs a dev-client build (`eas build --profile development`) to test, which
is outside this sandbox. Until there is such a need, JS + Reanimated + Lottie is
the whole rendering stack, and adding a native build step would cost the repo its
current "clone → `npm run verify` → green" property.

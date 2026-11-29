# Typing / auth harness (jsdom, sandbox-only)

Two jsdom modes proving customer-app flows at the real DOM level
(react-native-web renders `<input>` in jsdom). Native-only expo modules +
reanimated + flash-list + safe-area-context are stubbed under `stubs/` —
this harness never ships in the app bundle (`tsconfig.json` includes only
`src/**`).

Run (from repo root, needs `npm i --no-save jsdom esbuild` first):

    node apps/mobile/tests/typing-harness/driver.mjs

## Default mode — Home smoke + founder-search typing (WAVE-16)

Customer home renders with: brand tagline, the founder's OWN SearchBar design
(white pill + yellow Parchi scan button + mic + filter chips, lucide icons via
a react-native-svg stub), ZAFFFIRST coupon, Ask Zaffy card, nearby stores.
Types `doodh` into the search input (`aria-label="Search Zaff-It"`), asserts
the value stays committed and the live-suggestions box opens (synonym engine
fed by catalogue + stores + categories).

- `RESULT: HOME_SMOKE_OK` = pass (all checks + typing).

## Login mode — full Demo-OTP flow (WAVE-15 premium login)

    LOGIN_TEST=1 node apps/mobile/tests/typing-harness/driver.mjs

Asserts, in order:

1. Phone input accepts 10 digits; Send OTP flips to the OTP step
   (hero: "Code aa gaya +91 … par").
2. DEMO band shows the 6-digit code (`DEMO CODE VISIBLE: <code>`) + Auto-fill.
3. SIX separate OTP boxes render; digit-by-digit typing distributes,
   auto-advances, and AUTO-SUBMITS on the 6th digit.
4. Demo session created — probe (`data-testid=probe-user`) reads
   `dev-customer-makrana`, role `customer`, no error banner.
5. Middle-box backspace keeps positional slots (no digit shift), retype
   rejoins the original code (`SLOT PRESERVATION: PASS`).
6. Two-char paste whose first digit equals the slot value still DISTRIBUTES
   — correction branch fires only after a real digit keydown
   (`PASTE DISTRIBUTES: PASS`).
7. Screen-level back control works in the PRODUCTION single-route state —
   LoginOtp mounts alone (RootNavigator branch swap), so back flips
   `hasCompletedOnboarding` and the navigator swaps to the splash branch
   (`BACK WORKS: PASS`).

- `RESULT: LOGIN_SESSION_OK` = pass (phases 1-4); slot + back probes gate the exit code.

Notes:

- Placeholder/typewriter animation was removed with the search bar.
- jsdom can freeze React-19 concurrent scheduler commits — timing asserts use
  generous waits; visual animation must be confirmed in a real browser/preview.

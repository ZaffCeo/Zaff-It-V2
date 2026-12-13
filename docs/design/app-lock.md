# App lock — design

Status: **gate shipped** (`src/core/security/AppLockGate.tsx`, `appLock.ts`), opt-in UI not yet.
Owner: customer app. Merchant/rider apps reuse the same gate unchanged.

## Why it exists

A phone in a Makrana shop changes hands constantly. The customer app holds a
wallet balance, saved addresses, order history and a live delivery — all readable
in three seconds by whoever is holding the unlocked phone. The biometric layer was
written long ago and **nothing called it**, so this was not a gap in capability but
a gap in wiring.

## Threat model, in order of likelihood

| # | Scenario | Blocked by |
|---|---|---|
| 1 | Phone handed to a friend/relative while unlocked | re-arm on background |
| 2 | Phone stolen, app already open | re-arm on background + cold start |
| 3 | Thief knows the device PIN | **not** blocked — OS-level, out of scope |
| 4 | Someone rebuilds the APK | out of scope; RLS is the real boundary |
| 5 | Screenshot of the wallet | out of scope today (see *Next*) |

App lock is a **convenience barrier**. It is not authentication: the session token
lives in `expo-secure-store` and nothing here touches it. That distinction is why a
failed unlock never signs the user out — signing out on a failed biometric is how
apps turn a locked door into a deleted account.

## States

```
unknown ──read opt-in──▶ unlocked ──background──▶ locked
                             ▲                      │
                             └──────auth ok─────────┘
                                    │
                                  auth fail ──▶ locked (no skip)
```

- **unknown** — the opt-in is being read. Renders `null`, one frame. Nothing is
  shown that could then be taken away.
- **unlocked** — children render normally.
- **locked** — a full-screen gate with one action.

## Triggers

| Trigger | Why exactly this |
|---|---|
| Cold start, opt-in on | The common case: phone picked up by someone else |
| `AppState` leaves `active` | Re-armed **on the way out**, not on the way back. By the time the app is active, the first frame may already be painted — the wallet would flash for 100 ms and the lock would be theatre |
| Never timer-based | A 30-second idle lock on a shopping app punishes browsing; the background transition is the honest signal |

## What it deliberately does not do

- **Never prompts unprompted.** The gate asks; the user taps *Unlock*; then the OS
  prompts. An OS prompt that appears by itself gets dismissed, and repeated
  dismissals can lock the biometric hardware for the whole device.
- **No skip, no "later".** A barrier with an exit is a speed bump.
- **No sign-out on failure.** The token is untouched.
- **No web.** `getLockAvailability()` reports unavailable there, so the opt-in
  reads false and the gate is a passthrough.

## Storage

`zaff-app-lock-opt-in` in AsyncStorage — a preference, not a secret, and passed in
by the caller so the module has no hidden dependency. Nothing about the biometric
itself is stored; the OS owns it.

## Failure modes

| Situation | Behaviour |
|---|---|
| No hardware / nothing enrolled | opt-in reads false — the gate never appears, no dead setting |
| Opt-in true, biometric later removed | `isAppLockEnabled()` returns false; user is not locked out of their own app |
| `authenticateForAppLock()` throws | stays locked, `busy` cleared; retry is a tap away |

## Next, in order

1. **Opt-in switch** in Settings → Security, next to the existing passkey row. Off
   by default; on is a deliberate act.
2. **Screenshot blur on the wallet.** `expo-screen-capture` — a real dependency, so
   it waits for a decision rather than an impulse.
3. **Native verification.** The gate cannot be proven from a sandbox with no
   emulator: it needs one manual pass on a real device (lock, minimise, return,
   cancel the prompt, confirm the gate stays closed).

## Test coverage today

The pure layer (`appLock.ts`) is covered; the gate is not, because it needs an
`AppState` and a biometric prompt. The honest reading is 🟡 **built and wired, not
proven on hardware** — not "done".

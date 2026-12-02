# Optional biometric app lock — policy & wiring

**Status:** module shipped (`apps/mobile/src/services/appLock.ts`), **not wired into the
navigator on purpose.** Owner of the wiring decision: founder.

## Why a lock at all

The session JWT already lives in the Keychain / Android Keystore
(`services/supabase.ts` → `ExpoSecureStoreAdapter`), so a database compromise is not the
realistic threat — **an unlocked phone in someone else's hand** is. After one tap, that
device shows:

| Screen | What is visible |
|---|---|
| Z-Wallet | Z-Coin balance, cashback history |
| Merchant settlement / khata | payout amounts, outstanding credit per customer |
| Rider COD | cash in hand, deposit status |

## What ships

```ts
import { getLockAvailability, authenticateForAppLock, isAppLockEnabled } from '@/services/appLock';

const { available, kind } = await getLockAvailability();   // no prompt
if (available) await authenticateForAppLock('Unlock Zaff-It');  // OS dialog
```

**Design rules baked in:**

- **Off by default.** `isAppLockEnabled(storage.getItem)` returns `false` unless the user
  opted in *and* the device has an enrolled biometric.
- **Fail open on the lock, closed on the data.** If the sensor throws or enrollment is
  empty, the lock is skipped — the user is never trapped out of their own orders. Server
  RLS remains the actual data boundary.
- **No key material.** A successful match only flips an in-memory boolean for the current
  foreground session. Nothing biometric is stored, ever.
- **Web no-ops** (`Platform.OS === 'web'` → `available: false`).
- Device PIN fallback allowed (`disableDeviceFallback: false`) — the threat is a bystander,
  not a forensics lab, and lockouts must stay recoverable.

## Native config (already in `app.json`)

```json
"ios":     { "infoPlist": { "NSFaceIDUsageDescription": "…" } },
"android": { "permissions": [ …, "android.permission.USE_BIOMETRIC" ] },
"plugins": [ …, ["expo-local-authentication", { "faceIDPermission": "…" }] ]
```

Requires a **custom dev build** — `expo-local-authentication` is not in Expo Go for
non-default config, and a new native permission means a new binary.

## Wiring plan (when you decide)

1. Add `appLockEnabled: boolean` to the persisted store (it is a *preference*, not a secret —
   AsyncStorage is fine here).
2. In `RootNavigator`, render a lock overlay when
   `appLockEnabled && AppState.currentState === 'active'` and the session was backgrounded
   for > N minutes (recommend 5).
3. Offer the toggle in **Account → Security** with the honest label:
   *"Ask for fingerprint / Face ID when opening Zaff-It"*.
4. If `getLockAvailability()` is unavailable, hide the toggle (never show a switch that
   cannot work).

**Recommended scope:** whole app. A per-screen lock lets a shoulder-surfer navigate past it
via deep links, and the cost of unlocking once per cold start is low.

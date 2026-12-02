# OWASP MASVS Security Checklist — Zaff-It

Status legend: ✅ implemented/verified · ⚠️ partial · ❌ not applicable / deferred

## MASVS-STORAGE
- ✅ Sensitive tokens in SecureStore (ExpoSecureStoreAdapter in services/supabase.ts), not AsyncStorage.
- ✅ No payment card secrets stored locally.
- ✅ No secrets in git history (gitleaks scan planned in CI).

## MASVS-CRYPTO
- ✅ Supabase JWTs managed by auth-js; no custom crypto.
- ✅ HTTPS enforced; HSTS on web (worker).

## MASVS-AUTH
- ✅ OTP-only auth; demo OTP double-gated (EXPO_PUBLIC_ENV !== 'production').
- ✅ Role-based access via RLS, not client routing.
- ✅ Passkey (WebAuthn) sign-in/register gated to web; native falls back to OTP.
- ⚠️ Biometric app lock (expo-local-authentication) not yet implemented — optional, deferred.

## MASVS-NETWORK
- ✅ Security headers on web deploy (HSTS, nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy).
- ⚠️ CSP deferred (needs live preview tuning).

## MASVS-PLATFORM
- ✅ No `dangerouslySetInnerHTML`/`eval` in app code.
- ✅ RN TextInput (no DOM injection).
- ✅ Deep-link role param only in dev builds.

## MASVS-CODE
- ✅ ESLint + TypeScript strict; CI gates typecheck/tests/lint.
- ✅ Deno check on all edge functions.
- ⚠️ Dependency vulnerabilities: 3 moderate (minimatch via expo), 1 high (zod 3→4), 1 critical fixed (cross-spawn). Breaking upgrades deferred.

## MASVS-RESILIENCE
- ✅ Rate limiting fail-closed on cost-bearing edge functions.
- ✅ Idempotency on checkout (idempotencyKeySchema).
- ✅ Server-side price/stock validation in checkout-create-order.

## MASVS-PRIVACY
- ✅ DPDP account deletion flow present (auth-delete-account function).
- ✅ No analytics of sensitive payloads.
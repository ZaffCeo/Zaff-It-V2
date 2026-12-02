# Launch Device-Testing Checklist (Zaff-It, 2026-12-01)

Sandbox se jo ho sakta tha sab ho gaya (icons/splash, test-mode chip, configs, harness).
Jo cheezein **aapke device/account** maangti hain unke exact steps neeche — bina guess ke.

## 0. Kya already ready hai (assistant-verified)
- [x] EAS project linked (`d48d6bd3-…`, owner `zaffmind-technology`), eas.json profiles: development/preview/**e2e-test**/production (preview+e2e-test = **APK** internal — seedha install)
- [x] Razorpay **test key** live in app (`rzp_test_…`) — payment screen par ab **TEST PAYMENT** chip dikhega (honest)
- [x] Webhook server-side (`razorpay-webhook` HMAC verify), `checkout-create-order` idempotency-key sahit
- [x] Push registration `device_tokens` (063) + `notify-sweep` v13 live, probe healthy
- [x] OTP demo flow harness-covered (LOGIN_SESSION_OK)
- [x] App icon + adaptive icon + splash ab **naya gold infinity-Z mark** par

## 1. APK build (aapke machine par, 2 commands)
```bash
cd apps/mobile
eas login          # aapka Expo account (sirf aapke machine pe logged-in hai)
eas build -p android --profile e2e-test   # APK, internal distribution
```
Build URL aayega → phone me install karo. (Play Store ke liye baad me `--profile production` = AAB.)

## 2. Razorpay ₹1 test (test-mode — asli paisa nahi katega)
1. App kholo → koi sasta item basket me daalo (min-order ₹49 hai isliye ₹49-ka basket hi ₹1-test equivalent hai test mode me)
2. Checkout → **UPI / Cards (Razorpay)** → Place Order
3. Razorpay popup khulega (`TEST` watermark + hamara **TEST PAYMENT** chip)
4. Success simulate: test UPI = `success@razorpay` ya card `4111 1111 1111 1111`, any future expiry, any CVV
5. Verify: Orders me order `PLACED/PAID` + webhook ne `payments.status=captured` kiya (Supabase table check)
6. Fail-path bhi test karo: popup cancel → "Payment window closed. Order saved — retry from Orders."

> Live keys pe jaate waqt: `EXPO_PUBLIC_RAZORPAY_KEY_ID=rzp_live_…` EAS secrets me set karo —
> app automatically TEST PAYMENT chip hata dega (code key-prefix dekhta hai).

### 3a. Fixed demo login (0000000000 / 123456)

Founder-specified demo credentials (2026-12-02; delete on founder's word):

- Login screen par phone `0000000000` + OTP `123456` daalein — ye ek REAL Supabase demo user
  (`demo0000000000@demo.zaff-it.app`, migration `demo_login_account`) me sign-in karta hai,
  isliye orders, wallet (250-coin 'Demo welcome bonus' already ledger me) aur profile end-to-end chalte hain.
- Baaki numbers: pehle jaisa hi per-screen random demo OTP → local dev session (backend me kuch nahi likhta).
- Production builds par dono paths band hain (`EXPO_PUBLIC_DEMO_OTP=false`).
- Note: fail-closed hardening ke baad demo OTP sirf tab on hota hai jab env me
  `EXPO_PUBLIC_DEMO_OTP=true` EXPLICIT ho (missing/empty = OFF).
- Cleanup jab founder bole: `DELETE FROM auth.users WHERE id = '00000000-0000-4000-8000-000000000000';`
  (+ same UUID ke profile/wallet rows) aur `EXPO_PUBLIC_DEMO_OTP=false` rakhna.

## 3. OTP login test
1. Apna real number daalo → OTP SMS aayega (Supabase phone provider)
2. 6-digit auto-submit verify karo
3. Resend cooldown + wrong-OTP error path check karo (dono implemented, honest errors)

## 4. Push test (Expo Go — FCM key ke bina bhi chalta hai)
1. Expo Go app me project kholo (`npx expo start` → QR)
2. Login karo → `device_tokens` me token register hua? (Supabase table)
3. Push bhejo:
```bash
curl -H "Content-Type: application/json" \
  -d '{"to":"<ExpoPushToken>","title":"Zaff-It","body":"Order update test"}' \
  https://exp.host/--/api/v2/push/send
```

## 5. FCM (production Android push) — aapse 2 files chahiye
1. Firebase console → project → Android app `com.zafftechnology.zaffit` → `google-services.json` download
2. Repo me rakho: `apps/mobile/google-services.json`
3. `app.json` → `expo.android.googleServicesFile: "./google-services.json"` (main add kar dunga jaise hi file aayegi — abhi nahi, warna EAS build fail hota)
4. Firebase → Service Account → new private key (JSON) → Supabase edge secret `FCM_V1_KEY` me daalo
5. Rebuild — ab FCM-v1 direct push live

## 6. Live launch sequence (test sab pass hone ke baad)
1. `EXPO_PUBLIC_RAZORPAY_KEY_ID` → live key (EAS secrets)
2. Razorpay dashboard → webhook URL + live secret sync
3. `eas build -p android --profile production` → AAB → Play internal track
4. Sawari/Move rates + group orders config (backlog)

---
*Koi bhi step atke to batao — main us step ka automation/code-side fix kar dunga.*

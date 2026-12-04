# Launch keys — jo chahiye, kahan daalna hai, aur kya chalta hai bina uske

Launch: **31 Dec 2026**. Ye page sirf ek kaam karta hai: batana ki kaunsi key
missing hai aur missing key se kya band rehta hai. Jo key aa gayi, uska status
badal do — app ka code change nahi karna padta (do exceptions ke liye rebuild
chahiye, wo neeche marked hain).

**Bhoolna mat:** jo bhi key chat me paste ki gayi ho, use **rotate** karo. Chat
history ek secret store nahi hai.

---

## A. Abhi chahiye (launch blockers)

| # | Key | Kahan | Kaunsi cheez band hai bina iske | Kaise milega |
|---|-----|-------|--------------------------------|--------------|
| 1 | `CLOUDFLARE_API_TOKEN` | GitHub → Settings → Secrets → Actions | Deploy workflow (`deploy-workers.yml`) fail hota hai. Deploy GitHub actions se hota hai. Scope: **Workers Scripts:Edit**, **Account:Read**. | Cloudflare dashboard → My Profile → API Tokens → Create Token |
| 2 | `CLOUDFLARE_ACCOUNT_ID` | same | same | Cloudflare dashboard → Workers & Pages → Account ID (`cc18cdda6434975d1b2f11054a47b2c1`) |
| 3 | Founder ka OTP configure | Supabase Dashboard → Auth → Providers → Phone | **Aapka 8320070695 login nahi hoga.** App me demo mode nahi hai ab — sirf real OTP. | Phone provider ON karo, phir Test OTP: `8320070695 = 246810` (valid till 2026-12-06) |
| 4 | `RAZORPAY_KEY_ID` + `RAZORPAY_KEY_SECRET` | Supabase → Edge Functions → Secrets | UPI/card checkout band. COD chalta hai. | Razorpay dashboard → Settings → API Keys (live mode; KYC complete hona chahiye) |
| 5 | `RAZORPAY_WEBHOOK_SECRET` | same | Payment confirm hone ke baad order state update nahi hoga. **Silently** — order 'payment_pending' me atka rahega. | Razorpay → Webhooks → add endpoint `…/functions/v1/razorpay-webhook` → secret copy karo |
| 6 | `EXPO_PUBLIC_RAZORPAY_KEY_ID` | `apps/mobile/.env.production` (**rebuild chahiye**) | Checkout screen live key nahi jaanta; abhi test/absent hone par clear error deta hai. | same Razorpay public key id (`rzp_live_…`) |

## B. Launched features ke liye chahiye (ina bina feature adhoora dikhega)

| # | Key | Kahan | Kaunsi cheez band hai |
|---|-----|-------|------------------------|
| 7 | `FAST2SMS_API_KEY` | Supabase Edge Function secrets | Real SMS. **Ye sabse important hai** — bina iske kisi bhi customer ke phone par OTP nahi jaayega. Abhi sirf Supabase ka Test OTP kaam karta hai (sirf listed numbers). |
| 8 | `FAST2SMS_SENDER_ID`, `FAST2SMS_ROUTE`, `FAST2SMS_OTP_TEMPLATE` | same | DLT-approved template. India me DLT registration ke bina SMS block hota hai — **ye 1–2 hafte leta hai, aaj shuru karo**. |
| 9 | `SEND_SMS_HOOK_SECRET` | same | Supabase Auth → Send SMS hook verify karta hai. |
| 10 | `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL` | same | Prescription photo upload, product images, Zaffy chat media. Bina iske upload 500 dega. |
| 11 | `EXPO_PUBLIC_MEDIA_BASE_URL` | `.env.production` (**rebuild**) | Images render nahi hongi. |

## C. AI / Zaffy ke liye

| # | Key | Kahan | Kaunsi cheez band hai |
|---|-----|-------|------------------------|
| 12 | `GEMINI_API_KEY` **ya** `GROQ_API_KEY` **ya** `OPENROUTER_API_KEY` | Edge Function secrets | Zaffy assistant. `AI_DEFAULT_PROVIDER` se choose hota hai. Ek hi kaafi hai. |

## D. Ops / admin tools

| # | Key | Kahan | Kaunsi cheez band hai |
|---|-----|-------|------------------------|
| 13 | `NOTIFY_SWEEP_SECRET` | Edge Function secrets + cron | Push notification sweep. Bina iske order updates ka push nahi jaayega. |
| 14 | `CATALOG_INGEST_TOKEN`, `ENRICH_TOKEN` | same | Bulk catalog import (admin tool). |
| 15 | `DATA_GOV_IN_API_KEY` | same | Address geocoding (Indian pincodes). Bina iske pincode se lat/lng nahi milega. |
| 16 | `EXPO_PROJECT_ID` | same | Expo push tokens. |
| 17 | `SEND_SMS_DRY_RUN` | same | `true` rakho jab tak DLT approve na ho — SMS log hoga, bhejega nahi. |

---

## Jo aapko *nahi* dena

- `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` — Supabase
  Edge Functions me **automatically** available hain. Manually set karne ki
  zaroorat nahi (aur service role key chat me paste karna khatra hai).
- Supabase `anon` key already `.env.production` me committed hai — wo public
  hone ke liye bani hai, RLS sab kuch protect karta hai.

## Abhi kya chalta hai **bina** kisi new key

Yeh sab aaj live hai aur kisi key ka intezaar nahi:

- Grocery browse → cart → COD order → rider tracking
- Laundry (per-piece, server-priced) — booking, status, cancel
- Home Services — request, quotes, accept, satisfaction
- Medicine — order type karo, ₹69 din / ₹99 raat (22:00–06:00 IST) server-side
  price, pharmacy confirm karta hai, cancel before packing
- Merchant: orders accept/reject/pack/ready (real feed), khata, insights,
  store, ads
- Rider: duty toggle, task claim, SOS, earnings
- Wallet, Zaff ID, referrals, Pro, support tickets, returns, notifications

Sirf do cheezein blocking hain: **(3) founder OTP** aur **(7) SMS gateway**.

---

## Rotate karo

Ye keys is workspace ki chat me paste ho chuki hain — treat as compromised:

- Cloudflare API token (`cfut_…`): Cloudflare → API Tokens → Roll.
  Naya token GitHub secret `CLOUDFLARE_API_TOKEN` me daalo.

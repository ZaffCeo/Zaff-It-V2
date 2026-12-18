# Launch keys — jo chahiye, kahan daalna hai, aur kya chalta hai bina uske

Launch: **31 Dec 2026**. Ye page sirf ek kaam karta hai: batana ki kaunsi key
missing hai aur missing key se kya band rehta hai. Jo key aa gayi, uska status
badal do — app ka code change nahi karna padta (do exceptions ke liye rebuild
chahiye, wo neeche marked hain).

**Bhoolna mat:** jo bhi key chat me paste ki gayi ho, use **rotate** karo. Chat
history ek secret store nahi hai.

---

## A. Abhi chahiye (launch blockers)

| # | Key | Kahan | Kaunsi cheez band hai bina iske |
|---|-----|-------|--------------------------------|
| 1 | `CLOUDFLARE_API_TOKEN` | GitHub → Settings → Secrets → Actions → **Repository** secrets | Deploy workflow. **Ye aaj check kiya: secret `Cloudflare` environment me hai par wahan koi value nahi pahunchi — runner ko aathon naam empty mile.** |
| 2 | `CLOUDFLARE_ACCOUNT_ID` | same | same (`cc18cdda6434975d1b2f11054a47b2c1`) |
| 3 | Founder login | Dashboard → Auth → Providers → Phone → Test OTP **YA** app me Email chip | **8320070695 ka login.** Demo mode nahi hai. Do raaste: (a) test OTP `8320070695 = 246810` (valid till 2026-12-06), (b) login screen ka **Email** chip — apna email daalo, code aa jaayega (ye aaj verify kiya: 29/29 accounts email-confirmed) |
| 4 | ~~`FAST2SMS_API_KEY`~~ | Edge secrets | ✅ **SET (2026-12-06)** — `send-sms-hook` v3 par hai |
| 5 | `SEND_SMS_HOOK_SECRET` + hook enable | Supabase Dashboard → Auth → Hooks → Send SMS | ❌ **Yahi asli baaki hai.** Dashboard-only, 3 minute (neeche exact steps). |
| 6 | `FAST2SMS_SENDER_ID`, `FAST2SMS_ROUTE`, `FAST2SMS_OTP_TEMPLATE` | Edge secrets | Optional. **Bina DLT `route=q` chalta hai** (~₹5/SMS). DLT ke baad `route=otp` (~₹0.25/SMS). ⚠️ Default `q` **sirf tab** jab `FAST2SMS_OTP_TEMPLATE` set na ho — template set hai aur route chhoot gaya to function `otp` chunta hai, jo approved template ke bina fail hoga. Isliye launch par `FAST2SMS_ROUTE=q` **saaf-saaf** likh do. |

**Phone OTP kaise chalu hota hai (do raaste):**
- **Aasan:** Supabase → Auth → Providers → Phone → Twilio credentials daalo. 10 minute, koi DLT nahi, par per-SMS kharcha aur India me delivery patchy.
- **Sahi (ye repo isi par bana hai):** `send-sms-hook` edge function + Send SMS Auth Hook + Fast2SMS. Supabase OTP khud banata aur verify karta hai; hook sirf **delivery** badalta hai, isliye `signInWithOtp` / `verifyOtp` me koi change nahi.

### Fast2SMS — ab bas 3 dashboard steps (2026-12-06 ki state)

**Ho chuka (main ne kiya):**
- `FAST2SMS_API_KEY` → edge secret me set
- `send-sms-hook` v3 redeploy (purana v1 raw error log karta tha = **OTP log leak**; v3 me `safeLog` redaction hai)
- `sms_provider` = null (Twilio hata), `refresh_token_rotation_enabled` = true

**Baaki (dashboard, main API se nahi kar sakta):**
1. **Auth → Hooks → Send SMS** kholo → enable → URI:
   `https://mglypwlmwzktxnvlomke.supabase.co/functions/v1/send-sms-hook`
   → dashboard jo `v1,whsec_…` dikhata hai, usme se **`v1,` hata do** aur sirf `whsec_…` lo
2. **Edge Functions → Secrets** → `SEND_SMS_HOOK_SECRET` = **`whsec_…`** (bina `v1,` ke)

   > ⚠️ **`v1,` chhodne par har OTP 401 hoga.** `standardwebhooks@1.0.0` sirf
   > `whsec_` prefix strip karta hai; `v1,` string me hi reh jaata hai, decoder
   > `,` aur `_` par base64 toot jaata hai, aur hook har request par
   > `Invalid signature` deta hai — matlab **koi SMS nahi jaata**.
   > (`send-sms-hook` me defensive `v1,` strip `v4` se lag gaya hai, phir bhi
   > secret saaf rakho.)
3. Verify karo: ek asli number par OTP bhejo. Route `q` default hai, isliye **DLT ki zaroorat nahi**.

**⚠️ Itna karke `sms_autoconfirm` ko `false` karo** (`rate_limit_sms_sent` 30 → 5 bhi).
Uske pehle **mat** karna — hook live hone se pehle autoconfirm band karne se phone
OTP poori tarah dead ho jayega (na hook, na autoconfirm). Ye maine 2026-12-06 ko
ek baar galti se kiya tha aur turant revert kiya; **order matter karta hai**.

### Cloudflare secret ka exact fix (30 second)

Runner ne aaj **aathon** possible naam empty paaye (`CLOUDFLARE_API_TOKEN`,
`CLOUDFLARE_ACCOUNT_ID`, `CF_API_TOKEN`, `CF_ACCOUNT_ID`, `CLOUDFLARE_TOKEN`,
`CLOUDFLARE_ACCOUNT`, `CF_TOKEN`, `CF_ACCOUNT`). Matlab value kahin pahunchi hi
nahi. Do me se koi ek karo:

- **Aasan:** GitHub → Settings → Secrets and variables → Actions →
  **Repository secrets** → `New repository secret` →
  `CLOUDFLARE_API_TOKEN` = naya token (Workers Scripts:Edit), aur
  `CLOUDFLARE_ACCOUNT_ID` = `cc18cdda6434975d1b2f11054a47b2c1`.
  Phir `deploy-web.yml` se `environment: Cloudflare` line hata do.
- **Wahi jo abhi hai:** Settings → Environments → `Cloudflare` → *
  Environment secrets* → dono naam wahan add karo (value ke saath).

Token rotate karo pehle — purana chat me paste ho chuka hai.

### Email OTP — ye abhi **kaam hi nahi karta** (rate limit nahi, block hai)

> **Correction (Pass 12):** pehle yahan likha tha "email OTP already chalta hai
> (29 accounts confirmed)". Wo 29 accounts **team members** ke the. Supabase ka
> built-in mailer 26 Sep 2024 se sirf project organisation ke members ko mail
> bhejta hai — baaki har address par `email_address_not_authorized` (HTTP 400)
> aata hai, aur wo check **rate limit se pehle** chalta hai. Isliye quota khaali
> hone se bhi customer ko code nahi jaata.
>
> **Nateeja: custom SMTP optional nahi, zaroori hai.** Poora setup, numbers aur
> free-provider comparison: **[`docs/EMAIL_OTP_SETUP.md`](./EMAIL_OTP_SETUP.md)**.

Built-in mailer par: **2 emails/hour**, aur wo bhi sirf team ko. Launch din 50
log aaye to 0 customers ko code jaayega.

| Fix | Kya chahiye | Time |
|---|---|---|
| **Brevo SMTP** (recommended — domain ki zaroorat nahi) | [brevo.com](https://brevo.com) free → sender verify → SMTP key → Supabase → Auth → SMTP Settings → host `smtp-relay.brevo.com`, port 587, user = Brevo login email, password = **SMTP key** (account password nahi). **300 emails/day**, forever, free | 15 min |
| **Resend SMTP** | Free 3,000/month, 100/day — par **apni verified domain chahiye**, warna `onboarding@resend.dev` sirf apne address par bhejta hai (403) | 15 min + domain |
| **Zoho a close rivalMail** | Pehla credit free = 10,000 emails. **India data centre.** Domain chahiye | 20 min |
| **Gmail SMTP** (sirf stop-gap) | 2FA → app password → `smtp.gmail.com:465`. ~500/day. Mail `@gmail.com` se jaata hai — launch ke pehle hata do | 10 min |
| Amazon SES (Mumbai) | $0.10/1000 emails — par **sandbox**: production access ka wait (AWS ~96 ghante, mana bhi kar sakta hai) | days |

Iske baad Supabase → Auth → Rate Limits → "Emails per hour" 100–150 karo
(custom SMTP lagne par default 30 hota hai). **Test kisi doosre ke email se
karo** — team address se test karke "chal raha hai" maan lena wahi galti thi jo
pehle hui.

## B. Launched features jo **pehle se ready** hain

Ye keys production me **already set** hain (aaj verify kiya) — inpe kuch
karna nahi hai, sirf jaanna hai ki ye chal rahi hain:

| Key | Kya chalta hai |
|-----|----------------|
| `GEMINI_API_KEY` + `GROQ_API_KEY` + `OPENROUTER_API_KEY` | Zaffy AI assistant (teen providers, fallback chain) |
| `RAZORPAY_KEY_ID` + `RAZORPAY_KEY_SECRET` | UPI/card checkout |
| `RAZORPAY_WEBHOOK_SECRET` | Payment ke baad order state update |
| `NOTIFY_SWEEP_SECRET` | Push notification sweep |
| `EXPO_PROJECT_ID` | Expo push tokens |
| `CATALOG_INGEST_TOKEN`, `ENRICH_TOKEN` | Bulk catalog import |
| `SUPABASE_*` | Automatically injected — kabhi manually set nahi karna |

**Check karna baaki:** Razorpay live mode me hai ya test mode me. Dashboard →
Settings → API Keys → agar key `rzp_test_…` se shuru hoti hai to **live KYC
complete karna hoga**, warna launch din asli payment nahi hoga. Ye app se check
nahi ho sakta — key value hi batayegi.

## C. Sirf do cheezein genuinely missing hain

| # | Key | Kahan | Kaunsi cheez band hai |
|---|-----|-------|------------------------|
| 6 | `FAST2SMS_*` (upar A4/A5) | Edge secrets | SMS OTP — sabse bada blocker |
| 7 | `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL` | Edge secrets | Prescription photo upload, product images, Zaffy chat media. Bina iske upload 500 dega. |
| 8 | `EXPO_PUBLIC_RAZORPAY_KEY_ID` | `apps/mobile/.env.production` (**rebuild chahiye**) | Checkout screen live key nahi jaanta. Public key id hai — secret nahi. |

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
- **Fast2SMS API key** (`FAST2SMS_API_KEY`, ye chat me paste hui thi): Fast2SMS
  dashboard → Dev API → purani key **revoke** karo → nayi banao → edge secret
  `FAST2SMS_API_KEY` me daalo → ek asli number par OTP bhejkar verify karo.

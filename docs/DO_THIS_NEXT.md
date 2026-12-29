> **Status update — 2026-12-26 (PR #438 audit):** Step 1 below is STILL the
> #1 launch gate — `EXPO_PUBLIC_RAZORPAY_KEY_ID` remains absent from
> `.env.production` (the `rzp_` in that file is only a comment). Server-side
> Razorpay secrets exist. Catalogue/store numbers in the table below are
> stale (468 products / 5 stores at last live count) — re-measure before
> quoting them. Everything else here predates the 2026-12-22 bug scan and
> PR #427; treat steps 2–7 as history and re-verify before acting.

# Tumhe kya karna hai — step by step

**Likha: 2026-12-06 · updated 2026-12-07.** Har step ke saath likha hai **kaise pata
chalega ki ho gaya**. Jo main khud verify kar chuka hoon wo ✅ se marked hai.

**Zaffy live ho gaya** (Step 0) — ab bacha hua sabse pehla blocker **Step 1** hai.
Total bacha: **7 kaam, ~2 ghante.** 2 jo iske bina launch nahi hoga (Step 1–3),
2 jo launch ko *asli* banate hain (Step 4–5), 2 jo baad me bhi ho sakte hain (Step 6–7).

---

## ⚠️ Pehle ye padho — do cheezein jo maine live check ki

**1. Payments abhi app me chal hi nahi sakte.**
`EXPO_PUBLIC_RAZORPAY_KEY_ID` **build me hai hi nahi** (`.env.production` me line nahi hai,
`dist/` me koi `rzp_` string nahi). Code jaan-boojh kar fail-closed hai — customer ko
"Payments are not available yet" dikhta hai, fake payment nahi. Iska matlab:
**payments ko live karne ke liye app ka naya build chahiye.** Sirf dashboard me key daalne se kuch nahi hoga.

**2. Catalogue khaali hai.**

| Cheez | Live me | Kyun matter karta hai |
|---|---|---|
| Service zones | **1** | poora Makrana ek hi 5 km circle |
| Stores | **4** (teeno merchant ke, sab "open") | 41 seed the, par live me 4 |
| Products | **16 active**, sirf **4 me image** | customer ko khaali shelves dikhengi |
| Merchants | 3 | — |
| Riders | **1** | ek rider = ek hi order ek baar me |
| Customers | **1** | — |
| Orders (test) | 11 | — |

Ye koi bug nahi — seed data live DB me kabhi push nahi hua. Par **launch se pehle
ye tumhara kaam hai**, code ka nahi.

---

---

## Step 0 — Zaffy zinda hai · ✅ HO GAYA (2026-12-07)

Zaffy live hai. CI se deploy hua — `zaffy-ai-assistant` **v31** — aur probe ka
jawab aaya, HTTP 200 ke saath asli Hinglish reply:

> "Makrana mein groceries, fresh fruits aur vegetables se lekar local artisans ka
> famous marble decor, hardware, electronics aur daily essentials sab milta hai!
> Bataiye, kya dhoondh rahe hain aap?"

Iske piche teen alag galtiyan thi, ek ke upar ek — isliye pichhle teen round
"limiter freeze" jaisa dikhta raha:

1. **Deploy kabhi chala hi nahi.** CI me Supabase CLI ka token ke bina exit 1.
   Token daalne ke baad bhi fail — CLI 3.x non-interactive shell me
   `--yes` ke bina deploy refuse karta hai ("Nothing was changed"). Ab `--yes`
   hai, aur CLI `3.5.0` pe pinned hai (pehle `latest`, jo kisi bhi din badal sakta tha).
2. **Rate limiter key ka *shape* reject kar raha tha, traffic nahi.**
   `check_rate_limit` sirf `[a-zA-Z0-9:_-]` leta tha; anon key me client IP
   aata hai (`203.0.113.7`), dot allowed nahi — to pehli hi request par `false`
   aur 429. `rate_limit_events` khali dikhti thi kyunki guard INSERT se pehle
   return karta hai. Migration **078** key ko sanitise karta hai, refuse nahi.
3. **Signed-in chat ka pehla write crash ho sakta tha.** Conversation insert ka
   result bina error-check ke `.id` padh raha tha — RLS refuse karta to 500.
   Ab fail hone par ephemeral reply milta hai, crash nahi.

Sab pin ho gaya — 403 tests, 10/10 verify gates.

> Deploy ab apne aap chalta hai: `supabase/functions/` me koi bhi change push karo.
> Token (repo secret `SUPABASE_ACCESS_TOKEN`) ek baar daal diya, kaafi hai.

### Ek chhupa hua blocker jo saath me theek hua

`razorpay-create-refund` — wo function jo admin panel se **paise wapas** karta hai —
live chal raha tha v1 se, par uska **source repo me hi nahi tha**. `git log --all`
me us path ka ek bhi entry nahi. Matlab: CI se deploy karne par wo function tree se
gayab ho jata, aur clean checkout se dobara banaya nahi ja sakta. Paise hilane wale
code ki ekmatra copy ek deployed bundle ke andar thi.

Usko teen cheezon se dobara banaya gaya jo uske purane contract par likhi thi
(migration 050, `razorpay-webhook`, admin screen) — aur **v12** ke roop me deploy
ho gaya. Do live-schema trap pakde gaye jo runtime par paisa fail karte:
`refunds.status` sirf `pending|processed|failed` leta hai, aur
`razorpay_refund_id` UNIQUE hai. 12 tests isko pin karte hain.

> **Isse seekh:** naya edge function sirf dashboard/CLI se deploy mat karo —
> source `supabase/functions/<naam>/` me hona chahiye, warna wo agle tree deploy
> par chup-chaap purana version reh jayega.

## Step 1 — Fast2SMS hook (10 min) · 🔴 LAUNCH BLOCKER

Yahi wo cheez hai jiske bina koi customer sign-in nahi kar sakta.

- [ ] **1a.** Supabase Dashboard → project `zaff-it-prod` → **Authentication → Hooks**
- [ ] **1b.** **Send SMS** hook → **Enable**
- [ ] **1c.** URI me daalo (exact, copy-paste):
      `https://mglypwlmwzktxnvlomke.supabase.co/functions/v1/send-sms-hook`
- [ ] **1d.** Dashboard jo secret dikhaye — `v1,whsec_ABC…` — usme se **`v1,` hata do**,
      sirf `whsec_ABC…` copy karo
- [ ] **1e.** **Edge Functions → Secrets → Add new** →
      name: `SEND_SMS_HOOK_SECRET` · value: `whsec_ABC…`
- [ ] **1f.** App kholo → login → **Phone** → apna number → code aaya?

**✅ Ho gaya jab:** phone par 6-digit code aa gaya.

> Agar code na aaye: Supabase → Edge Functions → `send-sms-hook` → Logs dekho.
> `delivery_failed` = Fast2SMS ne reject kiya (wallet khaali? key galat?).
> `signature_verification_failed` = secret me `v1,` reh gaya hai.

- [ ] **1g.** OTP chalne ke **baad hi**: Auth → Providers → Phone →
      `Enable Phone Confirmations` **ON**, aur **Authentication → Rate Limits** →
      `Rate limit for sending SMS` **30 → 5**

> ⚠️ **1g ulta mat karna.** Hook enable hone se pehle autoconfirm band karne se
> phone OTP poori tarah dead ho jaata hai — na delivery, na verify.

---

## Step 2 — Fast2SMS key rotate (5 min) · 🔴 SECURITY

Ye key chat me paste hui hai, matlab compromised maano.

- [ ] **2a.** fast2sms.com → login → **Dev API**
- [ ] **2b.** Purani key **revoke/delete** karo
- [ ] **2c.** Nayi key banao → copy
- [ ] **2d.** Supabase → Edge Functions → Secrets → `FAST2SMS_API_KEY` → **Edit** → nayi value
- [ ] **2e.** Ek asli number par OTP bhej kar confirm karo (Step 1f dobara)

**✅ Ho gaya jab:** nayi key se OTP ja raha hai, purani key dashboard me nahi hai.

---

## Step 3 — R2 storage (20 min) · 🔴 LAUNCH BLOCKER

Bina iske: prescription photo, product image, Zaffy chat media — **sab 500**.

- [ ] **3a.** Cloudflare Dashboard → **R2** → **Create bucket** → naam `zaff-it-media`
- [ ] **3b.** R2 → **Manage R2 API Tokens** → **Create API token** →
      permission: **Object Read & Write**, bucket: `zaff-it-media` →
      **Access Key ID** aur **Secret Access Key** copy karo (secret ek hi baar dikhta hai)
- [ ] **3c.** Bucket → **Settings → Public access** → **R2.dev subdomain** enable karo
      (ya apna domain `media.zaffit.com` connect karo) → public URL copy karo
- [ ] **3d.** Supabase → Edge Functions → Secrets → ye **5** add karo:

| Secret name | Kahan se |
|---|---|
| `R2_ACCOUNT_ID` | Cloudflare dashboard URL me / R2 overview |
| `R2_ACCESS_KEY_ID` | 3b |
| `R2_SECRET_ACCESS_KEY` | 3b |
| `R2_BUCKET_NAME` | `zaff-it-media` |
| `R2_PUBLIC_BASE_URL` | 3c (https://... tak, aakhir me `/` nahi) |

- [ ] **3e.** Test: app → koi prescription upload ya product photo upload karo

**✅ Ho gaya jab:** upload 200 deta hai aur image URL khulta hai.

---

## Step 4 — Catalogue bharo (60–90 min) · 🟠 LAUNCH SE PEHLE ZAROORI

Abhi **4 stores, 16 products, 1 rider**. Isse launch nahi hota.

- [ ] **4a.** Har active store ke **group categories** check karo
      (kirana / dairy / bakery / medicine / laundry…)
- [ ] **4b.** Har store me **kam se kam 20–30 products**, price + unit + stock
- [ ] **4c.** Har product me **image** (R2 me upload karke `image_url`)
- [ ] **4d.** Makrana ke **asli merchant onboard** karo — 4 se **kam se kam 10–15 stores**
      tak, warna customer ko choice nahi milegi
- [ ] **4e.** **Riders 1 → 4–6** (ek rider se ek hi delivery ek baar me)
- [ ] **4f.** Zones: abhi 1 circle. Makrana ke mohalle alag rates chahte hain?
      Tab `service_zones` me 2–3 zone banao

**✅ Ho gaya jab:** app kholne par har category me kam se kam 3 stores,
aur har store me 20+ products image ke saath dikhein.

---

## Step 4z — Customers app kaise install karenge? (faisla karo pehle)

Abhi web build **PWA nahi hai** — koi `manifest.webmanifest` nahi, koi service worker nahi.
Matlab customer ko sirf ek **URL** milta hai. Home screen par icon nahi, offline nahi,
notification nahi.

Iske **3 raaste** hain, aur inme se ek chunna padega:

| Raasta | Kya chahiye | Kitna time | Kya milega |
|---|---|---|---|
| **A. Play Store** | Play Console ₹1 700 + 12 testers × 14 din + EAS build | **3–4 hafte** | asli app, push, Play ki trust |
| **B. PWA banao** | `manifest.webmanifest` + service worker + icon set (main kar sakta hoon) | **code 1 din** | home screen icon, offline shell, **par iOS par push nahi** |
| **C. Sirf link** | kuch nahi | 0 | WhatsApp par link bhejo, bas |

**Makrana pilot ke liye mera suggestion: B + A saath me.**
B se kal hi log "install" kar ke phone par rakh sakte hain (Play ka 3 hafte nahi rukna padta),
aur A parallel chalta rahe. Push notifications B me Android par chalenge
(Chrome + service worker), iOS par nahi — iOS ke liye Play Store jaisa koi rasta nahi hai
(TestFlight ya App Store chahiye, aur App Store review alag 1–2 hafte leta hai).

- [ ] Faisla: **A / B / C** — batao, B chuna to main manifest + service worker + icons bana dunga

---

## Step 5 — Razorpay live + naya build (30 min + build time) · 🟠 PAISA

- [ ] **5a.** Razorpay Dashboard → **Account & Settings → API Keys** →
      dekho key `rzp_live_…` hai ya `rzp_test_…`
- [ ] **5b.** Agar test hai: KYC complete karo, phir **Generate Live Key**
- [ ] **5c.** Live `key_id` (public, `rzp_live_…`) — yahi app me jaayega
- [ ] **5d.** `apps/mobile/.env.production` me ye line **add** karo:
      `EXPO_PUBLIC_RAZORPAY_KEY_ID=rzp_live_XXXXXXXXXXXXXXXX`
- [ ] **5e.** Supabase secrets check: `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` /
      `RAZORPAY_WEBHOOK_SECRET` — teeno live key ke hone chahiye
- [ ] **5f.** Razorpay → **Webhooks** → URL:
      `https://mglypwlmwzktxnvlomke.supabase.co/functions/v1/razorpay-webhook`
      → events: `payment.captured`, `payment.failed`, `refund.processed`
- [ ] **5g.** **Naya build banao** (`npm run build` + deploy, ya EAS) — key bake hone ke baad hi
- [ ] **5h.** ₹1 ka asli test order karo, phir refund

**✅ Ho gaya jab:** ₹1 ka order live jata hai, Razorpay dashboard me dikhta hai,
aur webhook log me `payment.captured` aata hai.

---

## Step 6 — Email/SMTP (10 min) · 🟠 LAUNCH DIN

Email OTP abhi sirf **2 per hour** aur sirf team ko jaata hai. 50 log aaye to 48 ko code nahi milega.

- [ ] **6a.** brevo.com → free account (300 email/day)
- [ ] **6b.** Sender verify karo (domain ya single email)
- [ ] **6c.** SMTP credentials copy: host `smtp-relay.brevo.com`, port `587`, user, password
- [ ] **6d.** Supabase → **Auth → Emails → SMTP Settings** → enable → values daalo
- [ ] **6e.** Apne ek personal email par test OTP bhejo

**✅ Ho gaya jab:** team ke bahar ka email OTP receive karta hai.

---

## Step 7 — GitHub deploy secret (2 min) · 🟡 ICCHA

Site live hai (Cloudflare khud deploy kar raha hai), par GitHub ka verify-gate band hai.

- [ ] **7a.** GitHub → repo → **Settings → Secrets and variables → Actions**
- [ ] **7b.** Cloudflare → **My Profile → API Tokens → Create Token** →
      template **"Edit Cloudflare Workers"** → copy
- [ ] **7c.** Repository secret `CLOUDFLARE_API_TOKEN` = wo token
- [ ] **7d.** Repository secret `CLOUDFLARE_ACCOUNT_ID` = `cc18cdda6434975d1b2f11054a47b2c1`
- [ ] **7e.** Actions → **Deploy web** → Re-run → green hona chahiye

---

## Order kya hona chahiye

```
Aaj:      Step 0     (Zaffy zinda)                 ← 2 min
          Step 1 → 2  (SMS chalu, key safe)        ← 15 min
          Step 3     (uploads chalu)                ← 20 min
Kal:      Step 5a-5e (paisa decide)  +  Step 6     ← 40 min
Is hafte: Step 4     (catalogue + merchants)       ← 1-2 din asli kaam
Phir:     Step 5g-5h (build + ₹1 test)  →  Step 7
```

**Step 1 aur 2 aaj karo.** Baaki sab unke baad hi matter karta hai — SMS ke bina
koi customer andar hi nahi aa sakta.

---

## Jo main kar sakta hoon (batao to kar dunga)

| Kaam | Kaise |
|---|---|
| Catalogue DB me seed karna | `service-zones`, `stores`, `products` — SQL se, ek script me |
| Seed script likhna | `npm run seed:makrana` jaisa, idempotent, `scripts/` me |
| Razorpay key line `.env.production` me daalna | placeholder ke saath, tum sirf value bharo |
| R2 upload ki 5 secrets set karna | tum values do, main `create_secrets` se daal dunga |
| `SEND_SMS_HOOK_SECRET` set karna | tum `whsec_…` do, main daal dunga |

Mujhe **values** do (chat me nahi — wo rotate karna padega, par phir bhi batao to
main set kar dunga) ya khud dashboard me daal do. Steps 1e, 3d, 5d me jo bhi
tum chaho main kar sakta hoon.

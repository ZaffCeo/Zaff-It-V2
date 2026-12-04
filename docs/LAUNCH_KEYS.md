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
| 3 | Founder OTP | Supabase Dashboard → Auth → Providers → Phone → Test OTP | **8320070695 ka login.** App me demo mode nahi hai — real OTP hi ek raasta hai. Test OTP: `8320070695 = 246810` (valid till 2026-12-06) |
| 4 | `FAST2SMS_API_KEY` | Supabase → Edge Functions → Secrets | Kisi bhi customer ko SMS OTP nahi jaayega. Ye **aaj** shuru karna hai. |
| 5 | `FAST2SMS_SENDER_ID`, `FAST2SMS_ROUTE`, `FAST2SMS_OTP_TEMPLATE` | same | DLT approval 1–2 hafte leta hai; bina DLT ke SMS block hoga |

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

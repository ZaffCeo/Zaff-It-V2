# Launch readiness — 31 Dec 2026

Ye page sirf ek sawaal ka jawab deta hai: **kya launch ho sakta hai, aur kya nahi.**
Har line aaj, live production ke against verify ki gayi hai — code padh ke nahi.

Last verified: **2026-12-06**

---

## 1. Jo kaam kar raha hai (verified live)

| Cheez | Kaise verify kiya |
|---|---|
| **Web app deploy** | Live `index-ba3d5fb4cd…js` GitHub ke `dist/` se byte-for-byte wahi file hai, aur Worker usse 200 deta hai. Cloudflare ka apna Workers Builds deploy kar raha hai — GitHub Actions nahi. |
| **Customer RPCs (11)** | Founder user ke roop me chalaye: `my_roles`, `my_zaffid`, `my_pro_status`, `my_referral_summary` (real code `ZAFF-C0336D` mila), `get_z_coin_summary`, `customer_reorder_reminders`, `my_laundry_orders`, `my_medicine_orders`, `my_service_requests`, `my_verification_requests`, `get_home_banner_ads`. Sab 200, shaped data. |
| **Email OTP login** | 29 accounts email ke saath, **29/29 confirmed**. Login screen me Email chip ab live hai. |
| **AI assistant (Zaffy)** | Gemini + Groq + OpenRouter — teeno keys production me set hain, fallback chain ke saath. |
| **Payments** | Razorpay key id + secret + webhook secret — teeno set hain. ⚠️ live vs test mode neeche check karna hai. |
| **Push notifications** | `NOTIFY_SWEEP_SECRET` + `EXPO_PROJECT_ID` set hain. |
| **CI** | main pe green (CI + Security, 4/4 jobs). |
| **Security scans** | Gitleaks aaj pehli baar asli me chala — 4/4 green. |

---

## 2. Launch blockers (mana nahi kar sakte)

| # | Kya | Kyun | Fix ka time |
|---|---|---|---|
| 1 | **GitHub deploy secrets** | Runner ko aathon possible naam empty mile. Cloudflare khud deploy kar raha hai, isliye **site live hai** — par GitHub ka gate, byte-verification aur smoke test band hain. | 2 min |
| 2 | **Email rate limit: 2/hour** | `rate_limit_email_sent = 2`, koi custom SMTP nahi. Launch din 50 log aaye to 48 ko code nahi milega. | 10 min (Resend SMTP) |
| 3 | **SMS hook abhi enable nahi** | ✅ 2026-12-06: `FAST2SMS_API_KEY` set, `send-sms-hook` **v3** redeploy (v1 raw error log karta tha = OTP leak). ❌ Baaki sirf dashboard: Auth → Hooks → Send SMS enable → `v1,whsec_…` copy → edge secret `SEND_SMS_HOOK_SECRET` me daalo. **Uske baad hi** `sms_autoconfirm` false karo — ulta karne se phone OTP dead ho jaata hai. **DLT ki zaroorat nahi** (`route=q`). | 3 min dashboard |
| 4 | **Razorpay live vs test** | Key set hai par mode pata nahi. `rzp_test_…` hui to launch din asli paisa nahi aayega. | 2 min (dashboard) |
| 5 | **R2 storage** | `R2_*` keys nahi hain. Prescription upload, product images, chat media — sab 500 denge (`INTERNAL_ERROR`, clean error, silent fail nahi). | 20 min |

### Deploy secret ke baare me jo pata chala (aaj)

Teen run ke baad, har scope test karke:

| Kahan daala | Kya dikha |
|---|---|
| Environment "Cloudflare" | **Kuch nahi** — personal account par environment secrets store hi nahi hote |
| Repository secrets | **Kuch nahi** |
| Repository variables | **Kuch nahi** |

Aathon possible naam dono contexts me empty hain, aur `vars.*` bhi. Iska matlab
value GitHub tak pahunchi hi nahi — naam galat nahi hai, jagah galat nahi hai,
save hi nahi hua. Sabse common wajah: naam type kar ke page chhod dena bina
**Add secret** dabaye.

**Isliye:** site phir bhi live hai, kyunki Cloudflare ka apna **Workers Builds**
GitHub se connect hai aur khud deploy kar raha hai. GitHub Actions ka deploy gate
band hai, deployment nahi.


---

## 3. Jo tootega nahi, par jaanna zaroori

- **13 migrations production me nahi hain**, par inme se koi bhi app code se use nahi hota (per-name check kiya). Inhe apply karna aadhi-bani structures banayega jinme koi likhta nahi — uske bajaye recorded hain.
- **Do RPCs jo app call karta tha, wo maujood nahi the** (`customer_reorder_reminders`, `product_social_proof`) — aaj apply kar diye. Isse pehle ReorderRail khaali dikhta tha aur social-proof chip kabhi nahi aata, dono chup-chaap.
- **Wallet cards aur VIP lucky draw launch me nahi hain** — copy ab saaf kehti hai "not part of the launch" aur kyun, "coming soon" ke bajaye.
- **Rider selfie** camera + R2 par blocked hai (dono nahi hain).

---

## 4. Jo founder ko abhi karna hai (priority order)

1. **Cloudflare secrets** → Settings → Secrets and variables → **Actions** → **Secrets** tab (Variables nahi, Environments nahi) → dono naam → **Add secret** dabao. `environment:` line hata di gayi hai, to repo scope seedha kaam karega.
2. **Resend SMTP** → Supabase → Auth → SMTP Settings. Iske baad Auth → Rate Limits me emails/hour 30–50 kar do.
3. **Razorpay** → dashboard → API Keys → key `rzp_live_` se shuru hoti hai ya `rzp_test_`.
4. **R2** → Cloudflare dashboard → R2 → 5 values Supabase edge secrets me.
5. **Fast2SMS** → Supabase → Edge Functions → Secrets → `FAST2SMS_API_KEY`. Phir Auth → Hooks → Send SMS → `send-sms-hook` enable. **DLT nahi chahiye** (`route=q`), 10 minute ka kaam.

---

## 5. Ye page kaise verify kiya gaya

- Live bundle vs local `dist`: asset URL Worker se 200, content JS (SPA fallback HTML nahi).
- Har RPC: `set_config('request.jwt.claims', …sub=<founder>)` ke baad call — anon nahi.
- Migration drift: 128 functions + 104 tables ko 85 migration files se nikala, `pg_proc`/`information_schema` se diff kiya.
- App references: har `rpc('…')`/`from('…')` extract kiya (82), DB se compare kiya.
- Secrets: Supabase `list_secrets`; Cloudflare naam: runner ke annotations se (8 naam, sab empty).

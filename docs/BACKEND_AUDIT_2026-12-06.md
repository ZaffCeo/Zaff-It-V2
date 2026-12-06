# Backend me aur kya chahiye — 2026-12-06 audit ka jawab

**Chhota jawab:** storage ke liye kuch connect karne ki zaroorat nahi hai (Task S ka
jawab wahi rehta hai — Postgres kaafi hai). Par is sawaal ko check karte hue maine
live database me **teen authorization holes** mile jo pehle se maujood the. Teenon
band kar diye, verify kiye, aur unhe dobara hone se rokne ke liye gate laga diya.

Aage jo baaki bacha hai wo "backend chahiye" nahi — **operations** hai: dashboard ke
5 clicks, ek function redeploy, aur ek product decision.

---

## 1. Jo mila aur fix hua (aaj live)

### a) Koi bhi anon user cache me apna jawab likh sakta tha — HIGH

`zaffy_cache_store` ek SECURITY DEFINER function hai jisme koi auth check nahi hai.
070 ne ise `anon` aur `authenticated` se revoke kiya tha — **par `PUBLIC` se nahi**.
PUBLIC ka default grant reh gaya, aur anon usse inherit karta hai.

Matlab: jo bhi banda app ka public anon key jaanta hai (wo app bundle ke andar hi
shipped hai), wo seedha `POST /rest/v1/rpc/zaffy_cache_store` mar ke cache me apna
text likh sakta tha. Uske baad **jo bhi customer wahi sawaal poochta, usse Zaffy ka
jawab nahi — us attacker ka likha hua aata**, jab tak TTL expire na ho.

Ye cash-poisoning hai, account ki zaroorat nahi. Live ACL check:
`{=X/postgres, anon=X/postgres, …}` — yahi `=X/postgres` wala trap jo 065 ke
header me likha hai. 070 usi galti ko dohra gaya.

**Fix:** 074 — PUBLIC + anon se revoke, sirf `service_role` ko grant.

### b) Har logged-in user maintenance function chala sakta tha

`escalate_stale_delivery_tasks()`, `build_seller_settlements()`, aur
`settle_delivered_order_inventory(uuid)` — teenon SECURITY DEFINER hain, koi
caller check nahi karte, aur `authenticated` inhe execute kar sakta tha.

065 ne inhe anon se band kiya tha aur **signed-in raasta chhod diya**. 065 ka
apna comment pehle wale par: *"it raises rider payouts and widens the search radius
every time it runs"*. Ek free account loop me chala ke payouts badha sakta tha.

**Asli wajah:** `CREATE OR REPLACE FUNCTION` ACL nahi bachata. 021 ne line 25 par
revoke kiya, line 29 par function dobara banaya — default grant wapas aa gaya.

**Fix:** 075 — teenon `service_role` only.

### c) Anon 105 me se 72 tables TRUNCATE kar sakta tha

TRUNCATE par RLS lagta hi nahi. `truncate orders` table khaali kar deta hai, policy
ho ya na ho. Orders, payments, wallet_ledger, profiles — sab.

Ye PostgREST se **reachable nahi hai** (anon login nahi kar sakta, PostgREST
TRUNCATE bhejta hi nahi), to ye aaj ka breach nahi tha. Par ek SQL-side galti door
tha, aur least privilege kehta hai grant hona hi nahi chahiye.

**Fix:** 074 — anon se TRUNCATE/REFERENCES/TRIGGER/MAINTAIN hata diye.

### Saath me: 9 tables par anon ke write grants wapas aa gaye the

065 ke baad bani tables — **meri hi 070 (`zaffy_answer_cache`) aur 072
(`sms_hook_attempts`)** — anon ko INSERT/UPDATE/DELETE de rahi thin. Kyunki 065 ne
tables theek kiye the, **rule nahi** (`ALTER DEFAULT PRIVILEGES`).

**Fix:** 073 — rule bhi fix kiya, taaki aage banti table pe grant wapas na aaye.

### Aur ek drift: production purana 070 chala raha tha

Live `zaffy_cache_store` = `LANGUAGE sql`, `p_ttl_seconds`, aur **guard rails
gayab** (committed file me empty-answer aur 2000-char limits hain). 074 ne guards
wapas laaye live signature ke saath, aur 070 ko correct kiya — warna 070 dobara
chalane par drift wapas aa jata.

---

## 2. Aaj ka health check (measured, andaaza nahi)

| Cheez | Naap | Halat |
|---|---|---|
| Tables | 101/101 maujood | ✅ 0 drift |
| App se called RPCs | 71/71 maujood | ✅ 0 missing |
| pg_cron jobs | 9 active, **21,786 runs / 7 din** | ✅ 0 failure |
| RLS | 105/105 public tables par on | ✅ |
| Deny-all tables | 13 (jaan-boojh ke, RPC/service-role only) | ✅ |
| DB size | 25 MB | ✅ Pro ki zaroorat nahi abhi |
| Cache lookup | 1.365 ms @1000 rows | ✅ |
| Rate limit | 9.884 ms | ✅ |
| Anon EXECUTE (cache + maintenance) | 0 | ✅ aaj band kiya |
| Anon TRUNCATE | 0/105 | ✅ aaj band kiya |

---

## 3. Jo abhi bhi chahiye — par ye "connect" nahi, "karne wale kaam" hain

### Turant (paise/feature rukhe hue)

1. **`zaffy-ai-assistant` redeploy** — cache error-logging main me hai par deployed
   function v28 usse pehle ka hai. Iske bina cache tootegi to phir se chup-chaap
   tootegi (wahi jo pichle hafte hua). Deploy `npm run functions:deploy` se hota hai
   aur usme Supabase CLI login chahiye — main sandbox se nahi kar sakta.
2. **`EXPO_PUBLIC_RAZORPAY_KEY_ID`** — missing hai. App me payment flow isके bina
   nahi chalega.
3. **R2 ke 5 secrets** — `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`,
   `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL`. Abhi `product-images` Supabase Storage
   bucket hai (5 MB, MIME-limited — theek hai), par R2 wala code likha hua hai aur
   keys ke bina 500 dega. **Note:** abhi app me koi code R2 ko call nahi karta
   (grep se confirm) — to ye tab tak blocking nahi jab tak media upload ship na ho.

### SMS OTP (Task O — abhi bhi blocked)

Ledger live hai, **zero attempts recorded**. Matlab hook invoke hi nahi hua, ya
invoke hua aur ledger write fail hui — dono me farq sirf ledger se pata chalega,
aur ledger khaali hai. Isliye main koi wajah nahi bata sakta; ye guess hota.

Agla step wahi hai: ek asli OTP maango. Agar 502 aaye to ledger me ek row aani
chahiye — wahi row batayegi Fast2SMS ne kya kaha.

### Launch se pehle (dashboard, ~45 min total)

4. **Email rate limit 2/hour** → Resend SMTP (10 min). 50 log aayen to 48 ko code
   nahi milega.
5. **Razorpay live vs test mode** — key set hai, mode pata nahi (2 min).
6. **`sms_autoconfirm=false` + `rate_limit_sms_sent=5`** — par **OTP deliver hone ke
   baad hi**, ulta karne se phone login mar jaayega.

---

## 4. Jo maine jaan-boojh ke nahi kiya

- **Koi table/functions delete nahi kiye.** Sab additive + revoke.
- **`authenticated` ke write grants nahi chhede** — 073/074 dono me explicit
  re-grant hai, kyunki PUBLIC revoke karne se signed-in writes bhi chali jaati.
- **`get_ad_pricing()` ka revoke wapas liya** — 075 me pehle isse bhi band kiya tha,
  par `MerchantAdsScreen` ise `Promise.all` me call karta hai (aaj ke rates dikhane
  ke liye). Live revert kiya, file correct ki, aur ye galti pakadne ke liye gate me
  rule daala — ab koi aisa revoke build fail kar dega jo user client tod de.

---

## 5. Naya gate (jo ye dobara nahi hone dega)

`npm run verify` me **9th gate**: `scripts/check-grant-hygiene.mjs`, 5 rules:

1. `revoke … from anon` bina `PUBLIC` → no-op hai, fail
2. revoke ke baad `CREATE OR REPLACE` → ACL reset, fail
3. anon ko TRUNCATE → fail
4. nayi table bina apne revoke → fail
5. aisa revoke jo user client ka `.rpc()` tod de → fail

070 se pehle ki files **number se** grandfathered hain, list se nahi — list me agla
file add karne ka lalach hota hai, number rule batata hai.

13 tests checker ko hi test karte hain — har rule ko fire karke dikhaya. Ye likhte
waqt checker me hi do bug mile:

- `\bPUBLIC\b` `i` flag ke saath `public.` schema qualifier se match kar raha tha —
  matlab jis bug ke liye rule likha tha, usi file par "sab theek" bol raha tha.
- comment stripper `$$` body ke andar semicolon wale comment par asli SQL kha raha tha.

**Ek gate jo apne hi bug par "all good" bole, na hone se bura hai — kyunki khoj ruk
jaati hai.**

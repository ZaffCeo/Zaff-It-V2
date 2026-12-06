# App structure — alag apps ya ek app?

**Likha: 2026-12-06.** Numbers repo se liye hain, opinion se nahi.

---

## 1. Aaj kya hai (measured)

**Ek app hai, ek hi codebase, ek hi build.** Andar role ke hisaab se root badalta hai.

```
apps/mobile/                     ← poora app ek hi hai
└── src/screens/
    ├── customer/   50 screens · 20 279 lines   ← asli app
    ├── admin/       6 screens ·  2 698 lines
    ├── merchant/    6 screens ·  3 524 lines
    └── rider/       3 screens ·  1 816 lines
```

`RootNavigator.tsx` me login ke baad `role` dekh kar ek root chunta hai:

| role | root | kaise |
|---|---|---|
| customer | `CustomerRoot` | guest bhi browse kar sakta hai |
| merchant | `MerchantRoot` | hard wall |
| rider | `RiderRoot` | hard wall |
| admin | `AdminRoot` | hard wall |

**Matlab: tumhare paas aaj hi "chaar apps" hain** — ek hi install me, ek hi Play Store listing me.
Ye ek design choice hai, aur ye galat nahi hai.

---

## 2. Alag apps ke asli fayde aur nuksan

### Fayde (jo log batate hain)

| Fayda | Kitna asli hai yahan |
|---|---|
| **Chhota download** | Asli. Par 20k/1.8k lines ka farq ~1–2 MB build me hai — Makrana ke liye matter nahi karta |
| **Rider app simple** | Asli. Rider ko 50 customer screens nahi dikhni chahiye — **par aaj bhi nahi dikhti**, role root hi badal deta hai |
| **Alag Play listing** | Asli. "ZAFF Rider" alag pehchanta jata hai. Note: ₹1 700 **ek baar per developer account** hai, per listing nahi — par 12 testers × 14 din **har naye app par** lagta hai |
| **Alag permissions** | Asli. Rider ko location always-on chahiye; customer ko nahi |

### Nuksan (jo log nahi batate)

| Nuksan | Kitna bura hai |
|---|---|
| **Chaar build, chaar listing, chaar review** | 12-testers × 14-din rule **har naye app** par lagta hai (personal account, 13 Nov 2023 ke baad bana) → 3 hafte × 4 = **3 mahine**. Registration fee ₹1 700 sirf ek baar |
| **Catalogue/checkout ka code duplicate** | Cart, pricing, order status, i18n (753 keys × 4 locales) — sab share hota hai. Alag app = ya duplicate, ya monorepo me shared package (aur wo kaam) |
| **Har bug 4 jagah fix** | Aaj ek fix = sab role theek. Alag app me 4 PR |
| **Rider ka phone** | Rider aksar wo banda hai jiske paas jagah kam hai. Usko *do* app manage karne ko kehna (merchant + rider) ulta padta hai |
| **Test matrix** | 262 tests abhi ek app ke hain. Alag app = har app ke tests, har app ka CI |

### Ek baat jo log bhool jaate hain

**Merchant aur admin ko app chahiye hi nahi — browser chahiye.**

- Merchant dukaan me baith kar laptop/tablet par kaam karta hai. Mobile par 30 products ki inventory manage karna torture hai.
- Admin ops board PC par chahiye — orders, zones, COD vault, approvals. Ye mobile par karna galat tool hai.

Aur repo me **web build already hai** (`expo export --platform web` → Cloudflare Workers par live).
Matlab alag "merchant app" likhne ki zaroorat nahi — **wahi app web par kholo, aur web-role route banao.**

---

## 3. Recommendation — 3 app, 1 codebase

| # | Kaun | Kahan | Kab |
|---|---|---|---|
| **1** | **Customer** | Mobile app (Play Store) + web link | abhi |
| **2** | **Rider** | Mobile app (alag Play listing) | pilot ke baad, jab 4+ rider ho |
| **3** | **Merchant + Admin** | **Web dashboard** (PC/tablet) — koi app nahi | abhi se |

### Kyun rider alag, par merchant/admin nahi

**Rider alag kyun:**
- Rider ka phone = uska tool. Ek hi kaam: task lo, deliver karo, OTP do.
- Usko **background location** chahiye (app band hone par bhi tracking) — customer app me ye permission maangna galat hai
- Alag listing se rider ko "ZAFF Rider" milta hai, aasan.
- Rider screens sirf 1 816 lines — alag app banana sasta hai

**Merchant/admin web kyun:**
- PC par bada table, ek saath 20 orders dikhein, print ho sake
- Merchant ka dukaan me pehle se computer/printer hota hai
- Admin ko kahin se bhi ops dekhni ho — laptop
- Web build **already hai**, sirf web-role routing chahiye
- **Koi Play Store nahi = ek bhi rupee nahi**

**Admin ka "mobile app" kyun nahi:**
- 6 screens hain — Approvals, Merchants, Ops Board, Vault, Zones, Catalog Review
- Ye **sochne wale** kaam hain, tap-karne wale nahi. Chhoti screen par COD vault verify karna galti invite karta hai
- Admin sirf tum (aur max 2 log) ho. Web hi kaafi hai
- ⚠️ **Admin ko web par kholne se pehle** ek security step chahiye: admin route web par **role-gated** aur **device-bound** ho (ek admin session = ek device), warna browser me admin token ka khatra customer app se zyada hai

---

## 4. Stage plan (kuch bhi delete nahi hota)

| Stage | Kya | Kaam | Kyun abhi |
|---|---|---|---|
| **S1** | **Web role routing** — merchant aur admin mobile app ke bajaye web par kholo | 1–2 pass | Mehnga build nahi, PC par asli productivity, ₹0 |
| **S2** | **PWA** (manifest + service worker + icons) | 1 pass | Customer "install" kar sake, Play ka 3 hafte na rukna pade |
| **S3** | **Rider app alag** (`apps/rider`) — wahi shared package, sirf rider screens | 2–3 pass | Jab 4+ rider ho; tab tak ek hi app me rider root kaafi hai |
| **S4** | Customer app Play Store par | Play Console + 12×14 din\* | Calendar time, S2 ke baad shuru |

\* **12 testers × 14 din** sirf **personal developer accounts** par lagta hai jo **13 Nov 2023 ke baad** bane. Organisation account ho to ye rule **nahi** lagta — S4 ka time 3–4 hafte se **2–5 din** ho jata hai. ₹1 700 registration **ek baar** hai, per app nahi.

**Aaj kuch delete nahi hoga.** Merchant/rider/admin screens waise hi rahenge —
web par wahi screens khulengi. Baad me `apps/rider` bana to screens wahin move hongi,
par tab tak kuch nahi tootta.

---

## 5. Web par login — aur ek bug jo yahan mila

**Pehle jo maine maana tha wo galat tha.** Maine likha tha "web par session
`localStorage` me jaata hai". Code padha to pata chala: `core/api/supabase.ts`
**har platform** par `ExpoSecureStoreAdapter` lagata tha, aur uske `catch` blocks
error chup-chaap nigal lete the.

`expo-secure-store` ka **web par koi implementation hai hi nahi** — har call throw
karti hai. Matlab web build me `getItem` hamesha `null` deta tha, session kabhi
restore nahi hota tha: **sign-in ek baar chalta, reload par logout**. Koi log
nahi, koi error nahi — kyunki failure "handled" thi.

Fix (Pass 38b): `Platform.OS === 'web' ? webStore : ExpoSecureStoreAdapter`.
`localStorage` browser me, SecureStore native me (encrypted). Guard test
`__tests__/web-session-storage.test.ts` isko pin karta hai.

Ab jo **baaki** hai: `localStorage` encrypted nahi hota — matlab:

- Merchant ke laptop par session reh jaata hai → shared dukaan computer par khatra
- Admin ke browser me admin token → **sabse bada risk**

Iske liye S1 me ye chahiye (session ab kaam karta hai, par usse **sanbhalna** padega):
- [ ] Merchant/admin web login ke baad **idle timeout** (30 min) — session khud band
- [ ] Admin ke liye **2FA (TOTP)** — `mfa_totp_enroll_enabled` already `true` hai
- [ ] Admin route web par **allowlist** — sirf tumhare device/browser
- [ ] "Logout from all devices" button (Supabase `signOut({ scope: 'global' })`)

**Ye S1 ka hissa hai, baad ka nahi.** Admin panel web par kholna aur login security
baad me sochein — ye sabse aam galti hai.

---

## 6. Seedha jawab

> **Rider, seller, customer teen alag app nahi chahiye. Do chahiye:**
> **Customer app + Rider app.** **Seller aur Admin ke liye app nahi — web dashboard.**
>
> Aaj ek hi app me chaaron hain, aur wo **galat nahi hai** — par merchant ko mobile
> par inventory chalana galat tool hai, aur admin ko chhoti screen par COD verify
> karna khatarnak hai. Web build already maujood hai; use role-route karna 1–2 pass
> ka kaam hai.

**Order:** S1 (web roles) → S2 (PWA) → customer Play Store → S3 (rider app), jab riders 4+ ho.

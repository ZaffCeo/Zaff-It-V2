# Kitne apps? — 3 (customer / seller / rider), 2, ya kuch aur

Sawaal: **teen alag apps (user, rider, seller), ya do apps (seller+rider ek, user ek), ya kuch aur?**

Chhota jawab: **do apps — Customer (jisme seller ka Business tab hai) + Rider.** Seller
ka alag APK abhi mat nikaalo. Neeche kyun, aur "kuch aur" me kya options hain.

> Scale/research wala version — Play background-location policy, Expo push limits,
> OSM tile policy, RLS numbers — `docs/INFRA_SCALE_OPTIONS.md` me hai (visual board:
> `docs/infra-options-board.html`). Ye doc sirf app-count ka faisla hai.

Ye doc repo ki asli haalat par hai (`docs/SELLER_RIDER_APP_GAPS_2026-11-26.md`), idea par nahi.

---

## 1. Aaj kya sach hai (evidence)

| Fact | Kahan se |
|---|---|
| Seller APK me **shopping nahi hai** — na store, na product, na cart, na checkout | `variants/seller` → `SellerApp` (6 merchant tabs only); bundle probe: `StoreDetail` 0, `CartCheckout` 0 |
| Customer app me **Business tab already hai**, sirf `merchant` role wale ko dikhta hai | `CustomerApp.tsx` → `holdsMerchantRole` → `BusinessTabs` |
| Seller app ka role gate **toota hua tha** (JWT `role` padh raha tha), ab fix | commit `a396321` |
| Rider ko **background location** chahiye (duty, live tracking) | `app.config.ts` rider-only permissions + `FOREGROUND_SERVICE_LOCATION`, `ACCESS_BACKGROUND_LOCATION` |
| Rider Play par nahi, sideload APK hai | `docs/THREE_APPS.md` |
| Admin console web par hai, app nahi | `variants/web` |
| Teen variant ek hi codebase se ban sakte hain, isolation gate ke saath | `metro.config.js`, `check-variant-isolation.mjs` |
| Seller ke paise/invoice wale surfaces **abhi nahi hain** (145 payouts, 144 GST — held) | `infrastructure/database/144,145` |

Do baatein isse nikalती hain:

1. **Seller alag app maangta hai to usme shopping hona hi padega** (round-30 requirement:
   *"seller dukaan chalate hue doosri dukaan se khareed bhi sake"*). Aur jab shopping
   aa gayi, to wo customer app + Business tab hi hai — do listing, ek hi app.
2. **Rider alag app ka poora haqdaar hai** — background location, duty state, cash in
   hand, handover OTP. Ye customer app me daalne layak nahi (neeche kyun).

---

## 2. Chaar options

### A. Teen apps — customer / seller / rider
Packaging ready hai (3 package id, 3 EAS profile, isolation gate). Par:

- seller APK aaj customer app se **behtar kuch nahi** dega — bilkul same features, alag naam;
- **3 Play listing, 3 signing key, 3 EAS project, 3 OTA channel, 3 support surface**;
- har release ×3, har bug ×3, har "ye customer app me chal raha hai seller me nahi" ticket ×3;
- deep link `zaffit://order/123` teenon me registered → Android chooser.

Seller APK tab justified hota hai jab usme wo cheezein hon jo customer app me nahi hongi:
payouts, GST invoice, returns/refund, printer, staff accounts, "new order" alarm. Usme
se **kuch bhi shipped nahi** hai aaj (145/144 held).

### B. Do apps — **Customer (Business tab ke saath) + Rider** ← recommendation
- Customer APK: shopping + Business tab (role-gated, server-authoritative `my_roles()`).
  Shopkeeper wahi app install karta hai jo wo already use karta hai; ek hi app me
  khareedta bhi hai aur dukaan bhi chalata hai.
- Rider APK: alag, sideloaded, background location ke saath.
- Ek hi Play listing, ek signing key, ek OTA channel for the shopping app; rider ka apna.

Trade-off: seller ko "business" ke liye alag icon nahi milta. Makrana pilot me ye
problem nahi hai — dukaan wala apne phone par hi kaam karta hai, aur Business tab
first screen par badge ke saath baithta hai (pending orders ka count).

### C. Do apps — customer + (seller **aur** rider ek saath)
Ye sabse mehnga option hai:

- Rider APK me background location + `FOREGROUND_SERVICE_LOCATION` maangna padta hai.
  Wahi APK shopkeeper install karega → Play ka **restricted-permission review** poore
  app par lagta hai, aur shopkeeper ko "ye app meri location background me kyun leta
  hai" ka jawab dena padta hai.
- Seller ka din (orders, khata, stock) aur rider ka din (duty, pickup, OTP, cash) me
  **ek bhi screen shared nahi** hai — ek app me do alag apps rakhne ka matlab hai
  dono ke permissions, dono ke crashes, dono ke reviews.

Reject.

### D. Ek hi app sabke liye (omnibus)
Technically sabse simple: ek APK, role ke hisaab se tabs. Par pilot me bhi:

- background location permission poore app par (same problem as C);
- customer app ka size aur permission list rider ke liye badhta hai;
- "customer ke APK me rider ka code hai" wala hole jo is repo ne pehle hi ek baar
  khola tha (`App.tsx` ka ternary → bundle me rider screens leak, `THREE_APPS.md`).

Sirf tab theek jab rider ko background tracking ki zaroorat na ho — wo hai.

### E. "Kuch aur": Customer APK + Rider APK + **seller web console** (PWA)
Mere hisaab se teesra best:

- Seller ke liye app nahi, **browser** — dukaan ke tablet/laptop par khulta hai;
- Play review nahi, update turant (wohi Cloudflare Worker jo admin console chalata hai);
- dukaan ka kaam bada screen maangta hai (orders list, stock, khata) — phone se better;
- kamzori: camera/photo upload (web se hota hai), printer (WebUSB/Bluetooth), aur
  "app jaisa" feel nahi.

Ye tab strongest hai jab 10+ dukaan aayengi aur unme se kuch desktop/tablet par kaam
karengi. Pilot me B kaafi hai; E ko B ke upar add kiya ja sakta hai (Business tab
waise hi rahega, web optional).

---

## 3. Comparison

| | A: 3 apps | **B: 2 apps (cust+seller, rider)** | C: 2 apps (cust, seller+rider) | D: 1 app | E: 2 apps + seller web |
|---|---|---|---|---|---|
| Play listings | 3 | **2** | 2 | 1 | 2 |
| Signing keys / EAS projects | 3 | **2** | 2 | 1 | 2 |
| Releases per change | 3 | **2** | 2 | 1 | 2 (+web deploy) |
| Rider background-location review | rider only | **rider only** | poore seller+rider app par | poore app par | rider only |
| Seller shopping (round-30) | ❌ | ✅ | ✅ | ✅ | ✅ |
| Seller-only surfaces (payouts/invoice) | future | **future** | future | future | best fit |
| Naya code chahiye | seller features | **~zero (Business tab already hai)** | do apps ek me | medium | web screens |
| Pilot ke liye effort | high | **lowest** | high | low-medium | medium |

---

## 4. Recommendation (B), step by step

Aaj ka code B ke liye 90% taiyaar hai:

1. **`src/variants/seller/index.ts` → `CustomerApp`** (ek line). Seller build = customer
   app + Business tab. Isse "seller shop nahi kar sakta" band ho jaata hai.
2. **Isolation gate ka rule badlo**: abhi wo sirf "kya nahi hona chahiye" check karta hai
   (`seller` bundle me `CustomerApp` na ho). Naya rule: *seller bundle me shopping stack
   **hona** chahiye, rider/admin **nahi***. Warna gate phir wahi galti karayega jo usne
   pehle ki thi (galat rule ke saath "ok").
3. **Seller listing publish mat karo** jab tak payouts (145) + invoices (144) nahi aate.
   Tab tak `seller-preview` profile internal testing ke liye rakho — build hota rahe,
   ship na ho.
4. **Rider APK waise hi** — sideload, apna EAS project, apna update channel.
5. **Deep link**: ek hi scheme theek hai jab tak rider public nahi hota; uske baad
   `zaffit://` par Android chooser dikhega — tab rider ke liye alag scheme ya
   `https://zaff.it/...` App Links.
6. **Push**: do apps = do Expo projects (ya ek project, par tab `device_tokens.expo_project_id`
   likhna padega) — `docs/SELLER_RIDER_APP_GAPS_2026-11-26.md` §6.2.

Ek line me: **customer + rider do apps; seller abhi customer app ka Business tab hai;
seller ka alag APK tab banayein jab usme wo cheezein hon jo customer app me nahi hain.**

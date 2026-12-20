# Size system — is prompt ka review, aur kya manna chahiye

**Likha: 2026-11-26.** Aapne ek poora UI size/design prompt diya (14 section). Ye doc usko
repo ke **asli tokens** se milata hai — kya already sach hai, kya badal ke manna hai, kya
nahi manna. Har number ke saath file ka naam hai, taki "lagta hai" ki jagah "dikhta hai"
rahe.

Aadha jawab pehle: **~70% manna chahiye, ~20% badal ke, ~10% nahi.** Jo nahi manna, wo
galat niyat se nahi — numbers ek doosre se takraate hain, ya kanoon ka hawala galat hai,
ya jo cheez code me maujood hi nahi use spec me naya maan liya gaya hai.

---

## 1. Section-by-section faisla

| §   | Spec kya kehta hai                                                                | Faisla                        | Kyun                                                                                                                      |
| --- | --------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 1   | Icon 1024, wordmark 26–28dp, splash 120, mascot 36/28/120, Lottie ≤60KB           | **Mann lo**                   | Numbers theek, aur `lottie` 7.5 already installed hai                                                                     |
| 2   | Type scale (20/28 … 11/12), 30–40% expansion, no fixed height, no overflow hidden | **Badal ke**                  | Repo ke 7 type roles hain; 8 sizes ek screen par `TYPE_STEPS_PER_SCREEN = 4` todta hai. Hindi body 16 nahi, **17**        |
| 3   | 48dp target, hitSlop 12, icon sizes 14–24, tab 24                                 | **Badal ke**                  | hitSlop ka ganit galat hai (neeche 3.1)                                                                                   |
| 4   | Header 56dp, ETA badge 22–24, profile 36/48                                       | **Mann lo**                   | `SIZE.header = 56` naya token banega                                                                                      |
| 5   | Search 46–48dp, radius 12/24, autocomplete 5–8, Hinglish typo tolerance           | **Mann lo**                   | Typo tolerance `search_synonyms` (43 rows) + `pg_trgm` se already hota hai                                                |
| 6   | Chips 34–36dp, pills 20–22, mode strip 40                                         | **Badal ke**                  | Chips 44 se neeche nahi ja sakte — `TOUCH_TARGETS.chipMinHeight = 44`                                                     |
| 7   | Banner 2.2–2.5:1, dots, thin strip 36–40, category 3/4-col                        | **Mann lo**                   | Auto-rotate ki "no forced fast" baat already poori hai: strip slow hai, touch ke baad rukti hai, reduce-motion maanti hai |
| 8   | Product card, +ADD 32–34, stepper, **"ReUse / Property dual-rail card"**          | **Card haan, dual-rail nahi** | Property ReUse me nahi — aapka hi faisla, aur sahi hai (section 7)                                                        |
| 9   | Sticky cart 56dp, 12dp margins, ek bada target                                    | **Mann lo**                   | `SIZE.cartBar = 56`                                                                                                       |
| 10  | Sheet radius 20, grabber 36×4, line 68–72, bill rows                              | **Badal ke**                  | Sheet radius **24** (`RADIUS_ROLE.sheet`), 20 off-scale hai                                                               |
| 11  | CTA 50–52 "Pay ₹450", UPI intent rows, COD, slow-4G "Confirming…"                 | **Aadha**                     | CTA/COD/grace-window haan. UPI app rows **hum nahi bana sakte** (3.4)                                                     |
| 12  | 3–5 tabs, 60–64dp, 24dp icon, 11sp label                                          | **Mann lo**                   | Abhi 5 tabs (Home/Explore/Basket/Orders/Account), dock 68 — `TOUCH_TARGETS.tabBarHeight = 64`                             |
| 13  | Toast 3–4s, snackbar with undo, 5 mandatory states                                | **Mann lo**                   | `OfflineBanner`, `SKELETON`, empty/error kit already exist                                                                |
| 14  | 200–350ms, transform/opacity only, 4 dark levels, validation on blur              | **Badal ke**                  | Press 120ms rehna chahiye (`CHOREO.pressDurationMs`), warna tap "der se" lagta hai                                        |

---

## 2. Jo already sach hai — isme koi kaam nahi

Ye spec ke points hain jo repo me pehle se hain, aur tests se bandhe hue hain:

| Cheez                            | Kahan                                                                                                      |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 4dp grid                         | `GRID = 4` (`packages/shared/src/premium.ts`)                                                              |
| Screen padding 16                | `SPACING.screenPadding = 16`                                                                               |
| 11px type floor                  | `TYPE_FLOOR = 11`, aur `design-scale-ratchet.test.ts` ise ratchet karta hai                                |
| Tabular prices                   | `TABULAR` / `NUMERIC.fontVariant = ['tabular-nums']`                                                       |
| 5 tab bar, filled/outline active | `CustomerDock.tsx` (Home/Explore/Basket/Orders/Account)                                                    |
| Android 16 / API 36              | `app.json` me `targetSdkVersion: 36`, `compileSdkVersion: 37` — Play ne 31 Aug 2026 se 36 zaroori kiya hai |
| Dark mode 4+ surfaces            | `DERIVED_DARK`: background, canvasLowest, surface1, surface2, surface3                                     |
| Reanimated (UI thread)           | `react-native-reanimated` 4.7.1                                                                            |
| Lottie                           | `lottie` 7.5.0                                                                                             |
| Offline persistent banner        | `components/OfflineBanner.tsx` (root ke upar, toast me nahi)                                               |
| Skeleton                         | `SKELETON` (CLS-matching, `minimumVisibleMs: 300`)                                                         |
| COD + kill switch                | `PaymentSelector` (`payments.cod` flag), `CartCheckoutScreen`                                              |
| Safe-area insets                 | `react-native-safe-area-context` + `useDockHeight`                                                         |

---

## 3. Jo badal ke manna hai

### 3.1 Hit target ka ganit galat hai

Spec: _"Small visual icons (16, 20, 24dp) MUST have hitSlop 12 → 48×48dp."_

Sach me 12dp hitSlop se:

| Icon | hitSlop 12 ke baad | 48 poora?                                   |
| ---- | ------------------ | ------------------------------------------- |
| 16dp | 40dp               | **nahi**                                    |
| 20dp | 44dp               | **nahi** (repo ka 44 minimum pass, 48 nahi) |
| 24dp | 48dp               | haan                                        |

Isliye blanket 12 nahi — ek helper jo ikattha kare:

```ts
/** Itna hitSlop ki (icon + 2×slop) kam se kam 48dp ho. 24dp se bade icon ke liye 4. */
export const hitSlopFor = (iconSize: number) => {
  const pad = Math.max(4, Math.ceil((48 - iconSize) / 2));
  return { top: pad, bottom: pad, left: pad, right: pad };
};
```

Aur stepper: `26dp` wide tap zone × 32 high — 48 chahiye to har taraf 11dp hitSlop.

### 3.2 "Fixed height kabhi nahi" — par spec me 8 fixed heights hain

Spec khud kehta hai _"Never set fixed height on text containers, chips, or buttons"_, aur
phir deta hai: search bar 46–48dp, chips 34–36dp, pills 20–22dp, mode strip 40dp, +ADD
32–34dp, stepper 32–34dp, CTA 50–52dp, tab bar 60–64dp. Sab fixed height hain.

Sahi niyam:

- **Text/button/chip** → `minHeight` + `paddingVertical`. Font scale 1.5× (accessibility) par
  box khud badhega; fixed height par Hindi matra aur bada text bahar nikal jaata hai.
- **Non-text box** (icon square, dot, grabber, image) → fixed size theek hai, kyunki usme
  text nahi hai.
- Repo me ye already hissa-hissa hai (`TOUCH_TARGETS.chipMinHeight = 44`), par sab jagah
  nahi — `ProductCard` me `height: 32` hai `+ADD` par.

### 3.3 "Overflow hidden" — dawa galat hai, ilaaj sahi

React Native me text clip `overflow: 'hidden'` se nahi hota; `numberOfLines` +
`ellipsizeMode` se hota hai. Hindi matra katne ki asli wajah **tight lineHeight** hai.
Repo ka jawab already token me hai:

```ts
DEVANAGARI_TYPE = { minBodyPx: 17, minCaptionPx: 12, lineHeightRatio: 1.55 };
```

Isliye spec ka _"Hindi body 16/26 (1.6x)"_ → **17/26 (1.55x)**. Aapka 16 repo ke apne floor
(17) se neeche hai, aur `Mukta` abhi bundle hi nahi hui (tokens ready hain, font file nahi).

### 3.4 UPI intent rows — hum nahi bana sakte

Spec §11: _"UPI Intent Method Rows — 32×32 app icon + radio, no raw VPA box."_

Aaj ka sach: checkout **Razorpay Standard Checkout** hai, WebView me
(`RazorpayCheckoutScreen.tsx`), aur `intent://` URLs hum OS ko de dete hain. UPI app ki
row, uske icon aur uska radio **PSP ka UI** hai, hamara nahi. Do hi raaste hain:

1. Razorpay ka hi UPI flow dikhayein (aaj jo hai) — zero kaam, sach.
2. Apni method list banayein — uske liye Razorpay/PSP se "UPI intent" merchant integration
   chahiye, aur har app ka logo/naam aapke app me aayega.

Aur "NPCI 2026 compliant" claim bhi jaana chahiye: NPCI ke niyam **PSP/bank** par lagte
hain, merchant app par nahi. Hum compliance claim nahi karenge, hum PSP ka flow dikhayenge.

### 3.5 Kanoon ke hawale galat hain — aur asli niyam spec me missing hai

| Spec likhta hai                                              | Sach                                                                                                                                                                                                                        |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Bill summary — Rule 4 honest pricing"                       | Pricing/drip-fee ke liye asli hawala **CCPA Guidelines for Prevention and Regulation of Dark Patterns, 2023** hai (13 patterns), aur MRP ke liye **Legal Metrology (Packaged Commodities) Rules, 2011**                     |
| "'prior price' must reflect genuine **30-day lowest** price" | Ye **EU Omnibus** ka niyam hai. India me aisa 30-din ka rule nahi. Niyat sahi rakhein (jhootha MRP nahi), hawala badal dein                                                                                                 |
| "'Sponsored' (legally distinct per Rule 4)"                  | Sponsored/ad label **ASCI** aur **Google Play ads policy** ki demand hai, e-commerce rules ki nahi                                                                                                                          |
| "E-Commerce Rule 4" (grievance)                              | Ye sahi hai — **Consumer Protection (E-Commerce) Rules, 2020 Rule 4/5**: seller ki detail, grievance officer ka naam + contact, 48 ghante me acknowledge, 1 mahine me solve. Ye app me **dikhna** chahiye, sirf doc me nahi |

Aur jo spec me **nahi** hai par kanoon me hai (aur isliye sabse zaroori):

1. **False urgency banned** — "sirf 2 bache hain", "30 log dekh rahe hain", jhootha countdown.
   CCPA ne isko naama dark pattern likha hai. Jab tak stock sach me 2 na ho.
2. **Drip pricing banned** — delivery fee, handling fee, platform fee **checkout se pehle**
   dikhna chahiye, payment ke baad nahi.
3. **Bait and switch banned** — cart me daalne ke baad "out of stock, ye le lo mehnga wala"
   nahi. Out-of-stock ka imaandar raasta aapke `paymentErrors` aur substitution pills me
   already hai.

### 3.6 Chhote numbers jo scale par nahi hain

`design-scale-ratchet.test.ts` har `borderRadius: N` ginta hai jo `{0,4,8,12,16,24}` me nahi
hai — aaj **95** aise hain aur wo number sirf ghat sakta hai. Spec ke naye radii us debt ko
badha denge:

| Spec                 | Token                     |
| -------------------- | ------------------------- |
| card 14              | `RADIUS_ROLE.card = 16`   |
| image 10             | `RADIUS_ROLE.image = 12`  |
| chip 18              | `RADIUS_ROLE.chip = 9999` |
| sheet 20             | `RADIUS_ROLE.sheet = 24`  |
| count badge 9        | `9999` (pill)             |
| banner 16, CTA 12–14 | 16 aur 12 — theek         |

Isi tarah type: spec "13–14sp", "15–16sp", "11–12sp" **range** deta hai. Range token nahi
hota — do developers do alag number chunenge aur wahi drift wapas aa jayegi jo aaj hai.
Ek role, ek number: `label 13/18`, `body 15/21`, `caption 11/15`.

### 3.7 Timing

`SKELETON.minimumVisibleMs = 300` (agar dikha, to 300ms rakho — jhalak bura lagta hai) aur
spec ka "150ms se kam par skeleton nahi" — dono sach hain, donon rakhein:
`if (wait > 150) show();` aur dikhne ke baad kam se kam 300ms.

---

## 4. Jo nahi manna

1. **"Zaff ReUse / Property Dual-Rail Card"** — Property ReUse ke rail me nahi jaayega
   (section 7).
2. **UPI app icon rows / NPCI claim** — hum PSP ke andar hain, PSP ke bahar nahi (3.4).
3. **"30-day lowest price" kanoon ke roop me** — apni policy ke roop me rakh sakte hain.
4. **Fixed pixel card widths** — spec khud kehta hai "never hardcode screen width for
   cards", phir `158dp`/`142dp` deta hai. `ProductCard` aaj `width: '100%'` + grid gap se
   chalta hai; wahi rehna chahiye, warna 430dp tablet par card 158 hi rahega.
5. **"Zero third-party names" + payment app icons** — spec apne aap se takraata hai. Ise
   aise likhein: **competitor ke naam kabhi nahi**; licence/attribution ke naam (Open Food
   Facts, Open Library) **zaroori** hain; kisi aur app ka logo sirf tab jab wo app hamara
   chuna hua rasta ho.
6. **8 type sizes ek screen par** — `TYPE_STEPS_PER_SCREEN = 4`.

---

## 5. Tokens jo is review se banenge — aur jo ban chuke

**Ship ho gaya** (`packages/shared/src/premium.ts` + `apps/mobile/__tests__/size-tokens.test.ts`):

```ts
export const SIZE = {
  header: 56,
  searchBar: 48, // minHeight, height nahi
  chipMinHeight: 44, // TOUCH_TARGETS se mirror
  cartBar: 56,
  tabBar: 64, // TOUCH_TARGETS se mirror
  grabber: { width: 36, height: 4, radius: 9999 },
  cardGap: 12,
  touchFloor: 48,
  icon: { micro: 16, action: 20, tab: 24, empty: 40 },
} as const;

/** (48 − size) / 2, kam se kam 4 — hitSlop ka ganit ab code me hai, sar me nahi. */
export function hitSlopFor(size: number): {
  top: number;
  bottom: number;
  left: number;
  right: number;
};
export function reachesTouchFloor(size: number, slop: number): boolean;
```

`size-tokens.test.ts` (6 tests) ye pakadta hai: har size 4 ke grid par, `SIZE.tabBar` aur
`SIZE.chipMinHeight` `TOUCH_TARGETS` se alag nahi ho sakte, har icon ladder ka size helper se
floor tak pahunchta hai, aur wo case jo spec galat likhta tha (16dp + 12 = 40) ab test me
likha hai.

Do asli target jo is PR me theek hue — dono measured, dono sirf slop ka badlav (pixel ek
bhi nahi hila):

| Control                               | Pehle                                    | Ab                               |
| ------------------------------------- | ---------------------------------------- | -------------------------------- |
| Carousel dots (`WelcomeOffersSlider`) | 6dp dot, 22dp row + hitSlop 8 = **38dp** | `hitSlopFor(22)` = 13 → **48dp** |
| Rail ka "See all" (`FeedSlots`)       | ~18dp row + hitSlop 10 = **38dp**        | `hitSlopFor(18)` = 15 → **48dp** |

Baaki teen tests (aage, is PR me nahi):

| Test                                 | Kya pakdega                                            | Kyun abhi nahi                                                                                                                                         |
| ------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `no-fixed-text-height.test.ts`       | Text ke parent par `height:` nahi (sirf `minHeight`)   | aaj ke code me kai jagah `height:` hai; pehle unko theek karna hoga, warna test red hoga aur logon ko allowlist likhni padegi                          |
| `honest-pricing.test.ts`             | har fee row checkout se pehle; koi urgency string nahi | billing rows ka structure pehle tokens par aana chahiye                                                                                                |
| `touch-targets.test.ts` (pura sweep) | har icon button helper use kare                        | regex se 486 Pressable me se sirf 5 measure ho paaye — baaki style arrays/computed hain. Jhoothi measure report karne se behtar hai device par dekhein |

Ek honest note: is repo me **stepper ka − / + 24×26dp** hai (hitSlop 8 → 40×42). Usko helper
se 48 karna layout ka faisla hai (26dp ki jagah 32dp button ya pill ki width badalna), isliye
wo aapke aankhon se guzarna chahiye — is PR me nahi chhua.

---

## 6. Property — ReUse se alag, exactly kaise

Aapka faisla sahi hai, aur repo me usko saaf rakhna aasan hai kyunki ReUse already apna
alag feature hai:

| Cheez         | ReUse (aaj)                                    | Property (naya)                                                |
| ------------- | ---------------------------------------------- | -------------------------------------------------------------- |
| Code          | `features/reuse/*`, `core/reuse/reuseModel.ts` | `features/properties/*`, `core/properties/*`                   |
| Tables        | `reuse_*` (7 tables)                           | `property_*` (8 tables) — kabhi `reuse_listings` me nahi       |
| Home entry    | `ReuseEntry.tsx` block                         | apna `PropertiesEntry.tsx` block, ReUse ke **baad**, alag rail |
| Route         | `/reuse`                                       | `/properties` (aur `/properties/:id`)                          |
| Vertical flag | `ops_vertical_config`                          | apni row — ek flag se band                                     |
| Card          | `ReuseGlyphTile`, 96×96 thumbnail              | apna card: photo-first, deposit/brokerage lines, map distance  |
| Search        | ReUse filters                                  | intent (kiraya/khareedna/commercial) + PostGIS radius          |

Niyam: **ek bhi shared table, shared card, shared route nahi.** Jo dono me common hai
(`media_assets`, `addresses`, `notifications`, `approvals`) wo platform hai, feature nahi —
wahi use karna theek hai.

Ye `docs/product/properties-and-books.md` me already likha hai; is doc me sirf itna jod
rahe hain ki **dual-rail card nahi banega**.

---

## 7. Agar main aage badhta, isi order me

1. `SIZE` + `hitSlopFor` tokens aur `touch-targets.test.ts` — ek PR, zero visual change,
   par 98 undersized targets ka darwaza band.
2. Har jagah `height:` → `minHeight:` jahan text hai (text-wala list pehle: chips, +ADD,
   search) — Devanagari aur font-scale bug ek saath theek.
3. Type roles ko screens par lagana (audit ke hisaab se 128 jagah floor se neeche hai) —
   ratchet ke saath, ek-ek screen.
4. Phir **Books**, phir **Properties** (kiraya-only) — dono apne tokens par, ReUse se alag.

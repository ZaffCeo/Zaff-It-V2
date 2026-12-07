# Code structure — rules, and why

Ye page ek hi sawaal ka jawab deta hai: **naya file kahan jaayega?** Agar aapko
har baar ye sochna pade ki kuch kahan rakhein, to structure kaam nahi kar raha.

Last arranged: **2026-12-04**

> **Audit (2026-12-07):** [`docs/FRONTEND_AUDIT_2026-12-07.md`](./FRONTEND_AUDIT_2026-12-07.md) —
> measured state of these rules, plus the gaps they don't cover. Three worth knowing before you
> start: 3.5 MB of unused icon fonts ship in the web bundle; `src/components/` (4,768 lines) is not
> in the layer model below; and 13 screens over 600 lines have no size ratchet.

---

## 1. Layers (neeche se upar)

```
packages/shared/        tokens, types, pure logic   — koi React nahi, koi I/O nahi
apps/mobile/src/shared/ ui kits, hooks, utils       — generic, kisi feature ka naam nahi
apps/mobile/src/core/   api, auth, platform         — infra: supabase client, secure store
apps/mobile/src/features/  ek feature ka data + logic  — hooks, types, uske components
apps/mobile/src/screens/  ek screen ka layout       — JSX + style, logic import karke
apps/mobile/src/i18n/   translations
```

**Rule:** ek layer sirf apne se **neeche** wali import kar sakti hai. Screen
`features` ko import karta hai; feature `screens` ko **kabhi nahi**. `depcruise`
ye gate karta hai (`.dependency-cruiser.cjs`), aur usme sirf pre-existing
warnings bachi hain.

Isi rule ki wajah se hooks ab `features/` me hain, `screens/` me nahi: ek hook
jo `screens/` me padi thi use screen import karti thi — matlab data layer view
layer ke andar band thi.

---

## 2. File kahan jaayegi — decision table

| Aap kya likh rahe hain                              | Kahan                                                                | Udaharan                                                   |
| --------------------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------- |
| Supabase call + uski state                          | `features/<area>/hooks/use*.ts`                                      | `useOrderReturn`, `useMerchantInventory`                   |
| Us feature ke types                                 | `features/<area>/types.ts`                                           | `features/rider/types.ts`                                  |
| Sirf us screen ka layout                            | `screens/<area>/*Styles.ts`                                          | `loginStyles.ts`, `servicesStyles.ts`                      |
| Do screens se zyada use hone wala UI                | `shared/ui/`                                                         | `CoreKit`, `PremiumKit`                                    |
| Ek hi screen ka chhota helper component             | usi screen file me                                                   | —                                                          |
| Koi bhi modal jo apna form/flow rakhta hai          | `screens/<area>/<Name>Modal.tsx`                                     | `InvoiceModal`, `SupportTicketModal`, `ReturnRequestModal` |
| UI kit se koi bhi cheez                             | `@/shared/ui` (barrel) se import karein, kabhi andar ki file se nahi | `import { PressableScale } from '@/shared/ui'`             |
| Kuch bhi jo React use karta hai                     | `apps/mobile/src/` ke andar                                          | —                                                          |
| Kuch bhi jo React use nahi karta, sirf math/strings | `packages/shared/`                                                   | `zCoinTiers`, `formatRupees`                               |
| Design tokens (colour, spacing, radius)             | `packages/shared/tokens`                                             | `BRAND_COLORS`, `SPACING`                                  |

**Styles kab alag karein:** jab file 400+ lines ki ho aur style block 100+ lines
ka ho. Neeche isi baat ka rule hai.

---

## 3. Jo aaj badla

| Kya                       | Pehle                                                                                 | Ab                                                   |
| ------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Screen-level hooks        | `screens/customer/orders/*.ts` (5 files)                                              | `features/customer/hooks/`                           |
| `PressableScale`          | **do** implementations — `CoreKit` (Animated) aur `PremiumKit` (Reanimated + haptics) | ek, `PremiumKit` me; `CoreKit` re-export karta hai   |
| `ServicesScreen`          | 882 lines, styles andar                                                               | 818 + `servicesStyles.ts`                            |
| `MerchantDashboardScreen` | 862 lines, styles **beech me** (view aur screen ke beech)                             | 486 + `merchantDashboardStyles.ts`                   |
| `qa-screenshots/`         | 92 PNG, 20 MB, Git me tracked                                                         | Git se bahar (`.gitignore`), disk pe safe            |
| dependency rule           | `(^                                                                                   | /)services/`—`customer/services/` pe galat lagta tha | `^src/services/` — sirf asli I/O layer |

### Pass 2 (ye wala)

| Kya                      | Pehle                                                                   | Ab                                                                                    |
| ------------------------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `OrdersAndSupportScreen` | **1379 lines**, teen modals andar (invoice 276, ticket 118, return 138) | **829 lines**; `InvoiceModal.tsx`, `SupportTicketModal.tsx`, `ReturnRequestModal.tsx` |
| Invoice share logic      | Screen ke andar `shareInvoicePdf` + `billErr` state                     | `InvoiceModal` ka apna; screen sirf lifecycle actions `footer` se deta hai            |
| `TICKET_CATEGORIES`      | hook file me (presentation, behaviour nahi)                             | `SupportTicketModal` ke paas — labels wahi render karta hai                           |
| UI kit imports           | 7 files seedha `PremiumKit`/`CoreKit`/`HomeMotion` se                   | sab `@/shared/ui` barrel se                                                           |
| Structure gate           | 4 rules                                                                 | **7 rules** — barrel-only, size ratchet, modal budget                                 |

### Pass 3

| Kya                       | Pehle                                                         | Ab                                                                                                                                  |
| ------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `AccountComplianceScreen` | **1367 lines**, teen modals andar                             | **1200 lines**; `NameEditorModal`, `LegalModal`, `DeleteAccountModal`                                                               |
| Shop by Category          | sirf home ke andar 2x3 grid, `CategoryDeepDive` par jaata tha | apna screen (`ShopByCategory`), 16 tiles, 2 tiers — `categoryTiles.ts` data + `shopByCategoryStyles.ts`                             |
| Category artwork          | —                                                             | 16 transparent PNGs, `assets/categories/`                                                                                           |
| Tests                     | 192                                                           | **197** — tile ids unique, art bundle me hai, catalogue mapping asli seed se match, tier promises pinned, tile data me koi hex nahi |

### Category tiles: design colour kaise aaya token me

Design ne 23 hardcoded hexes aur apna `ZAFF_COLORS` bheja tha. Repo ka rule hai
"ek brand hex, baaki sab derived + contrast-checked" (`packages/shared/src/palette.ts`).
Do palettes chalane se brand change par kuch screens purane rang me reh jaate hain —
isliye mapping ki:

| Design value                              | Token                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------------------- |
| `#F5A623` amber                           | `BRAND_COLORS.goldenYellow`                                                                 |
| `#FFD600` amberBright                     | `BRAND_COLORS.goldenYellowLight`                                                            |
| `#181A20` / `#6B7280`                     | `SURFACE_CREAM.textPrimary` / `.textSecondary`                                              |
| `#0C831F` + `#E6F4EA`                     | `SEMANTIC_RAMPS.success.textOnSurface` + `.surface`                                         |
| `#B45309` + `#FFF4D6`                     | `SEMANTIC_RAMPS.warning.textOnSurface` + `.surface`                                         |
| `#FDF3D7` / `#EBF4FF` / `#FCEBF1` pastels | `PASTEL` — token nahi hai (decorative, na brand na state), isliye **ek jagah** teen naam se |

Tile data me hex **nahi** hota: `backdrop: 'sun' | 'sky' | 'blush'`. Test isko
enforce karta hai (`category-tiles.test.ts` → "no tile carries a hardcoded colour").

### Pass 4 — `core/navigation/` ka god-folder

Ek folder, nau files, 2,900 lines, teen bilkul alag concerns:

| Kya tha                                                             | Kahan gaya                                                                         |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `PremiumTabBar.tsx` (918)                                           | `docks/StaffDock.tsx` — merchant/rider ka bar                                      |
| `components/ZaffTabBar.tsx` (674)                                   | `docks/CustomerDock.tsx` — customer ka bar                                         |
| `useBottomBarHeight` (dock ke andar)                                | `useDockHeight.ts` — 6 screens ek number ke liye 674-line bar import kar rahi thin |
| cart flight bus, thumbnails, visibility, 3 components (1,945 lines) | `core/cart/` — cart animation navigation ka concern nahi hai                       |

Naam ka farq bhi theek kiya: "Premium" look bata raha tha, kaam nahi. Ab `CustomerDock`
aur `StaffDock` — naam batata hai **kaun dekhta hai**.

**Naya rule 8:** `core/<folder>/` me max 8 files / 1400 lines. God-folder ratchet.

**Naya rule 9 (secret gate ka doosra half):** committed web bundle me
`service_role`, `sk_live_`, `rzp_live_` ya AWS key mile to **fail**. Ye zaroori
hai kyunki bundle ko gitleaks allowlist me rakhna pada — dekho niche.

### Gitleaks: bundle ka anon key har build par "naya secret" dikhta tha

Metro build-time par Supabase anon key JS me inline kar deta hai. Wo key **public
hai** (RLS usse protect karta hai), par har rebuild naya `index-<hash>.js` banata
hai — aur naye filename ka koi git history nahi hota, isliye gitleaks usse har
baar naya leak samajhta hai. PR #159 exactly yahi hua: ek token jo main ke bundle
me pehle se tha, ek file pehle.

Fix: `.gitleaks.toml` me **path** allowlist ki (pattern nahi). Rule 9 uska guard
hai — allowlist kabhi `service_role` na chhupaye.

### Modal nikaalne ka pattern (aage kisi bhi screen pe)

1. Screen ke state me dekho modal kya padhta hai. Jo us modal ke _andar_ use hota
   hai (jaise `billErr`), wo modal ke paas jaata hai.
2. Jo bahar ka behaviour hai (cancel/refund), wo **props** se aata hai — extract
   kiya hua component hooks import nahi karta jo uske kaam ke nahi.
3. `grep -c "<Modal"` se confirm karo ki screen se ek kam ho gaya.
4. `npm run structure:check` chalao — agar budget gir gaya hai to budget number
   bhi usi commit me kam karo, warna gate "shrank" bolkar fail karega.

### `PressableScale` kyun ek hona chahiye

Do implementations ka matlab tha: same button, alag feel — ek me spring, doosre
me Reanimated + haptic. Screen ne jo import kiya, uske hisaab se behaviour badal
jaata. Ab sirf `PremiumKit` wala hai (superset: configurable `pressScale`,
optional haptic, container style), aur `CoreKit` use re-export karta hai taaki
koi import path na toote.

---

### Pass 5 — sabse bade screens ka pehla layer

Pass 4 ne *folder* theek kiya. Pass 5 ne **screens ke andar** se wo blocks nikaale jo
apna kuch nahi rakhte — sirf props padhte hain. Ye wahi test hai jo section 6 me
likha hai: line count nahi, **concerns**.

| Screen | Pehle | Ab | Kya nikla |
| --- | --- | --- | --- |
| `AccountComplianceScreen` | 1200 | **1146** | `ZaffIdCard` — 3 states (guest / not-created / active+deactivated), 68 lines |
| `CartCheckoutScreen` | 1197 | **1051** | `PaymentSelector` (UPI-Lite threshold ab ek naam me) + `ForgotRail` |
| `WalletScreen` | 1105 | **1050** | `StreakTracker` — aur usme chhupe 2 hardcoded hex tokens par aa gaye |
| `LoginOtpScreen` | 1094 | **1051** | `LoginTrustFooter` + uske 2 SVG icons |

Har extraction ke saath us screen ka budget **usi commit me** gira hai. Ratchet
ka asli matlab yahi hai — warna agle hafte wahi 60 lines wapas aa jaati hain aur
koi rok nahi hota.

**Ek baat jo nikli:** `StreakTracker` me `#EA580C` (flame) aur `#16A34A` (done day)
hardcoded the. Ye brand ke paas ke rang hain jo tokens me kahin nahi hain — matlab
theme badalne par ye do rang peeche reh jaate. Ab `SEMANTIC_RAMPS.warning/success`
hain. Isi wajah se rule 10 bana (neeche).

### Pass 6 — modal bhi ek screen hai

Pass 5 ne helper components nikaale. Pass 6 ne wo `<Modal>` uthaaya jo screen ke
*andar* palla hua tha — `AdminApprovalsScreen` me reject-reason sheet. Sheet
apna state, apni validation aur apna keyboard-handling rakhti thi; screen ka usse
koi lena-dena nahi tha.

| Screen | Pehle | Ab | Kya nikla |
| --- | --- | --- | --- |
| `AdminApprovalsScreen` | 886 | **851** | `RejectReasonDialog` — poori sheet apne styles ke saath |
| same screen | 2 modals | **0 modals** | modal budget 0 — naya modal daala to gate fail |

Ye Pass 5 se alag sabak hai: **modal bhi ek screen hai.** Uski apni lifecycle
hoti hai (open/close, draft text, submit). Screen ke andar rakhi modal ko test
karna mushkil hai aur `useEffect` ki ginti badh jaati hai. Isliye rule 6 ka
modal-budget 0 pe set hua aur naya modal sirf naye file me aa sakta hai.

## 3.5 `i18n/` ka arrangement (Pass 8)

i18n folder ek flat dump tha — 16 files, do entry points (`index.ts` aur
`translations.ts` jo same cheez export karta tha), aur naam se pata nahi chalta
tha kaunsi file kya hai. Ab teen saaf hisse hain, aur naam hi batate hain:

```
i18n/
  index.ts        ← ek hi entry point: getTranslation(), AppLanguage, TRANSLATIONS
  types.ts        ← TranslationDictionary (keyed) + UiTranslation (phrases)
  detect.ts       ← device locale → shipped language
  locales/        ← KEYED dictionary: en · hi · mwr · hi-Latn  (mwr = Marwari)
  phrases/        ← SOURCE-TEXT catalog (legacy): index · extra · customer · ops
  fonts/          ← Devanagari layer: devanagari · indicFont · font assets
```

**Kyun ye split:** pehle `uiText.ts`, `uiTextExtra.ts`, `uiTextCustomer.ts`,
`uiTextOps.ts` naam se lagta tha ki wo "extra/customer/ops translations" hain —
asli farq ye tha ki wo **source-text catalogs** hain (English phrase lookup),
jabki `en.ts`/`hi.ts` **keyed dictionaries** hain. Ab folder hi bata deta hai,
aur `uiText` naam gaya — `phrases/index.ts` wahi `translateText()` export karta
hai jo pehle `uiText.ts` karta tha.

**`translations.ts` hata diya.** Wo `export * from './index'` ke alawa kuch nahi
tha, par 14 files usse import karti thi aur 11 `@/i18n` se — do entry point ek
hi cheez ke liye. Sab `@/i18n` par aa gaye.

**Marwari optional se required hua.** `UiTranslation` me Marwari field optional
tha (`mr?`, ab `mwr`) aur `translateText()` `entry.mr ?? entry.hi` karta tha — yaani जिस customer ने
मारवाड़ी chuni, uske **229 legacy phrases Hindi me** dikhte the aur picker jhooth
bolta tha. Optional hi wo bug tha, isliye ab required hai: ek missing Marwari
string compile error hai. Saath me `i18n-parity.test.ts` me ek test hai jo `mwr`
ke Hindi ke barabar hone ko pakadta hai (allowlist = brand/loanword nouns).

**Device language.** Store `language: 'en'` hardcoded tha, isliye Makrana ka har
naya customer pehle English dekhta tha. Ab `detect.ts` device locale padhta hai
(`expo-localization`, optional import — na ho to English). Ek hi niyam:
**stored choice always wins**; sirf jis install ne kabhi language na chuni
(`languageChosen === false`) wo device bhasha leta hai. Marwari ka key **`mwr`** hai (ISO 639-3), `mr` nahi — `mr` BCP-47 me **Marathi**
hota hai. Pass 8–10 tak key `mr` thi aur usi ne do baar confusion paya: Pass 8
ne detect karna hi band kar diya ("Marathi speaker ko Marwari copy milegi"), to
har Marwari household ko chip haath se dhoondhni padi; Pass 10 ne behaviour
theek kiya par teen files me paragraph likhna pada ki key apni language ke baare
me jhooth bol rahi hai. Ab key sahi hai, to koi note nahi chahiye.

Device `mr` bhejta hai — wo mapping `detect.ts` me hai, jo sahi jagah hai:
`mr` / `mwr` / `marwari` teeno → `mwr`. `hi-Latn` (Hinglish) auto-detect **nahi**
hota — wo register hai, region nahi; aisa device `hi` paata hai.

---

## 3.6 Edge functions aur `_shared/` (Pass 9)

`supabase/functions/` me 16 deployed functions hain. Unme se Zaffy ka orchestrator
2,000+ lines ka hai — aur usme **do aise rules** chhupe the jo cost aur safety
decide karte hain par kisi test ko nahi dikhte the:

| Kya nikla | Kahan gaya | Kaun test karta hai |
| --- | --- | --- |
| Model tier routing (cheap vs quality) | `_shared/modelRouting.ts` | `zaffy-routing.test.ts` (5 tests) |
| Answer cache key + guard | `_shared/answerCache.ts` | `zaffy-cache.test.ts` (6 tests) |

**Kyun `_shared/`:** Supabase leading-underscore folders ko deploy nahi karta,
isliye ye modules function me count nahi hote — par `npm test` unhe seedha import
kar sakta hai. Pehle ye logic function ke andar thi aur CI usse dekh hi nahi
sakta tha; ek galat routing rule ka asar sirf invoice me dikhta.

`scripts/security-check.mjs` ab `_` se shuru hone wale folders skip karta hai —
warna wo unhe aisa function samajhta tha jiska `index.ts` hi nahi (aur gate fail
hota tha).

**Pass 10 ne teesri cheez add ki: `_shared/faq.ts`.** Wo sawaal jinka jawab
policy hai (delivery ₹20, ₹199+ free, COD, medicine ₹69/₹99) ab model tak
jaate hi nahi. Matching normalised tokens par hoti hai, isliye "delivery charge
kitna hai" aur "डिलीवरी चार्ज कितना है" ek hi jawab paate hain.

Uski khaas baat ye hai ki answers SQL se *check* hote hain, copy nahi:
`zaffy-faq.test.ts` `004_seed_makrana.sql` aur `069_medicine_delivery.sql` padh
kar numbers milata hai. Fee badle to test fail hota hai — prose me pada number
warna chup-chaap galat ho jaata hai.

---

**Doosra sabak:** edge functions me hamesha absolute imports (`../_shared/x.ts`)
with extension likho. Deno bina extension ke bhi chalata hai, par Node ka test
runner nahi — aur tab ye modules sirf Deno me testable rehte.

---

## 3.7 Dead style keys (Pass 13)

`*Styles.ts` module ek static object hai — tsc uske keys ko *usage* se check nahi
karta. Isliye jis component ko delete ya rename kiya, uska style key hamesha
bacha rehta hai: object valid hai, compile pass hai, aur wo rule kabhi render
nahi hoga.

Pass 13 me **95** aise keys mile:

| File | Dead keys |
| --- | --- |
| `features/home/homeStyles.ts` | **69** (233 me se) — 414 lines |
| `screens/customer/auth/loginStyles.ts` | 14 — poora `demoBand`/`channelChip` block, demo-OTP screen ka leftover jo CRIT-1 me delete hui thi |
| `screens/customer/account/addressBookStyles.ts` | 6 (geo-search block) |
| `walletStyles.ts`, `categoryGridStyles.ts`, `searchStyles.ts`, `productDetailStyles.ts`, `merchantDashboardStyles.ts` | 1–2 each |

Milkar ~515 lines CSS-shape ka junk jo har reader ko skim karna padta hai un 6
rules tak pahunchne ke liye jo actually chahiye.

**Ab rule 12 hai** (`scripts/check-structure.mjs`): har `*Styles.ts` ke keys aur
uske importers ka source milaya jaata hai; jo key kisi importer me kahin nahi
aati, wo dead hai aur gate fail. Ye ek heuristic hai — styles `styles.foo` aur
spread (`[styles.a, cond && styles.b]`) dono tarah use hote hain, isliye match
whole-word hai, aur jo module `styles[name]` se dynamic lookup karta ho uske liye
ek exemption set hai.

**Sabak:** rule 12 likhne se pehle maine haath se 69 keys dhoondhe aur
`loginStyles.ts` ka `emailWrap` **miss kar diya**. Gate ne turant pakad liya.
Yahi reason hai ki ye rules script me hain, dimaag me nahi.

---

## 3.8 Rule 7 khatam — kisi screen me 2 modal nahi (Pass 14)

Rule 7 kehta hai: **ek screen ek screen render kare.** Do `<Modal>` ek
`*Screen.tsx` me hone ka matlab hai ki poora sub-flow galat file me reh raha hai.
Pass 14 tak do screens par exemption thi; ab **zero**.

| Screen | Pehle | Ab |
| --- | --- | --- |
| `ServicesScreen` | 814 lines, 2 modals | **676** + `PostJobModal` (147) + `ProviderApplyModal` (132) |
| `CustomerHomeScreen` | 918 lines, 2 modals | **790** + `CartPreviewSheet` (150) + `ReplaceBasketModal` (60) |

**State screen me hi rahi, ye soch kar:** `submitJob()` ko `postCat`/`postTitle`
chahiye, aur `isProvider` poore screen ka render decide karta hai. Modal me state
le jaana ek transaction ke do maalik bana deta. Modal sirf form hai — fields
render karta hai, callback bulata hai. Tijori wahi jagah hai jahan behaviour tha.

**Naya shared type file:** `services/serviceTypes.ts` — `ServiceCategory`
(chip + icon) aur `ServiceOption` (apply form: sirf key + label). Ye jaan-boojh
kar alag hain: provider "Plumbing" offer karta hai, "hammer glyph wala chip"
nahi.

**Cart row ka shape ab store se derived hai:** `CartPreviewItem` pehle apna `id`
declare karta tha, jo `CartItem` me hota hi nahi (cart me per-product line hoti
hai, `productId`). Ab `Pick<CartItem, ...>` hai — sheet ko pata hai wo kaunse
6 field padhti hai, aur store me naam badle to compile fail hota hai.

**Ek test migrate karna pada:** `customer-copy.test.ts` screen me
`t.homeReplaceBasketCancel` dhoondhta tha. Ab string modal ko `labels` prop se
jaati hai, to test dono aadhe check karta hai — screen **sahi key** bheje, aur
modal **jo mila wohi** render kare. Sirf ek aadha check karne se wahi bug wapas
aa sakta tha (generic key bhejna, ya modal ka hardcoded word).

---

## 3.9 i18n ratchet ka blind spot (Pass 15)

Pass 15 me persona cards ko data-driven banaya. Saath hi ek **measurement bug**
mila, jo isse zyada important hai:

`scripts/i18n-audit.mjs` sirf JSX text nodes padhta tha —
`<Text>Post a job</Text>`. Jab copy object ke field me chali jaati hai:

```ts
{ title: 'Admin Control Tower', switchLabel: 'Switch in the merchant app' }
```

…to wo copy **count hona band ho jaati hai**, hardcoded hone ke baawajood.
`PersonaWorkspace.tsx` me 9 hardcoded strings hain aur audit ne **0** bataya.

**Ye kyun khatarnaak hai:** ratchet ka pura point ye hai ki number neeche jaye.
Agar number neeche JSX se copy *hataane* se girta hai — translate kiye bina —
to gate galat refactor sikha raha hai, aur success bhi jhoothi report karta hai.
Maine khud isi trap me pehla budget (`PersonaWorkspace: 0`) likhne ja raha tha.

**Fix:** audit ab copy-bearing object fields bhi ginta hai (`COPY_KEYS`: title,
description, label, subtitle, body, note, hint, switchLabel, cta, heading,
message) — par sirf jab value capital se shuru ho aur 9+ chars ki ho, warna
`key: 'repair'` bhi copy ban jaata.

**Nateeja:** total 396 → **510**. Ye naya debt nahi, **wider ruler** hai. Sab 18
raised numbers haath se verify kiye — status labels, category hints, Rider SOS ke
Hindi emergency options — sab asli UI copy. `check-structure.mjs` me iski wajah
likhi hai taaki koi ise "budget badha diya" na samjhe.

**Gate jo dobara hone se rokti hai:** `__tests__/i18n-audit-coverage.test.ts` audit
ko hi test karta hai — JSX rule zinda hai, `COPY_KEYS` me wo field names hain jo
asli UI data use karta hai, value ka capital + length guard bacha hua hai, aur
`PersonaWorkspace` ka budget 0 nahi ho sakta.

---

## 3.10 Char mission cards, ek card (Pass 16)

`WalletScreen` 1,050-line cap par khada tha. Uske andar 124 lines chaar booster
mission cards ki thi — **ek hi card design chaar baar**, sirf icon, tint aur ek
progress bar alag.

Ab `BoosterMissions.tsx` card ko **ek baar** describe karta hai aur list se render
karta hai. 1,050 → **1,011** lines. Card ka shape fix hai (icon tint → title →
subtitle/progress → CTA), content nahi — `progress` optional hai kyunki sirf
"3 dukaan" mission ke paas live data hota hai.

**Actions screen me hi rahe.** Teen missions teen tarah ke "jao" karte hain:
navigate, navigate-with-toast, aur `setParchiRequestTick` (jo Home ka Parchi sheet
kholta hai). Teeno ko is component ka navigation chahiye — card presentational
hai, `onAction(id)` callback leta hai.

**Pass 15 ka audit fix turant kaam aaya:** mission copy data list me jaate hi audit
ne `WalletScreen` ke 4 strings pakad liye — jo pehle invisible the. Wahi trap tha
jisme Pass 15 me persona cards phanse the; ab gate ne use pehli baar me hi pakad
liya.

---

## 3.11 Promo card apni file me (Pass 17)

`CartCheckoutScreen` bhi 1,050 par cap par tha. Coupon block (82 lines) apni file
me chala gaya — `PromoCodeCard.tsx`. 1,050 → **980**.

**Asli design rule jo wahan chhupa tha:** Apply aur Remove **ek hi jagah** baithe
hain, kyunki ek code ya to type ho raha hai ya applied hai — dono ek saath nahi.
Aur button kis par depend karta hai? **`appliedCode` par, input ke text par nahi.**
Customer ZAFFMAKRANA apply karke input edit bhi kare, to Remove hi dikhega —
jo applied hai wahi server-validated hai. Ye niyam ab component ke docblock me
likha hai, warna agla banda yahan `value` check kar deta hai.

Validation screen me hi rahi (`onApply` / `onRemove` coupon endpoint hit karte hain,
`promoFeedback` summary card bhi padhta hai).

---

## 3.12 Login hero alag file me (Pass 18)

`LoginOtpScreen` cap par tha; uska hero — palace skyline, mascot, logo lockup aur
cream wave — 72 lines ka shuddh artwork hai, apni file me chala gaya
(`LoginHero.tsx`). 1,050 → **990**.

**Sizing props kyun hain:** hero ka **har** dimension viewport *aur* neeche ka sheet
kitni jagah maangta hai — dono ka function hai. 560px se chhoti screen par hero
34% par sikud jaata hai taaki keyboard khulne par OTP boxes upar fit rahein. Wo
maths screen already karti hai; hero me dobara likhna dono ko drift karne deta —
aur drift ka matlab hai hero jo PIN field ko dhak leta hai.

Landscape wala branch (hero left rail ban jaata hai, sheet uske bagal me) yahan
hai, kyunki wo artwork ki property hai, form ki nahi.

---

## 3.13 Medicine delivery, chaar bhasha me (Pass 19)

Medicine screen ka poora copy English-only tha — 21 strings, headline se lekar
order status tak. Charon dictionaries me `med*` block add hua (21 keys × 4), aur
screen `t.` par chali gayi.

**`STATUS_META` ko function banana pada.** Wo module scope par ek `const` tha,
jo keys se labels uthata tha. Language render time par badalti hai, to labels bhi
render time par banne chahiye — ab `statusMeta(t)` hai. Warna status chip pehli
language par atak jaata.

**Parity test ne ek asli decision pakdi:** Hinglish me `medLicensed` English hi
rehna chahiye ("Licensed pharmacy" — dukaan ke board par yahi likha hota hai),
lekin test ka niyam hai *har* aisi key `LATN_MAY_STAY_ENGLISH` me explicitly
likhi jaye. Chupchaap English copy chhodna allowed nahi — warna half-translated
app "ho gaya" dikhta hai. Hindi aur Marwari ne translate kiya, Hinglish ne
reason ke saath English rakha.

Nateja: total 514 → **493**; MedicineScreen 21 → **0**.

---

## 3.14 Zaff Service, chaar bhasha me — aur Hinglish hints ka sach (Pass 20)

Services screen ke 26 keys charon dictionaries me gaye (category labels + hints +
status labels + header). 20 → **4**.

**Category hints ka parda khola:** English UI par hints Hinglish me likhe the —
"Bijli, plumbing, furniture", "Ghar, safai deep clean". Ye English copy nahi thi,
ye **un-translated Hinglish** thi jo English user ko dikh rahi thi. Ab charon
bhashaon me apna sahi form hai: English "Electricity, plumbing, furniture",
Marwari "बिजली, प्लंबिंग, फर्नीचर", Hinglish wahi jo pehle tha.

**`CATEGORIES` aur `STATUS_META` function ban gaye** — `categories(t)` aur
`statusMeta(t)`. Module-scope `const` language change par atak jaata.

**Parity test ne 8 Hinglish keys pakdi.** Unme se 7 genuinely English hi rehni
chahiye ("Repair", "Cleaning", "Appliance", "Tuition", "Beauty", "Other" — Hinglish
me inke naam yahi hain; translate karna *kam* natural hota). Test ne unhe explicit
exemption list me likhwaya, taaki kal koi chupchaap English chhod kar "translated"
na keh sake.

---

## 3.15 Product detail, aur ek false-positive ki nishani (Pass 21)

Product detail ke 18 counted strings me se 17 asli copy thi; **ek nahi thi**.
`FALLBACK_PRODUCT` ek demo catalogue entry hai — "Aged long-grain basmati rice
sourced fresh from Marwar Kirana & General Store" ek product description hai, UI
copy nahi. Wo translation dictionary me nahi jaati.

Isi liye budget **1** par ruka, **0** par nahi. Agar "sab 0 kar do" ke chakkar me
usse bhi key bana dete, to dictionary me ek aisi string chali jaati jo kabhi kisi
dusre product par nahi lagti. Ratchet ka point ye hai ki har bacha hua number
dekhne layak ho — 1 ka matlab "ye demo data hai, jaan-boojh kar chhoda" hai, aur
wo comment budget ke saath likha hai.

Baaki 17: pack size, local shops, product info accordion, replace-basket modal aur
teen substitution policies (call me / best substitute / refund) — sab char bhasha me.

---

## 3.17 "Kuch delete to nahi kiya?" — ab evidence ke saath (Pass 23)

Structure passes ke baad ye sawaal aaya, aur ye sahi sawaal hai. Iska jawab
yaad se dena galat hoga, is liye ab ek script hai:

```bash
node scripts/audit-features.mjs
```

Ye chaar cheezein check karta hai, isi order me kyunki isi order me nuksaan hota hai:

1. **DELETED** — jo files hat gai, wo bhi commit ke naam ke saath.
2. **UNREACHABLE** — koi screen jise koi navigator reference nahi karta.
3. **BROKEN** — app jo RPC call karta hai par migration me define nahi, ya
   missing module import. **Asli user-facing bug yahi hote hain.**
4. **DATABASE SURFACE** — SQL function jise app, trigger, policy, cron aur doosra
   function — **koi bhi** nahi bulata.

**Ek sharminda karne wala discovery:** pehli baar chalane par 46 SQL functions
"unused" dikhe. Wo 46 me se **9 trigger**, **9 RLS helper**, **9 cron job** aur
**19 doosre functions se called** the. Agar koi unhe "cleanup" samajh kar delete
kar deta, to **payments, wallets, settlements aur push notifications band ho jaate
— aur app compile bhi hota rehta, tests bhi pass ho jaate.** Isi liye script ab
chaaron kism classify karta hai, aur ab **0 unreachable** batata hai.

Ek aur trap: pehle version sirf `apps/mobile/src` scan karta tha, to `audit_logs`
dead dikha — jabki Razorpay webhook har payment par usme likhta hai. Edge functions
`supabase/functions` ab scan me hain.

**Files `docs/FEATURE_INVENTORY.md`** me: kya chalta hai (43 screens, 16 edge
functions, 78 RPC calls — sab defined), dead kya hai (7 unused exports, jinme 4
sach me dead hain), aur is branch me **ever** kya delete hua (3 i18n files — do
move hui, ek khaali re-export shim thi).

---

## 3.18 Extract karo, redecorate mat karo (Pass 25)

`AddressBookScreen` 799 lines ka tha, aur usme add-address modal **304 lines** —
app ka sabse bada bacha hua modal. Ab wo `AddAddressModal.tsx` me hai, screen 498.

**Ek galti jo pakdi gai, aur isi liye section bana:** maine pehle wo modal
**scratch se** likh diya. Usme `styles.labelRow` aur `styles.saveBtn` use kiye —
**dono exist hi nahi karte** — "Makrana Serviceable" badge aur split city/pincode
row chhod diye, aur kuch strings badal diye. TypeScript ne pakad liya, par asli
baat ye thi: **refactor code ko move kar sakta hai, sajā nahi sakta.**

Doosri koshish **verbatim** thi: JSX ko script se copy kiya, sirf re-indent kiya,
aur sirf *identifiers* ko props se replace kiya (`searchQuery` → `query`,
`applyNewLabel` → `form.setLabel`, …). Koi markup, style key, colour ya string
dobara type nahi hui.

**Verification (haath se maan lena kaafi nahi tha):**

- naye file ke **saare** `styles.*` keys `addressBookStyles.ts` me maujood hain —
  **0 missing**.
- naye file ka har string original me maujood hai — sirf 2 "naye" mile aur wo
  dono docblock ke andar the, code me nahi.
- `tsc` clean, aur baaki saare gates.

**State screen me hi rahi:** 18 `useState`, geocode edge-function call, aur
`handleSaveNewAddress()` — kyunki form wahi store likhta hai jo list padhti hai.

---

## 3.19 Audit ko sach sikhana, aur dead path ko pehchanna (Pass 27)

Do cheezein jo sirf i18n ke numbers dekhte hue mili:

**1. `titleKey` wala design debt nahi hai.** Category tiles me dono naam hote hain:

```ts
{ titleKey: 'catFruitsVeg', title: 'Fresh Fruits & Veg', … }
```

UI `t?.[item.titleKey]` render karta hai; `title` English **fallback** hai tests,
analytics aur search ke liye — teeno ko locale se azaad rehna hai. Audit usse
"untranslated" gin raha tha: **16 fake strings**. Sach me isse "fix" karne ka
tareeka (English `title` delete karna) search aur analytics tod deta. Ab audit
`titleKey` dekhte hi us `title` ko chhod deta hai — aur rule tight hai: *bina*
`titleKey` wala `title` ab bhi ginta hai.

**2. `RequestItCard` ek dead path hai.** `CategoryGrid` ko `showRequestIt` /
`onRequestIt` milte hain, par **koi caller kabhi pass nahi karta** — HomeHeader
ke comment me likha hai ki Home ne jaan-boojh kar hata diya (wahan concierge card
hai), aur ShopByCategory ke liye wo "only door" ho sakta hai. Isliye tile
**dormant** hai, bhoola hua nahi. Uske 3 strings translate karna galat hota
(aisi key jo koi render hi nahi karta), delete karna bhi galat (capability jaati).
Faisla `docs/architecture/DEAD_CODE_DECISIONS.md` me likha hai.

**3. `PersonaWorkspace` apna kaam poora kiya.** Pass 15 me maine wo file banai aur
usme 9 English strings chhod di — audit ne tab hi pakda tha. Ab wo data table `t`
leti hai, budget **0**, aur test bhi update hui (jo pehle "9 strings" pin karti thi).

**4. Ek line ka budget bhi budget hai.** `AccountComplianceScreen` 972 par pahunch
gaya jab `t` prop add hua (cap 971). Lines kaatne ki jagah **merchant-recruit
banner** extract kiya — 951 lines, aur ek asli component.

---

## 3.20 Sabse bada i18n gap customer ke bahar hai (Pass 28)

Numbers dekhte hue ek bada sawaal utha: **customer screen translate karna kitna
kaam bacha hai, aur baaki app ka kya?**

```
merchant: 6 screens — sirf MerchantAdsScreen language padhta hai
admin:    6 screens — ek bhi nahi
rider:    3 screens — ek bhi nahi
```

Yaani **13 me se 12 non-customer screens English-only hain**. Ye i18n debt ke
`403` me se 159 strings hain (AdminOpsBoard 20, MerchantOrders 13, RiderSosModal
13, RiderDeliveryOtp 13 …). Customer screen 100% cover ho chuke hain, isliye ab
agla asli gap yahi hai — aur ye *debt se bada* sawaal hai: dukaan-daar Marwari
padhta hai, delivery boy bhi.

Pass 28 ne pehla kadam liya: **`MerchantKhataScreen` 6 → 0**. Kyun khaas ye:

- khata/udhaar dukaan-daar ka apna paisa hai, marketing copy nahi — galat
  translation ka nuksaan sabse zyada;
- screen ki baaki sari text dynamic hai (`customer_name`, paise), isliye ye kam
  se kam hardcoded text wali screen hai — sasta, asli prove karta hai ki
  merchant flow language padh sakta hai.

**Rule jo isse nikalta hai (test me pinned):** non-customer screen ka `t` bina
wajah **nahi** hataana. Screen jo bhi user dekhta hai, uska language hona chahiye
— warna `Language` setting jhooth hai unke liye.

**Aur ek lesson:** naya guard likhte hi **wo khud galat tha**. Maine
`doesNotMatch(budgetSrc, /MerchantKhataScreen':\s*\d+/)` likha — par ye file me
ek hi map nahi hai; usi screen ke liye `HEX_BUDGET` bhi entry rakhta hai (rangon
ka, i18n ka nahi) aur `MerchantKhataCard` bhi match ho gaya. Guard ko
`I18N_BUDGET` block me scope karna pada. **Guard bhi test hota hai.**

---
## 3.21 Merchant flow localise karte waqt do pattern (Pass 29)

`MerchantOrdersScreen` 13 → 0. Do cheezein dobara aayin, dono general hain:

**1. Presentational view ko dictionary prop se do, store se nahi.**
`MerchantOrdersView` jaan-boojh kar "dumb" hai (props se sab kuch, test/storybook
ke liye). Usme `useAppStore((s) => s.language)` daalna aasan hota, par uska matlab
hota view ab provider ke bina test nahi ho sakti. Isliye `t` **prop** bana:

```ts
t: ReturnType<typeof getTranslation>;   // interface me
<MerchantOrdersView t={t} … />          // screen pass karta hai
```

Yahi shape `PersonaWorkspace` me bhi hai. **Rule:** jo component "presentational"
kaha gaya hai, wo store nahi padhega — dictionary upar se aayegi.

**2. `ReturnType<typeof getTranslation>` hi type hai, koi `Translation` export nahi.**
`types.ts` me `TranslationDictionary` aur `UiTranslation` hain, par screen ko
chahiye resolved dictionary. Import guess mat karo (`Translation` exist nahi karta
— tsc ne pakda), `ReturnType<typeof getTranslation>` use karo.

---
## 3.22 Jo naapa nahi ja sakta, wo theek nahi hota (Pass 30)

Do pass (28, 29) lag gaye ye samajhne me ki asli gap **kahan** hai — kyunki audit
ek hi total dikhata tha: `409`, phir `403`, phir `390`. Par wo total batata nahi
tha ki customer 100% ho chuka hai aur baaki app 0%.

Ab audit surface bhi batata hai:

```
i18n-audit: 390 hardcoded UI strings in 69 files
  by surface: customer 197 · merchant 67 · admin 39 · rider 34 · shared 53
```

(`node scripts/i18n-audit.mjs --by-surface` poora breakdown deta hai.)

**Rule:** koi bhi ratchet number **batch** bataye, sirf total nahi. Ek total jo
har cheez jodta hai, wo batata hai "kitna bacha" par nahi "kahan bacha" — aur
7 passes tak customer screen hi nikale jaate rahe jabki 12 merchant/admin/rider
screens English-only padi thi. Number ne jhooth nahi bola, usne **kuch nahi kaha**.

**`--json` contract chheda nahi.** `check-structure.mjs` usi par chalta hai
(`total` + `files`); breakdown sirf text output me juda, additive. Gate ko
todna aur reporting behtar karna do alag cheezein hain.

**Aur test:** split ka poora hone ka test hai — saari per-file counts ko unke
surface buckets me daal ke jod do, **total se match hona chahiye**. Warna
bucket regex kisi path ko miss karta (jaise `features/admin/components/…`) aur
number chup-chaap kam dikhta. Isi liye regex `screens|components|features`
teenon dekhta hai.

---
## 3.23 Rider surface poora, aur ek bug jo translation se chhupa hua tha (Pass 31)

Pass 30 ne surface dikhaya: **rider 34 strings / 4 files**. Poora surface ek pass
me khatam ho gaya — teen screens (13 + 11 + 6) aur `useRiderHandover` (4).

**Asli discovery translation ke bahar thi.** Hook ke `HandoverResult.message` par
comment tha: *"shown verbatim; it is written for the rider"*. Par screen sirf
`result.ok` leta tha:

```ts
const ok = await onVerifyOtp(...);
if (!ok) setValidationError('Invalid 4-digit OTP. Ask the customer to check…');
```

Yaani server ka asli kaaran — **"Session expired — sign in again."** ya
**"Handover needs the Zaff-It backend."** — fek diya jaata tha aur uski jagah har
failure par "OTP galat hai, customer se poochho" dikhta tha. Rider ka session
expire hua ho to usse galat hidayat milti thi; wo customer ko pareshan karta.

Ab `onVerifyOtp` ka return `boolean | string` hai:

```ts
return result.ok ? true : (result.message ?? false);   // screen / wrapper
setValidationError(typeof result === 'string' && result ? result : t.rdOtpInvalid);
```

**Rule:** error string jo data layer likhta hai aur UI ko bhejta hai, usse
`boolean` me collapse mat karo. Wahi string field me sabse keemti cheez hai.

**Aur:** translation karte waqt ye bug mila — kyunki message ko `t.*` banana
pada, aur tab dikha ki wo message **kahin render hi nahi ho raha**. i18n ka
kaam sirf shabd badalna nahi; kabhi kabhi wo dikhata hai ki shabd pahunchte
hi nahi.

---
## 3.24 Jise koi nahi chala raha, wo check nahi hai (Pass 32)

`npm run lint` maujood tha. `ci.yml` me lint step bhi tha. Phir bhi teen asli
bugs bache, aur wahi teen jo **`react-hooks/exhaustive-deps`** ne report kiye the
— rider ke teen callbacks `t.*` padh rahe the par deps me `t` nahi tha. Bhasha
badalte hi purani bhasha ka message jaata.

Do karan, dono structural:

1. **CI step `npx eslint apps/mobile/src` chala raha tha**, poora repo nahi.
2. **ESLint warnings par exit 0 karta hai.** `exhaustive-deps` warning hai,
   isliye CI hari thi. Warning ka matlab "dekho" nahi, practical roop me
   "ignore karo" tha — 9 warnings 9 passes tak padi rahi.

Ab `scripts/check-lint.mjs`:

```
lint-gate: OK — 0 errors, exhaustive-deps 0/0, 295 compiler warnings (non-blocking)
```

- **editors blocking** — aaj 0, rahenge 0;
- **`exhaustive-deps` ratchet** — budget 0. Missing dependency hamesha bug nahi
  hoti (`useRef` ka mount-time constant add karna noise hai), isliye wo cases
  `eslint-disable-next-line` + kaaran ke saath hain — **dikhta hua faisla**.
  Budget wo pakadta hai jo bina soche chhoot gaya;
- **baaki 295 warning non-blocking** — React Compiler analysis hai, jise config
  jaan-boojh kar `warn` par rakhta hai jab tak compiler adopt nahi hota. Gate unka
  **count print karta hai**, unhe block nahi karta. Jhooth nahi.

**Ek aur cheez isi pass me nikli:** lint theek karte waqt pata chala ki
`useProfileName` ka `hydrate` `useCallback` hone ki wajah se call-site par
"unnecessary dependency" ban raha tha — yaani rule kehta tha *mat* daalo, aur
bina daale *missing* bolta tha. Fix: hook ke teeno command **plain functions**
(setters par close karte hain, isliye stable hain by construction) — juxta
`useCallback` ke rule ki nazar me wo dependency hi nahi. **Jo linter se nahi
mana jaata, wo refactor ka signal hai, disable ka nahi.**

---
## 3.25 Gate ko aankh se mat naapo, exit code se naapo (Pass 32, addendum)

Isi pass me maine `npx tsc --noEmit -p apps/mobile 2>&1 | head -3` chalaya,
"clean" mana, aur CI me tsc fail hua. Compiler ne line number ke saath error
diya tha — **4th line par**, aur `head -3` ne use kaat diya. Pipe ka exit status
`head` ka hota hai, yaani **always 0**. Green signal jhooth tha.

Ab `scripts/verify.mjs`:

```
✔ tsc        16.4s
✔ tests       4.6s
✔ structure   0.2s
✔ lint       23.0s
✔ security    0.2s
✔ db          0.1s
✔ features    2.3s

verify: all 7 gates green
```

Har gate `spawnSync` se chalta hai aur `status !== 0` par fail hota hai. Koi pipe
nahi, koi `head` nahi, output padh kar faisla nahi. Fail hone par **aakhri 12
lines** print hoti hain — wahi lines jo file aur kaaran batati hain.

**Rule:** gate ka jawab uska **exit code** hai. Output ko dekh kar "lagta hai
theek hai" kaho to aap gate nahi, apni aankh test kar rahe hain — aur aankh ko
`head -3` ne dhokha diya tha.

---
## 3.26 Merchant surface poora — aur admin ko jaan-boojh kar chhoda (Pass 33)

Pass 30 ka split: `merchant 67 · admin 39`. Dono naapo. Faisla:

```
merchant 67 → 0     (6 screens + 3 dashboard cards)
admin    39 → 39    (jaan-boojh kar, neeche kaaran)
```

**Merchant kyun pehle.** Dukaan-daar app ka asli user hai. Wo Marwari padhta hai,
uska paisa khata/udhaar/settlement me hai, aur uska screen pichhle paas me
`MerchantKhata` tak English tha. Sabse kamzor jagah: **`MerchantDashboard`** —
wo screen jo dukaan-daar din me dus baar kholta hai — poora English tha, aur usme
`16` strings seedhe JSX me pade the.

**Admin kyun nahi.** Admin console `role === 'admin'` par khulta hai (audience ek
hai: founder + ops). Uske screens *internal ops tool* hain — geofence rules
(Makrana ka center lat/lng), COD vault, feature flags. Inhe Marwari me translate
karna **kisi asli user ka kaam nahi sudharta**; ye shabd operator ke liye hain
(`Center Lat`, `Surge Multiplier`). Yahan "debt 39 hai" ka matlab "kaam bacha
hai" nahi hota — matlab "ye surface is target nahi hai".

Isliye audit ab **do cheezein alag** dikhata hai, aur ye number me nahi, docs me
likha faisla hai:

| surface | kaun padhta hai | localise? |
|---|---|---|
| customer | sab | haan — 197 bache, 100% target |
| merchant | dukaan-daar | **haan — 0 ho gaya** |
| rider | delivery boy | **haan — 0 ho gaya** |
| admin | founder + ops | nahi — internal tool |
| shared | sab | haan, dheere dheere |

**Pattern jo dobara aaya:** `MerchantDashboardView` presentational hai, isliye
`t` **prop** se aaya (Pass 29 ka rule); teen dashboard **cards** feature
components hain (screen nahi), isliye wo khud store se padhte hain. Ek hi screen
me dono pattern — aur dono sahi, kyunki farq "kya ye testable rehna chahiye" ka
hai, "konsi file me hai" ka nahi.

---
## 4. Do i18n systems — jaan-boojh kar

Ye galti nahi hai:

| System                         | Kaise                                                                                      | Kaun use karta hai |
| ------------------------------ | ------------------------------------------------------------------------------------------ | ------------------ |
| `i18n/locales/*`               | keyed (`t.sendOtpBtn`)                                                                     | naye screens       |
| `i18n/phrases/*` (4 catalogs)  | **source-text lookup** — `LocalizedText` English phrase dekhta hai aur translate karta hai | purane screens     |

Source-text lookup `components/LocalizedText.tsx` me hai: JSX me English likho,
wo catalog me dhundh ke translate kar deta hai, na mile to English hi dikha deta
hai. Iska faayda: purani screens ko chhue bina translation add ho jaati hai.
Nuksaan: do jagah likhna padta hai.

**Naya screen likh rahe ho to `t.*` (keyed) use karo.** `uiText` purane screens
ke liye hai; use migrate karna alag project hai aur uske bina bhi kuch toota
nahi hai.

### Source-text lookup ka ek asli khatra (is pass me pakda gaya)

Shop-by-Category screen ka title `Shop by <Text>Category</Text>` tha. `LocalizedText`
ne **"Category"** ko akele translate kar diya ("श्रेणी") par **"Shop by"** nahi
mila, isliye screen par **"Shop by श्रेणी"** — aadha English, aadha Hindi. Ye
source-text system ka structural fault hai: wo string ko *poore* phrase ke roop
me dhoondta hai, aur JSX ke andar toota hua phrase kisi catalog me nahi hota.

Do saaf niyam isse bachaate hain:

1. **Jo screen keyed `t` use kar rahi hai, usme `<Text>` ke andar English mat
   likho.** Ek hi screen me do system mat milao. `Text` import ho
   `@/components/LocalizedText` se par content `t.*` se aaye — theek hai
   (`t` ka value already translated hai, lookup use nahi milega). Par literal
   English string chhodna aadha-adhoor translation deta hai.
2. **Jab phrase ka ek hissa accent colour me ho, use do keys me todo** —
   `shopTitleLead` + `shopTitleAccent`. Ek key me style nahi ho sakta, isliye
   accent wala system do keys ka natural home hai. Isse Hindi me word order bhi
   badal sakta hai ("श्रेणी से **खरीदें**"), jo ek key se possible nahi tha.

Isi tarah **data me pada English copy** bhi bug hai: `DELIVERY_TIER_META.title`
aur `.badge` ("Max 2 Hr") metadata me the, isliye wo kabhi translate nahi hue.
Rule: **jo cheez customer padhta hai wo data nahi, copy hai.** Badge i18n me
(`tierKwickBadge`) gaya; tile ki `titleKey` already wahi pattern thi.

**Dock labels** bhi isi pass me wire hue — `TabVisual` me ab `labelKey?` hai aur
`TabBarItem` usse dictionary se resolve karta hai (English `label` fallback
rehta hai). Staff dock (merchant/rider/admin) alag hai aur English hi rehti hai —
wo staff-facing hai.

---

## 4.5 Naye developer ke liye — 10 minute me productive

1. `npm install && npm run dev:web` — app browser me khul jaayega.
2. `docs/CODE_STRUCTURE.md` (ye file) padhein. Section 2 ka table hi 90% sawaal
   ka jawab hai: "ye file kahan rakhu?"
3. UI kit dekhna ho to sirf ek file: **`apps/mobile/src/shared/ui/index.ts`**.
   Wahan har component ka naam hai jo aap use kar sakte hain. Andar ki files
   (`PremiumKit`, `CoreKit`, `HomeMotion`) implementation hain — unhe chhedne ki
   zaroorat sirf tab hai jab aap kit khud badal rahe hon.
4. Ek screen chhota karne ka mauka chahiye? Section 6 ki list uthayein. Har
   entry pehle se budgeted hai — jab aap use theek karein, budget bhi kam karein
   (niche rule 6/7 dekhein), warna gate aapko batayega.
5. Commit se pehle: `npm run typecheck && npm test && npm run structure:check`.
   CI yahi chalata hai, isliye local me green = CI me green.

**Sabse aam galti** jo review me pakdi jaati hai: ek screen file me doosra
"screen" likh dena (modal, sub-flow, wizard). Rule simple hai — **ek file, ek
screen**. Agar JSX 300 lines se zyada badh raha hai aur ek naya `<Modal>` khul
raha hai, to wo naya file hai.

---

## 5. Rules jo gate karte hain

| Gate                      | Kya pakadta hai                                                                                            |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `npm run structure:check` | **11 structural rules** — size ratchet, ek screen = ek `<Modal>`, kit sirf barrel se, layer violations, core-folder limit, dist key guard, **colour ratchet** aur **i18n ratchet** (neeche) |
| `npm run verify:export`   | `dist/` committed code se match karta hai                                                                  |
| `depcruise`               | layer violation, orphan modules                                                                            |
| `security-check.mjs`      | demo OTP jaise regressions wapas na aayein                                                                 |
| `node --test`             | 192 tests — including **DB-UI parity** (return reasons UI vs migration)                                    |
| Gitleaks                  | secrets, CLI se (action nahi — dekho `security.yml`)                                                       |

### Rule 10 — colour ratchet (naya)

Saara rang `@zaff-it/shared/tokens` se aana chahiye, taaki theme badle to sab
ek saath badle. Par aaj **48 files me 237 hex literals** hain — aur jo check pehle
din 48 files par fail kare, wo delete hota hai, theek nahi hota. Isliye ye **ban
nahi, ratchet** hai: har file apna aaj ka number rakhti hai, **ek bhi naya nahi**
daal sakti. Kuch fix karo to usi commit me number neeche karo.

Comments count se pehle strip hote hain — `"#FFC703 is the brand"` ek document hai,
rang nahi. Warna log comment likhna band kar dete.

Check khud prove kiya gaya: ek naya literal daala → fail; budget wali file me extra
daala → fail; dono hataaye → pass.

### Rule 11 — i18n ratchet (naya)

Product requirement: **poora UI customer ki chuni hui bhasha me ho.** Par aaj
**396 customer-facing strings 60 files me** hardcoded English hain. Sabko ek din
me theek karne wala rule har PR fail karta aur delete ho jaata — isliye rule 10
ki hi shakal: **measured debt, per-file pin.**

`scripts/i18n-audit.mjs` har file me customer-facing English strings ginta hai
(JSX text nodes, `placeholder`, `accessibilityLabel`, `title`) — comments aur
developer-facing strings chhod kar. `--json`, `--file <name>` flags hain.

- File apna aaj ka number rakh sakti hai, **ek bhi naya nahi**.
- Strings fix karo to **usi commit me** number neeche karo.
- File poori translate ho jaaye to **uski line hata do** — 0 budget mat likho,
  hata do, taaki naya string wapas na aa sake.

Is pass me `RatingTipScreen` (16→0), `WalletScreen` (15→0) aur
`WelcomeOffersSlider` (3→0) poori tarah translate hui; baaki 60 files pinned hain.

**Audit jaan-boojh kar thoda zyada ginta hai** (English legal line bhi count hoti
hai). Zyada ginna safe direction hai: kam ginna hi wo galti hai jisse Hindi
screen par English button chala jaata hai.

Har gate **kuch aisa** pakadta hai jo code review me nahi dikhega. Isi liye
`services-must-not-import-screens` ko anchor kiya gaya, hataya nahi: rule sahi
tha, uska pattern galat tha.

---

## 6. Jo abhi bhi bikhra hai (jaan-boojh kar chhoda)

Ye list **measured** hai, andaaza nahi. Har number `scripts/check-structure.mjs`
ke budget me pinned hai — matlab ye badh nahi sakte, sirf kam ho sakte hain.

| Cheez                                        | Aaj ka number                                                                                      | Kyun chhoda                                                                                                                                                                                                    |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5 screens 900+ lines ke                      | `AccountCompliance` 1146, `CartCheckout` 1051, `CustomerHome` 1181, `Wallet` 1050, `LoginOtp` 1051 | Sab budgeted. Har ek me 10–16 `useState`, 1–9 `useEffect` — matlab andar **kai concerns** hain, sirf lamba code nahi. Ek-ek karke nikalna hai.                                                                 |
| 3 screens me 2–3 `<Modal>`                   | `CustomerHome` 3, `AdminApprovals` 2, `Services` 2                                                 | Modal khud chhote hain (36–97 lines), par **state** screen me hai. Isliye split karna = hook nikaalna + component nikaalna, dono. Pattern ready hai (section 3).                                               |
| `UniversalSearch` 906 lines                  | 10 `useState`, 3 `useMemo`                                                                         | Search screen me query, filters, debounce, results aur history — sab ek jagah. Next target.                                                                                                                    |
| `StaffDock` 923 lines                        | ek component, 4 sub-components andar                                                               | Split karna ho sakta hai (`disc`, `tab`, `pill`, `layer`), par ye **ek** hi cheez hai aur abhi chhoti lagti hai (ek bar). Pehle `CustomerDock`/`StaffDock` ka **duplication** dekho — dono alag hi hain.       |
| `PremiumKit` 912 lines, 13 exports           | 6 hi imports hain poore app me                                                                     | Barrel (`shared/ui/index.ts`) public surface de deta hai. Split ki **zaroorat nahi** jab tak kisi component ko alag rakhna na ho. Hand-split, script se nahi (script se try kiya, style blocks duplicate hue). |
| `features/*/types.ts` 4 files                | —                                                                                                  | Namespace theek hai (per-feature), par `kyc-types.ts` jaisa naam `types.ts` hona chahiye tha.                                                                                                                  |
| `i18n/uiText*` 4 catalogs                    | —                                                                                                  | Duplicate nahi, alag system hai — section 4.                                                                                                                                                                   |
| `components/Chrome.tsx` 545 lines, 9 exports | —                                                                                                  | Shared chrome (headers, back buttons). Abhi sirf clean hai, split ki zaroorat nahi.                                                                                                                            |

### Screens ko split karne ka asli test

Line count galat signal hai. Ye dekho:

```bash
# ek screen ke andar kitne alag concerns hain?
grep -c "useState" <screen>   # > 10 = kai cheezein ek hi component me
grep -c "<Modal" <screen>     # > 1  = poora sub-flow andar hai
grep -c "useEffect" <screen>  # > 5  = data fetching + side effects mile hue
```

Teenon zyada = split karo. Sirf lines zyada = chhod do, wo bas lamba screen hai.

Ye list jaan-boojh kar hai. "Bikhra hua" aur "bhool gaya" me farq hai.

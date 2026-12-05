# Code structure — rules, and why

Ye page ek hi sawaal ka jawab deta hai: **naya file kahan jaayega?** Agar aapko
har baar ye sochna pade ki kuch kahan rakhein, to structure kaam nahi kar raha.

Last arranged: **2026-12-04**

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

| Aap kya likh rahe hain | Kahan | Udaharan |
|---|---|---|
| Supabase call + uski state | `features/<area>/hooks/use*.ts` | `useOrderReturn`, `useMerchantInventory` |
| Us feature ke types | `features/<area>/types.ts` | `features/rider/types.ts` |
| Sirf us screen ka layout | `screens/<area>/*Styles.ts` | `loginStyles.ts`, `servicesStyles.ts` |
| Do screens se zyada use hone wala UI | `shared/ui/` | `CoreKit`, `PremiumKit` |
| Ek hi screen ka chhota helper component | usi screen file me | — |
| Kuch bhi jo React use karta hai | `apps/mobile/src/` ke andar | — |
| Kuch bhi jo React use nahi karta, sirf math/strings | `packages/shared/` | `zCoinTiers`, `formatRupees` |
| Design tokens (colour, spacing, radius) | `packages/shared/tokens` | `BRAND_COLORS`, `SPACING` |

**Styles kab alag karein:** jab file 400+ lines ki ho aur style block 100+ lines
ka ho. Neeche isi baat ka rule hai.

---

## 3. Jo aaj badla

| Kya | Pehle | Ab |
|---|---|---|
| Screen-level hooks | `screens/customer/orders/*.ts` (5 files) | `features/customer/hooks/` |
| `PressableScale` | **do** implementations — `CoreKit` (Animated) aur `PremiumKit` (Reanimated + haptics) | ek, `PremiumKit` me; `CoreKit` re-export karta hai |
| `ServicesScreen` | 882 lines, styles andar | 818 + `servicesStyles.ts` |
| `MerchantDashboardScreen` | 862 lines, styles **beech me** (view aur screen ke beech) | 486 + `merchantDashboardStyles.ts` |
| `qa-screenshots/` | 92 PNG, 20 MB, Git me tracked | Git se bahar (`.gitignore`), disk pe safe |
| dependency rule | `(^|/)services/` — `customer/services/` pe galat lagta tha | `^src/services/` — sirf asli I/O layer |

### `PressableScale` kyun ek hona chahiye

Do implementations ka matlab tha: same button, alag feel — ek me spring, doosre
me Reanimated + haptic. Screen ne jo import kiya, uske hisaab se behaviour badal
jaata. Ab sirf `PremiumKit` wala hai (superset: configurable `pressScale`,
optional haptic, container style), aur `CoreKit` use re-export karta hai taaki
koi import path na toote.

---

## 4. Do i18n systems — jaan-boojh kar

Ye galti nahi hai:

| System | Kaise | Kaun use karta hai |
|---|---|---|
| `i18n/en.ts` + `hi/hi-Latn/mr` | keyed (`t.sendOtpBtn`) | 12 screens |
| `i18n/uiText*.ts` (4 catalogs) | **source-text lookup** — `LocalizedText` English phrase dekhta hai aur translate karta hai | 42 screens |

Source-text lookup `components/LocalizedText.tsx` me hai: JSX me English likho,
wo catalog me dhundh ke translate kar deta hai, na mile to English hi dikha deta
hai. Iska faayda: purani screens ko chhue bina translation add ho jaati hai.
Nuksaan: do jagah likhna padta hai.

**Naya screen likh rahe ho to `t.*` (keyed) use karo.** `uiText` purane screens
ke liye hai; use migrate karna alag project hai aur uske bina bhi kuch toota
nahi hai.

---

## 5. Rules jo gate karte hain

| Gate | Kya pakadta hai |
|---|---|
| `npm run verify:export` | `dist/` committed code se match karta hai |
| `depcruise` | layer violation, orphan modules |
| `security-check.mjs` | demo OTP jaise regressions wapas na aayein |
| `node --test` | 192 tests — including **DB-UI parity** (return reasons UI vs migration) |
| Gitleaks | secrets, CLI se (action nahi — dekho `security.yml`) |

Har gate **kuch aisa** pakadta hai jo code review me nahi dikhega. Isi liye
`services-must-not-import-screens` ko anchor kiya gaya, hataya nahi: rule sahi
tha, uska pattern galat tha.

---

## 6. Jo abhi bhi bikhra hai (jaan-boojh kar chhoda)

| Cheez | Kyun chhoda |
|---|---|
| `src/navigation/` vs `src/core/navigation/` | Naam confusing hai par 44 imports hain. `navigation/` = routing (navigators, param types); `core/navigation/` = tab bar + cart animation. Rename karne se diff bada hogaa, faayda kam. Comment me likh diya. |
| 15+ screens me inline styles | Ek-ek karke karna hai; ek commit me 15 screens chhuna review ko adhoora kar deta hai. `ServicesScreen` aur `MerchantDashboardScreen` sabse bade the, wo ho gaye. |
| `features/*/types.ts` 4 files | Namespace theek hai (per-feature), par `kyc-types.ts` jaisa naam `types.ts` hona chahiye tha. |
| `i18n/uiText*` 4 catalogs | Duplicate nahi, alag system hai — upar section 4. |

Ye list jaan-boojh kar hai. "Bikhra hua" aur "bhool gaya" me farq hai.

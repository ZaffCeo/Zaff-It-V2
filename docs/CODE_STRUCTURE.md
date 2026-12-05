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

## 4. Do i18n systems — jaan-boojh kar

Ye galti nahi hai:

| System                         | Kaise                                                                                      | Kaun use karta hai |
| ------------------------------ | ------------------------------------------------------------------------------------------ | ------------------ |
| `i18n/en.ts` + `hi/hi-Latn/mr` | keyed (`t.sendOtpBtn`)                                                                     | 12 screens         |
| `i18n/uiText*.ts` (4 catalogs) | **source-text lookup** — `LocalizedText` English phrase dekhta hai aur translate karta hai | 42 screens         |

Source-text lookup `components/LocalizedText.tsx` me hai: JSX me English likho,
wo catalog me dhundh ke translate kar deta hai, na mile to English hi dikha deta
hai. Iska faayda: purani screens ko chhue bina translation add ho jaati hai.
Nuksaan: do jagah likhna padta hai.

**Naya screen likh rahe ho to `t.*` (keyed) use karo.** `uiText` purane screens
ke liye hai; use migrate karna alag project hai aur uske bina bhi kuch toota
nahi hai.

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
| `npm run structure:check` | 7 structural rules — size ratchet, ek screen = ek `<Modal>`, kit sirf barrel se, layer violations (neeche) |
| `npm run verify:export`   | `dist/` committed code se match karta hai                                                                  |
| `depcruise`               | layer violation, orphan modules                                                                            |
| `security-check.mjs`      | demo OTP jaise regressions wapas na aayein                                                                 |
| `node --test`             | 192 tests — including **DB-UI parity** (return reasons UI vs migration)                                    |
| Gitleaks                  | secrets, CLI se (action nahi — dekho `security.yml`)                                                       |

Har gate **kuch aisa** pakadta hai jo code review me nahi dikhega. Isi liye
`services-must-not-import-screens` ko anchor kiya gaya, hataya nahi: rule sahi
tha, uska pattern galat tha.

---

## 6. Jo abhi bhi bikhra hai (jaan-boojh kar chhoda)

| Cheez                                          | Kyun chhoda                                                                                                                                                                                                                                                               |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/navigation/` vs `src/core/navigation/`    | Naam confusing hai par 44 imports hain. `navigation/` = routing (navigators, param types); `core/navigation/` = tab bar + cart animation. Rename karne se diff bada hogaa, faayda kam. Comment me likh diya.                                                              |
| 6 screens 900+ lines ke                        | Sab measured aur **budgeted** hain (`scripts/check-structure.mjs`). Aaj badh nahi sakte, kam ho sakte hain. Sabse bada: `AccountComplianceScreen` 1367.                                                                                                                   |
| 4 screens me 2–3 `<Modal>`                     | Wahi ratchet: `AccountCompliance` 3, `CustomerHome` 3, `AdminApprovals` 2, `Services` 2. Har ek ek-ek karke niklega.                                                                                                                                                      |
| `PremiumKit` ek 912-line file me 13 components | Per-component split script se try kiya, style blocks duplicate ho gaye, revert kiya. Barrel (`shared/ui/index.ts`) public surface de deta hai, isliye abhi split ki **zaroorat nahi** — sirf tab karein jab kisi component ko alag rakhna ho. Hand-split, script se nahi. |
| `features/*/types.ts` 4 files                  | Namespace theek hai (per-feature), par `kyc-types.ts` jaisa naam `types.ts` hona chahiye tha.                                                                                                                                                                             |
| `i18n/uiText*` 4 catalogs                      | Duplicate nahi, alag system hai — upar section 4.                                                                                                                                                                                                                         |

Ye list jaan-boojh kar hai. "Bikhra hua" aur "bhool gaya" me farq hai.

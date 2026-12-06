# Structure work — final report

**Date:** 2026-11-26 · **branch:** `arena/565f9ef2-zaff-it-v2` · **main:** `cfc9406`

Ye report un do sawaalon ka jawab hai jo aapne poochhe:

1. *"Pichle arrangements me kuch delete to nahi kiya — features jo kaam ke the?"*
2. *"Dead kya hai — list do."*

Aur teesra jo aapne kaha: **"delete nahi karna, poochhe bager kuch."** — usko
pura follow kiya gaya. Neeche har number script se aaya hai, yaad se nahi.

---

## 1. Kuch delete hua? — Nahi.

```
$ node scripts/audit-features.mjs
1. DELETED FILES since 4f73c60~1: 3
2. SCREENS: 43 total, 0 unreachable
3. BROKEN REFERENCES: 0 RPC(s) called but not defined in SQL (78 calls checked)
4. DATABASE SURFACE: 131 SQL functions, 0 unreachable
```

Teen deleted files **structure work se pehle** ki hain (Pass 8, i18n restructure),
aur wo bhi delete nahi — **move**:

| File | Kya hua |
| --- | --- |
| `i18n/indicFontAssets.ts` | `i18n/fonts/` me **move** (11 → 15 lines) |
| `i18n/indicFontAssets.web.ts` | `i18n/fonts/` me **move** (11 → 11 lines, bilkul same) |
| `i18n/translations.ts` | Delete hui — **isme 0 strings thi**, poora file `export * from './index'` tha. Saare 336 keys `locales/` me zinda hain |

**Pass 13–25 me: 0 files gayi, 0 exported symbol hata.**

### Ek cheez jo dhyaan maangti hai (aur jaan-boojh kar nahi ki)

Pass 13 me **95 style keys** hataye gaye (~515 lines) — wo `*Styles.ts` keys jinka
koi reference nahi tha. Ye **styling** thi, **feature** nahi: koi screen unhe use
nahi karti thi. Verification: har key ko us stylesheet ko import karne wale **har
file** ke source me whole-word match kiya gaya.

Aur ye permanent gate hai — structure rule 12 har commit par wahi check chalata
hai. Usne ek key pakdi bhi jo haath se chhoot gayi thi (`emailWrap`).

---

## 2. Dead kya hai — poori list

### 2.1 Sach me dead (4) — **delete nahi ki, aapke kehne par**

| Symbol | File | Kya hai |
| --- | --- | --- |
| `SUPABASE_ANON_KEY` | `core/api/supabase.ts` | Anon key ko value ki tarah export karta hai. Client already usse bana hua hai; export karna hi key ko log me laane ka rasta hai |
| `activeOtpChannelLabel` | `core/auth/otpAuth.ts` | "Demo OTP"/"Supabase SMS" caption deta tha jo login screen ab render nahi karti |
| `revealBar` | `core/navigation/useScrollVisibility.ts` | Modal khulne par dock force-show karta tha; naye modals apna backdrop khud rakhte hain |
| `isBannerRow` | `features/home/homeRows.ts` | Type guard; consumers seedha `row.kind` par switch karte hain |

**Chahein to ek chhota pass me hata denge** — kul ~15 minute ka kaam. Aapke bina
haath nahi lagayenge.

### 2.2 API hai, leftover nahi (3) — rakhna sahi hai

| Symbol | Kyun rakhna hai |
| --- | --- |
| `NoInternetState` | `EmptyState`/`ErrorState` ka bhai; offline detection abhi wire nahi hui |
| `APP_LOCK_STORAGE_KEY` | Poora `appLock` module jaan-boojh kar unwired hai — screen aane par use hoga |
| `WELCOME_TRANSITION_MS` | Carousel animate karta hai par number call site par inline hai — isse **use** karna chahiye, delete nahi |

Ye teeno `dead-exports.test.ts` se pinned hain — koi naya dead export chupchaap
nahi aa sakta.

### 2.3 "Unused" nahi hai — ye trap hai (46 functions)

Pehli baar audit chalaya to **46 SQL functions "unused"** dikhe. **Sab zinda hain:**

- **9** `TRIGGER` functions (`handle_new_user`, `trg_settle_on_delivered`, …) — Postgres bulata hai
- **9** RLS helpers (`has_role`, `wallet_credit`, `redeem_coins`, …) — policies use karti hain
- **9** `pg_cron` jobs (`build_seller_settlements`, `expire_wallet_credits`, …) — scheduler chalata hai
- **19** doosre SQL functions se called (`validate_coupon` checkout se, …)

> **Agar koi inhe "cleanup" samajh kar delete kar deta, to payments, wallets,
> settlements aur push notifications band ho jaate — aur app compile bhi hota
> rehta, aur saare tests bhi pass ho jaate.**

Isi liye script ab chaaron kism classify karta hai aur **0 unreachable** deta hai.

Ek aur false alarm: pehla version sirf `apps/mobile/src` dekhta tha, to
`audit_logs` dead dikha — jabki **Razorpay webhook har payment par** usme likhta
hai. Ab edge functions bhi scan hote hain.

---

## 3. Kya kaam kar raha hai (numbers)

| Cheez | Count |
| --- | --- |
| Screens | **43** — sab navigator se reachable |
| Edge functions | **16** — sab deployed |
| RPC calls (app + edge) | **78** — sab migrations me defined |
| SQL functions / tables / migrations | 131 / 105 / 87 |
| Tests | **252** (kahin se 246 se badhe, kabhi ghate nahi) |
| Features tracked | 137 → **39 ✅ · 44 🟡 · 54 ⬜** |

54 ⬜ = Phase 2–3 ka kaam (family accounts, AI feed, subscriptions) — wo kabhi
bana hi nahi, khoya nahi.

### Jo ✅ dikhta hai par chalega nahi jab tak secret nahi milta

| Feature | Kya chahiye | Doc |
| --- | --- | --- |
| Email OTP | Custom SMTP (Brevo) | `docs/EMAIL_OTP_SETUP.md` |
| Production OTP SMS | `FAST2SMS_API_KEY` | `docs/LAUNCH_KEYS.md` |
| Zaffy AI jawab | `GEMINI_API_KEY` (Supabase secrets) | `docs/LAUNCH_KEYS.md` |
| Deploy | `CLOUDFLARE_API_TOKEN` (har PR par red Workers check sirf yahi hai) | `docs/LAUNCH_KEYS.md` |

---

## 4. Professional arrangement — is round me kya hua

| Pass | Kaam | Nateeja |
| --- | --- | --- |
| 19 | Medicine screen 4 bhasha me | 21 → **0** strings |
| 20 | Zaff Service 4 bhasha me | 20 → **4** · Hinglish hints ka parda khola |
| 21 | Product detail 4 bhasha me | 18 → **1** (wo 1 demo data hai, jaan-boojh kar chhoda) |
| 22 | Laundry 4 bhasha me | 12 → **0** |
| 24 | VIP concierge 4 bhasha me | 16 → **0** |
| 25 | Add-address modal alag file me | 799 → **498** lines |
| 23 | **Deletion audit + gate** | koi deletion nahi — script se sabit |

**I18n debt: 514 → 432** (82 strings translated, 4 bhashaon me).

### Pass 25 ki sabak jo likhne layak hai

Maine add-address modal pehle **scratch se** likh diya — usme `styles.labelRow`
aur `styles.saveBtn` invent kiye (**dono exist nahi karte**), "Makrana
Serviceable" badge chhoda, aur strings badle. TypeScript ne pakda, par asli baat:

> **Refactor code move kar sakta hai — sajā nahi sakta.**

Usse phenk kar **verbatim** extraction kiya: JSX script se copy, sirf re-indent,
sirf identifiers → props. Verification: **0 missing style keys, 0 naye strings
code me.**

---

## 5. Aage kya kar sakte hain (aapki marzi)

1. **Wo 4 dead symbols delete karein** (~15 min, alag PR) — aapke "haan" ki zaroorat
2. **432 hardcoded strings** translate karein — bada kaam, pass-by-pass
3. **177 hex colour literals** tokens me shift karein
4. **Top 4 screens** (Wallet 1011 / LoginOtp 989 / CartCheckout 979 / Account 971) aur todna
5. **Kuch nahi** — structure ab clean hai, gate lage hue hain

Kuch bhi delete karne se pehle main **aapko poochhunga**, har baar.

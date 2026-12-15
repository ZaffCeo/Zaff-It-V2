# Backend ↔ frontend gap — 2026-12-14

Source: QA report supplied by the founder (code-reading pass over 109 migrations,
176 RPCs, 125 tables, 16 edge functions and 257 app files; `tsc` exit 0,
`npm run test:node` 0 failures, nothing executed against a real database or device).

The report is kept verbatim below. **A verification pass against a real Postgres
was run on 2026-11-26 (PGlite, all 147 migrations) — see §0. Two of its bugs were
real and are fixed by migration 147; one was already fixed before the report was
written; three are frontend-only and stay open here.**

---

## 0. Verification (added — what the database actually does)

`node scripts/test-sql-coupon-path.mjs` — 33 checks, all passing.

| Report item                                                                                     | Verdict                                                                                                                                                                                                                                                                                                          | Evidence                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Bug 1 — merchant Accept/Reject/Packing/Ready breaks on `permission denied for table orders`** | **Stale.** `orders` UPDATE _is_ denied to `authenticated` (091/138 — the report is right about the grant), but the app no longer updates the table: `useMerchantOrders.ts` calls `merchant_set_order_status` (138), which accepts, packs, marks ready and cancels, refuses `delivered`, and refuses other shops. | Test proves: direct `update orders` → `permission denied`; `merchant_set_order_status('accepted'                                                                                                                                                                                                                                                                                                   | 'preparing' | 'ready_for_pickup')`→ ok;`'delivered'`→`status_not_allowed`; another shop → `not_your_order`. The report's `:197` line reference is from a revision before 138. |
| **Bug 2 — `ZAFFFIRST` can never be applied**                                                    | **Real.** Seeded into `coupons` (017); the live pricing/checkout functions (139) and `cart-preview` read `promotions` only.                                                                                                                                                                                      | **Fixed by 147**: every coupon is projected into `promotions` (insert/update trigger + backfill), so the code the banner advertises resolves on the path customers use. Test: `ZAFFFIRST` order inserts; projection carries flat ₹50 / min ₹199 / 1000 uses.                                                                                                                                       |
| **Bug 3 — two coupon systems; per-user limit unenforceable**                                    | **Real, and worse than reported.** `coupon_redemptions` was never written by anything, and `promotions.used_count` was checked but never incremented on the live path — so neither the per-user limit nor the global cap was real.                                                                               | **Fixed by 147**: an `orders` BEFORE INSERT guard enforces active window, minimum order, global cap and per-user cap for any code that exists in `coupons`; an AFTER INSERT recorder writes `coupon_redemptions` and increments `used_count`. Test: 3 uses allowed, 4th refused `COUPON_PER_USER_LIMIT`; `validate_coupon` now agrees (`per_user_limit_reached`); promotions-only codes untouched. |
| **Bug 4 — rider GPS never written; dispatch ranking dead**                                      | **Confirmed at schema level.** `rider_locations` has no trigger and 0 rows, so 089's "recent location" selection can match nobody.                                                                                                                                                                               | Test asserts no trigger + zero rows. The fix is app-side (a location write while on shift) plus a freshness window in dispatch — not a migration.                                                                                                                                                                                                                                                  |
| **Bug 5 — uploads never call `r2-presign-upload`**                                              | Not disputable by SQL (no code path calls it); the consequences listed (prescription photo null, KYC selfie gate off, return proof missing) follow from that.                                                                                                                                                    | Open — app work.                                                                                                                                                                                                                                                                                                                                                                                   |
| **Bug 6 — fallback products/stores shown before live data**                                     | **Confirmed** for the store-id half: `str_zaff_fresh_godown` is not a UUID, so a tap asks Postgres for a UUID comparison that cannot parse.                                                                                                                                                                      | Test asserts the type error. The fix is to stop shipping fallbacks in production builds — app work.                                                                                                                                                                                                                                                                                                |
| **Bug 7 — dead frontend code**                                                                  | Not a database question.                                                                                                                                                                                                                                                                                         | Open — app work.                                                                                                                                                                                                                                                                                                                                                                                   |

**What this changes about the report's framing:** the "merchant screen is broken"
blocker is not real, so the seller app is not on fire. The coupon findings were
two live money/trust bugs (a banner for a code that cannot work, and a limit that
did not exist) and are now closed server-side. Bugs 4–7 are frontend work and are
_not_ claimed as fixed.

---

## 1. The report, as received

**Kya check kiya:** 109 migrations (176 RPC, 125 table), 16 edge functions, 257 app
files. Dono taraf ka naam-milaan kiya. `tsc` exit 0, `npm run test:node` 0 fail.
Real database ya device par kuch nahi chalaya — sab code-reading se hai.

**Frontend → backend:** koi screen aisi nahi jo band table ya hataye gaye function
ko call kare. Sab calls resolve hote hain.

**Bugs (code se confirm):**

1. **Merchant ka Accept / Reject / Packing / Ready tootega.** `useMerchantOrders.ts:197`
   seedha `orders` table update karta hai. Migration 091 ne `authenticated` se
   `UPDATE orders` hata diya, aur baad me wapas grant nahi hua. Isliye har tap par
   "permission denied for table orders" aayega. 091 ka comment kehta hai "no client
   file updates orders directly" — wo galat hai.
2. **`ZAFFFIRST` coupon kabhi lag nahi sakta.** Ye `coupons` table me seed hota hai
   (017), par checkout `promotions` table padhta hai (cart-preview + 045). Bill pehle
   ₹50 off dikhata hai, phir server "Invalid or expired promo code" bol ke code hata
   deta hai. `ZAFFMAKRANA` sirf MKN-CENTRAL zone me valid hai — doosre zone me wahi
   hota hai.
3. **Do coupon system.** `validate_coupon` + `coupon_redemptions` (per-user limit
   wala) kahin call nahi hote. Live path me sirf global `usage_limit` hai — ek
   customer jitni baar chahe wahi code laga sakta hai.
4. **Rider GPS kahin write nahi hota.** `rider_locations` app kabhi bharta nahi.
   `089` dispatch me "recent location" se rider chunta hai — table khaali hai, isliye
   wo ranking dead hai. Customer ko live rider location/map bhi nahi milta (koi map
   library hi nahi).
5. **Upload ka rasta nahi.** `r2-presign-upload` deploy hai par app kabhi call nahi
   karta. Isliye prescription photo hamesha `null`, KYC selfie gate band, return
   proof photo attach nahi hoti.
6. **Home/Explore par banaye hue products/stores.** Home `FALLBACK_PRODUCTS` se start
   hota hai (production me pehle frame par 9 fake products + price). Live stores
   khaali ho to `FALLBACK_STORES` dikhta hai jinke id UUID nahi
   (`str_zaff_fresh_godown`) — tap karne par StoreDetail load fail.
7. **Dead frontend code:** barcode lookup (`productLookup`/Open Food Facts) kisi
   screen me nahi, `useShieldAdmin` hook ka koi screen nahi, merchant product
   add/edit hi nahi kar sakta.

**Backend hai, UI nahi:** flash sales, coupon engine + validate_coupon, recommended
products, `apply_referral_code` (code daalne ki screen nahi), product/store reviews,
disputes, Shield admin console, settlements reconcile, connected apps ki live list.

**UI dikhata hai, backend nahi:** Explore ke "Coming soon" tiles, ShopByCategory ke 11
non-live tiles, VIP giveaways, nearby-stores fallback — ye saare copy me honest hain,
bug nahi.

Runtime par kuch verify nahi hua (DB/device nahi tha). Bug 1 aur 2 ko staging DB par
ek test se pakka kar lena.

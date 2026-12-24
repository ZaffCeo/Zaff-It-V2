# Teen app, ek app ke andar — ReUse, Food, Property

**Likha: 2026-12-22.** Founder ka instruction: ReUse, Food aur Property poore alag
feature hain, "poora alag app bas Zaff-It ke andar". Yeh doc batata hai ki uska matlab
architecture me kya hai, har app ke andar kya-kya hai, aur aaj kya bana hua hai.

Rule jo teenon par lagta hai: **jo screen promise karti hai, wahi database karta hai.**
Ek app ka apna table, apna route, apna naam — aur jahan paisa nahi jaata, wahan "paisa
safe hai" nahi likha jaata.

---

## 0. "Alag app" ka matlab yahan

| Cheez | Har vertical ka apna | Platform ke saath shared |
|---|---|---|
| Screen + stack | haan (`Food`, `ReUse`, `Property` — alag routes) | — |
| Bottom navigation | apna dock/section, Zaff-It tab bar ke andar nahi | back → Zaff-It home |
| Tables | `food_*`, `reuse_*`, `property_*` — koi shared listing table nahi | `auth.users`, `notifications`, `addresses` |
| Vocabulary | dish/kitchen · item/deal · intent/deposit/brokerage | — |
| Roles | customer (+ merchant for food) | `my_roles()`, approvals |
| Money | har app apna faisla karti hai (teenon me aaj: nahi) | Razorpay checkout (jahan lage) |

Alag **database** nahi — wahi Postgres. Do DB ka matlab do RLS set, do backup, aur har
bug par naya sawaal: "sach kaunse DB me hai?" (`properties-and-books.md` §1).

---

## 1. Zaff ReUse — saamaan

**Aaj live:** buy/rent/wishlist/chats dock, deal strip, item sheet, radius filter,
seller ke doosre items, 48-ghante freshness.

| Screen | Kaam |
|---|---|
| Buy / Rent | grid + category + radius + search |
| Wishlist | saved items |
| Chats | deal thread per listing |
| Sell | guided composer (photo, price, condition, handover) |

**Agla:** apni listings + "renew karo", report/remove, deal pura hua (settle) ka
customer-facing state. **Paisa:** abhi app me nahi — handover par cash/UPI; `held`
status ka matlab "deal pakki" hai, escrow nahi (par Copy: `reuseDealNote`).

---

## 2. Zaff Food — local restaurants

**Aaj live:** platform dish catalogue (`get_food_menu`), meal-window sections, "kitchens
open now" rail (dish count + cheapest), combos priced from one store's real listings,
dish → cart, photo credits.

**Yeh Zomato/Swiggy jaisa app banne ke liye jo chahiye, aur iska sach:**

| Layer | Aaj | Agla step |
|---|---|---|
| Restaurant account | merchant role + store rows exist (grocery) | restaurant profile, timings, menu publish |
| Menu | platform dishes, per-store stock | restaurant-owned menu rows, availability toggle |
| Order | grocery checkout + rider network | prep time, per-restaurant cart, reject/accept |
| Delivery | rider assignment exists | food-specific SLA + packaging |
| Money | Razorpay checkout | restaurant payout ledger (kyun, kab, kitna) |

**Jo hum nahi karenge:** rating invent karna (koi rating column nahi hai), prep time
guess karna, ya "FSSAI verified" likhna jab tak license number verify na ho.

---

## 3. Zaff Property — jagah

`docs/product/properties-and-books.md` §2 poora scope deta hai. Aaj ka implementation:

| Cheez | File |
|---|---|
| Tables + RLS | `infrastructure/database/212_property_listings.sql` |
| Sample rows (guarded, `is_demo`) | `213_property_demo_listings.sql` |
| Model + filters + money lines | `apps/mobile/src/features/property/propertyModel.ts` |
| Loader + lead write | `apps/mobile/src/features/property/useProperties.ts` |
| Browse screen | `screens/customer/property/PropertyScreen.tsx` |
| Item sheet (visit) | `screens/customer/property/PropertyItemSheet.tsx` |
| Service ask sheet | `screens/customer/property/PropertyServiceSheet.tsx` |
| Tests (10) | `apps/mobile/__tests__/property-model.test.ts` |

**Live:** rent/buy/commercial browse, locality search, BHK floor, deposit aur brokerage
alag lines me, "khaali kab se", visit lead, aur broker/vakil/typist/stamp ka ask.

**Agla:** owner listing flow (photo upload + quality score), saved search + alert,
report, price stats (apne data se), visit slots, RERA admin check.

**Services ka sach:** v1 me providers ki list nahi hai. Tile ek `property_leads` row
banata hai (`kind = broker|legal|typing|stamp`) aur saaf likha hai ki hum call karenge.
Nakli vakil ki list se behtar hai ek sach wala callback — aur yeh rows hi batayengi ki
pehle kaun onboard karna hai.

**Paisa:** koi booking amount, advance, token ya deposit Zaff ke paas nahi. Deposit
malik ka, brokerage broker ka — dono listing par alag lines me. Agreement/lease ka
template aur stamp-duty guidance agla step hai, par paisa tab bhi Zaff ke account me
nahi jaayega jab tak refund aur dispute ka jawab nahi hai.

---

## 4. Verticals ek doosre se kaise juude hain (2026-12-22)

Research aur decisions: `docs/product/vertical-feature-research-2026-12-22.md`.

Code me teen cheezein:

| File | Kaam |
|---|---|
| `features/verticals/registry.ts` | har vertical ka ek sach: route, `tablePrefix`, naam key, icon, `money: 'none' \| 'checkout'` |
| `features/verticals/crossLinks.ts` | context se links; self-link nahi, "coming soon" nahi, sirf chalti hui screen |
| `components/CrossLinkRow.tsx` | wahi row teen screens par |

Link ke niyam jo test me pin hain (`__tests__/verticals.test.ts`):

- registry ka `tablePrefix` asli migration me `create table public.<prefix>*` hona chahiye;
- koi vertical apne aap ko link nahi karta;
- property (rent/sale) → Move + ReUse; commercial → sirf Move (dukaan me ghar ka saamaan nahi);
- ReUse heavy item (furniture/appliances/kitchen) → Move + Property rent; halka item (books) → kuch nahi;
- Food → ReUse (function ke bartan) + Property commercial (cloud kitchen);
- property route `intent` param leta hai, isliye Food se "cloud kitchen" tap karne par seedha
  commercial tab khulta hai — link ka matlab ek tap bachana hai, do nahi.

Yeh "deeply linked" ka matlab hai: **ek registry, ek link function, teen entry points** —
teen jagah hardcoded `navigate` nahi. Standalone app banane ka din aaya to registry se
vertical nikalta hai, screen ka code wahi rehta hai.

---

## 5. Owner side: apni listing daalo (2026-12-22)

Vertical customer-side chalta hai, par bina owner door ke woh catalogue hai, marketplace
nahi. Property ka composer ship ho gaya:

| File | Kaam |
|---|---|
| `features/property/propertyCompose.ts` | draft, validation, `draftToRow` — pure, 9 tests |
| `features/property/usePropertyPhoto.ts` | pick + R2 presign upload (`property_photo` purpose) |
| `screens/customer/property/PropertyComposeSheet.tsx` | form: intent, type, BHK, title, mohalla, price, deposit, brokerage, photo |

Teen niyam code me bandhe hue hain, form me nahi:

1. **BHK sirf ghar par.** Plot/dukaan par field hi nahi dikhta, aur payload `null` likhta
   hai — `0` likhna baad me filter ko jhooth bolta hai.
2. **Sale par deposit box hi nahi.** Token money wahi fraud hai jisse yeh vertical bacha
   hua hai; typed value `draftToRow` phenk deta hai.
3. **Brokerage ka default 0**, aur helper line kehti hai "broker nahi hai to 0 likho" —
   card ₹0 chhaapta hai.

Photo optional hai aur upload fail hone par sheet **bolti hai** — chup-chaap photo kho dena
us owner se jhooth hai jisne picture chuni thi. Listing 60 din me khud expire hoti hai
(SQL default), jo portal ko kabadkhana banne se rokta hai.

Abhi nahi: description, RERA number field, listing edit/pause. Owner flows me agla kaam
"meri listings" (edit/pause/renew) hai.

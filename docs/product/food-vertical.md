# Zaff Food — Delivery me ek aur option, aur uska pehla eent

**Likha: 2026-11-26.** Aapne do cheezein kahi: Delivery me **Food** ka option, aur search
results ke baad **Veg / Non-veg** filter. Doosra aaj ship ho gaya (neeche §4); pehla ye
doc hai — scope, aur wo teen cheezein jo pehle theek karni hongi.

**Ask 5 (usi din):** seller me restaurants honge; Food option kahan rakhein (internet
research ke saath); dish ki legal pics database me. Teeno ke jawab §7–§9 me.

---

## 1. "Food" ka matlab yahan kya hai

Makrana me food delivery ka matlab pizza app nahi hai. Do cheezein chalti hain:

| Kaun                          | Kya                                      | Kab                     |
| ----------------------------- | ---------------------------------------- | ----------------------- |
| **Restaurant / dhaba**        | thali, paratha, sabzi, chowmein, biryani | dopahar 12–3, raat 7–11 |
| **Tiffin / ghar ka khana**    | mahine ka dabba, roz do waqt             | subah 7–9, sham 6–8     |
| (baad me) **Bakery / sweets** | cake, mithai, namkeen                    | poore din               |

Ye **naya vertical** hai, ReUse ka naya rail nahi — jaise properties. Kyun, section 5.

Ek baat saaf: **Zaff khud khana nahi banayega.** Restaurant merchant hai, uska kitchen
uska hai, licence uske paas. Zaff sirf order leta hai, rider bhejta hai, paisa samet
karta hai. Isliye "15 minute me garam" jaisa koi vaada hum nahi kar sakte — jo hum kar
sakte hain wo hai **"kitchen ne tayyar likha hai: 20–30 min"**, aur wahi dikhega.

---

## 2. Jo pehle se maujood hai (naya banane ki zaroorat nahi)

Bahut kuch already bana hua hai, aur Food ko usi par khada hona chahiye:

- `stores` + `store_products` + `inventory` — merchant ka menu usi tarah catalogue hai.
- `products.is_veg` / naya **`dietary`** (205) — veg/non-veg ka sach, aur search filter.
- `orders`, `order_items`, `payments`, `refunds`, COD + kill switch — paisa ka poora flow.
- `delivery_tasks`, batches, handover OTP, rider duty — rider ka flow.
- `service_zones`, service hours (024) — kis waqt order le sakte hain.
- `ops_vertical_config` — ek flag se vertical band/chalu.

Naya chahiye sirf wo jo **khane** ke liye khaas hai: prep time, menu ka "aaj available
nahi", packaging charge, aur veg/non-veg ka mark (jo ban gaya).

---

## 3. V1 ka scope (chhota, aur isliye launch ho sakne wala)

**Customer:**

1. Home par **Food** ka apna entry (ReUse aur Fresh ke saath, alag rail).
2. Restaurant list: khula/band, distance, prep time, veg-only toggle.
3. Menu: category-wise, item par veg/non-veg mark, "aaj khatam" ka sach.
4. Item add → cart → checkout (wahi cart, wahi checkout, koi doosra paisa flow nahi).
5. Checkout par: **packaging charge alag line me**, GST alag line me, delivery fee alag.
6. Order ke baad: "Restaurant ne confirm kiya" → "Rider nikal gaya" → "Pahunch gaya".

**Merchant:**

1. Menu manage: item, price, veg/non-veg, prep time, "aaj band" toggle.
2. Order accept/reject (reject ka reason chuna jaata hai, likhna nahi padta).
3. Busy mode: ek switch, naye order band.

**Nahi karenge (v1):**

- Table booking, dine-in, loyalty, "combo builder".
- Alcohol — legal licence ka kaam, aur Makrana me abhi nahi.
- Scheduled order (kal ke liye) — pehle aaj ka flow chalna chahiye.
- Live "rider 2 minute door" ka minute-by-minute vaada; jo data hai wahi dikhega.

---

## 4. Veg / Non-veg filter — jo aaj ship hua

Search ke baad ab do chips hain: **Veg** (hare chaukor me hara gol) aur **Non-veg** (bhure
chaukor me bhura tirka), aur har result par wahi mark — sirf tab jab database me record ho.

| Cheez                                                                 | Kahan                                        |
| --------------------------------------------------------------------- | -------------------------------------------- |
| `products.dietary` — `veg` / `non_veg` / `egg` / **NULL = pata nahi** | migration `205`                              |
| Filter server par (`p_diet`), page par nahi — warna page 2 khaali     | `205` me `search_products`                   |
| Mark ka component (drawn, image nahi)                                 | `features/catalogue/components/DietMark.tsx` |
| Chips                                                                 | `SearchFilterBar.tsx`                        |
| 4 bhashaon me label + a11y                                            | `i18n/locales/*.ts`                          |

**Ek asli bug jo isi kaam me mila:** `is_veg` chaar poha SKU par `false` tha (import ne OFF
ka galat field padha), aur product page unke neeche **"Non-veg" chhap raha tha**. 205 ne wo
chaar rows theek kiye, aur page ab `dietary` padhta hai — jo record nahi, wahan chip hi nahi.

NULL ka matlab "pata nahi" hai, aur wahi imaandari hai: aaj catalogue ka bada hissa
unrecorded hai, isliye filter chhota shuru hota hai aur badhta jaayega. Ek jhootha hara
chaukor kisi ke khane ke baare me jhooth hai — usse bura kuch nahi.

---

## 5. Food ReUse / Fresh ke andar kyun nahi

Wahi niyam jo properties par: **naya vertical = apna feature, apne tables, apna home
entry, apni `ops_vertical_config` row.** ReUse "saamaan" hai, Fresh "kaccha saamaan" hai,
Food "abhi bana hua khana" hai — teenon ka lifecycle, timing aur refund niyam alag hain.
Ek hi rail me daalne se wo teen cheezein ek jaisi lagne lagti hain jo bilkul alag hain.

Naye tables (migration 206+):

```
food_menus          store_id, name, active, opens_at, closes_at
food_items          store_id, product_id, prep_minutes, packaging_paise,
                    is_available_today, sort, dietary (products se aata hai)
food_orders         order_id, store_id, accepted_at, rejected_at, reject_reason,
                    promised_ready_at
food_busy           store_id, paused_until, reason
```

Reuse: `stores`, `products`, `store_products`, `inventory`, `orders`, `delivery_tasks`,
`media_assets`, `notifications`.

---

## 6. Teen cheezein jo pehle tay karni hongi

1. **GST aur packaging.** Restaurant ka khana 5% GST par aata hai (bina input credit),
   packaged grocery 0–5% — ek hi order me dono aaye to bill do rate par tootega. Ye
   `ops_tax_config` ka kaam hai, aur **checkout ke pehle** dikhna chahiye (CCPA ka drip
   pricing niyam).
2. **Deri par kya.** Khana late aaya to refund? Rider ka fault ya kitchen ka? Ye niyam
   likhna padega — nahi to har dispute ek naya faisla banega.
3. **Merchant ka FSSAI licence.** Khana bechne ke liye licence number chahiye, aur wo
   listing par dikhna chahiye. Bina licence wala merchant Food me list nahi hoga —
   grocery me bhi nahi, par khane me ye non-negotiable hai.

---

## 7. Seller me restaurants (Ask 5)

Aapne kaha: seller me restaurants bhi honge. Research kiya (bade food apps ka merchant
flow) aur repo dekha — **nayi table nahi chahiye**. Restaurant ek naya seller _type_ nahi,
ek naya _flow_ hai uske upar:

**Jo pehle se hai:**

| Cheez                                                    | Kahan                                                                                                      |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `fssai_license`, `gstin`, `kyc_status`, `commission_bps` | `merchants` table (001:89-103) — teeno columns restaurant ke liye bilkul wahi hain jo grocery wale ke liye |
| Merchant + store registration                            | `register_as_merchant` RPC (037) + `MerchantRegistrationScreen`                                            |
| Admin review                                             | `AdminMerchantsScreen`                                                                                     |

**Research se (bade apps ka onboarding):** FSSAI + GST + bank + PAN submit → 3–7 din
verification → draft listing → menu upload (15–25 strong items) → go-live. Owner app
mein: order accept/reject, per-item stock ("aaj khatam"), category-wise timings.

**Jo banana hai:**

1. **Registration me FSSAI number.** Column hai, field nahi. Bina licence wala
   merchant Food me list nahi hoga (§6.3) — to field registration par hi, jab seller
   "Food bechega" bole.
2. **Menu upload ka step.** Grocery ka catalogue import restaurant ke liye nahi —
   wahan 15–25 items: naam, price, veg/non-veg mark, photo, prep time, "aaj khatam".
   Yahi §5 ka `food_menus`/`food_items` hai.
3. **Order accept/reject + busy** — merchant scope me pehle se planned (§3).

**Ek khaali rasta:** bank/IFSC/PAN abhi kahin column nahi hai (044_wave_a me grep se
confirm) — restaurant payouts ke liye wo baad me; pehle release me cash/COD.

---

## 8. Food option kahan rakhein (Ask 5)

Research me bade apps ke do raaste mile: (a) sirf khane ka alag app, (b) ek hi app jisme
khana ek vertical ho. Zaff (b) par hai — aapne kaha "Delivery me Food ka option".
Standing scope bhi yahi: **Food apna vertical hai — apna home entry, apni screen, apni
`ops_vertical_config` row** (jaise Properties ReUse ka hissa nahi tha). Ab placement,
surface by surface:

| Surface                                                                                                 | Verdict                          | Kyun                                                                                                                             |
| ------------------------------------------------------------------------------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **Home ka "More services" strip** (`HomeHeader` ke cards — Medicine, Laundry, Services, ReUse ke saath) | **Haan — pehla door**            | Wahi strip app ka index hai "kya kya milta hai". Medicine wala LIVE-chip pattern uthao.                                          |
| **Home par Food ka apna entry/rail** (ReUse ke banner + rail jaisa)                                     | **Haan — tab, jab menu asli ho** | ReUse wala niyam: door chhota, rail asli. Khali rail render hi nahi hoti (`ReuseEntry` ka apna doc). Pehle sirf card, phir rail. |
| **Apni Food screen** (Medicine/Laundry ki tarah, lazy in `CustomerApp.tsx`)                             | **Haan**                         | Flow research se: location pehle → area → restaurants ki list → menu → cart. Prep time + accept/reject wahi hoti hai.            |
| Grocery ke shelves (CategoryDeepDive, ShopByCategory)                                                   | **Nahi**                         | Wo grocery ke shelves hain. Khana alag lifecycle ka (prep time, "aaj khatam", order accept) — usme daalna dono kharab karega.    |
| Explore                                                                                                 | **Nahi (abhi)**                  | Explore sample data hai (badge ke saath). Food ko sample nahi, LIVE chahiye.                                                     |
| Search                                                                                                  | **Haan — ho chuka**              | Veg/non-veg filter (§4) food items par bhi utna hi kaam karega.                                                                  |

**DB side:** `ops_vertical_config` me `food` ki ek row (033) —
`resolve_vertical_delivery_fee` usi row se fee padhega; `orders.vertical_key` ka
default `'grocery'` hai, food order me `'food'`.

**Naam:** customer-facing naam "Food" / "Khana". Kisi bade food app ka naam app me
kabhi nahi (customer UI ka niyam hai).

---

## 9. Dish ki legal pics — database ka rasta (Ask 5)

Aapne kaha legal pics database me daal lo. **Rasta ban chuka hai** — `product_images`
(012) me `license` aur `attribution` columns pehle se hain, aur live me Open Food Facts
ki images wahi pattern use karti hain (`license = 'CC BY-SA 4.0 (Open Food Facts)'`).

Har image ke saath:

| Column                    | Kya bharna hai                                                                                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `url`                     | image ka link                                                                                                                                                                        |
| `kind`                    | `seller` (merchant khud ki), `real` (kisi se li), `generated` (AI)                                                                                                                   |
| `license`                 | `CC BY-SA 4.0 (Open Food Facts)`, `CC0`, `merchant-owned`…                                                                                                                           |
| `attribution`             | credit line — kaun, kahan se                                                                                                                                                         |
| `ai_generated` + `prompt` | AI ho to dono zaroori. ASCI niyam (~29-12-2026 se): AI image par "created using AI" label, aur **AI se banaya khana jo size/taazgi badhakar dikhaye wo label ke saath bhi mana hai** |
| `status`                  | `approved` — sirf approved public dikhti hai (RLS)                                                                                                                                   |

**Photo kahan se (research):**

1. **Merchant ki apni photo** (`kind='seller'`) — best; rights merchant ke paas.
2. **Openverse** — bina API key, commercial-use filter; har result ke saath license +
   attribution.
3. **Wikimedia Commons** — bina key, per-file license, achhe User-Agent ke saath.
4. Pexels/Unsplash — free par API/attribution ki shartein; last resort.
5. Google Images ka usage-rights filter — **proof nahi**, kabhi source mat maano.

Provider/source URL, photographer, license, retrieval date — sab `product_images` me.
Pic tab jud nahi sakti jab tak dish (`products`/`food_items`) na ho — aur wo 206 hai.

---

## 10. Agla kadam

1. **Menu + merchant ka accept/reject** (206) — sabse chhota loop jo asli order deta hai.
2. **Prep time aur "aaj khatam"** — customer ko jhoothi ETA se bachata hai.
3. **Home ka Food entry** — pehle sirf "More services" card, phir rail jab menu asli ho.
4. **Registration me FSSAI field** (§7) — bina ise Food listing khali hai.

**Aur ek baat saaf:** 206 (food tables), `ops_vertical_config` ki `food` row, aur
inse judi live migrations — **sab aapke explicit go-ahead par**. Ye doc plan hai,
approval nahi.

---

## 11. Ask 6 — kya ship hua (master catalogue + home + combos)

**Dish ki legal pics (§9 ka rasta):** 14 dish ki photos Wikimedia Commons se API se
li gayi — har row me `image_url`, `image_license`, `image_attribution`,
`image_source` (13× CC BY-SA 4.0, mango-lassi CC BY 2.0, masala-chai public domain)
aur `retrieved_at`. `ai_generated = false` sab me. **Mutton biryani ki photo mutton
ki hai — chicken kabhi label mat karo.**

**Master catalogue (seller ka kaam aasan):** `206_food_dish_catalogue.sql` —

| Cheez                      | Kya karti hai                                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `food_dishes`              | 14 dish — naam, veg/non-veg/egg, meal, unit, pic + provenance                                                |
| `food_combos` + items      | 5 curated combos (chai-nashta, south-breakfast, thali-sweet, rajasthani-platter, biryani-combo)              |
| `merchant_add_food_dish()` | 132 wale guards ke saath (not_your_store, mrp/price, duplicate) + `dish_not_found`                           |
| `get_food_menu()`          | anon ko sirf wahi listings jo **asli stock** me hain (store active, product active, `available_to_sell > 0`) |

Seller ko **Add Product sheet me sirf dish pick karni hai** (search + veg/non-veg
filter wala `FoodDishPicker`) — naam, unit aur pic catalogue se apne aate hain, price
shop khud daalta hai. Ya phir free-form product jaise pehle — dono raste khule.

**Home (ReUse jaisa niyam):**

- **Banner hamesha** — tap par Food screen. Ye sirf door hai, koi stock ka wada nahi.
- **Food rail** — sirf dish jo koi dukaan **asli stock** me rakhta hai. Khali to rail
  hi nahi render (`return null`), neeche empty strip nahi.
- **Smart combos rail** — `comboRail.ts` (pure, node tests ke saath): combo tabhi
  dikhta hai jab **ek hi dukaan ke paas har dish ho**, total usi dukaan ke asli
  prices ka sum, aur ghadi ke hisaab se pehle wala meal window (subah breakfast,
  dopahar lunch, raat dinner, baaki time snacks). Unfulfillable combo home par
  bilkul nahi.

**Food screen** (`screens/customer/food/FoodScreen.tsx`, lazy route `Food`): diet
filter, combos + "Add combo", poora menu (stock nahi to **"Not available yet"** —
chhupana jhooth hoga), aur neeche **photo credits** — dish, author, licence, source
(§9 ka block). Tapping a dish wahi ProductDetail kholta hai jisme price asli hai.

**i18n:** 18 naye keys × 4 locale (en, hi, hi-Latn, mwr) + `TranslationDictionary`
interface. Tests: `food-combos.test.ts` (14 assertions — fulfilment, ghadi, tie-break)
aur `infrastructure/tests/food_catalogue.sql` (seed/R/W/M, local PGlite par green).

**Live par apply:** abhi **sirf file me** hai — 206, `food` row, ye sab aapke
explicit go-ahead par chalega (§10 wahi baat).

**207 (shipped in repo):** `ops_vertical_config` me `food` ki row — fee **0 par seed**
kyunki koi delivery price tay nahi hai; asli figure `set_vertical_config` se ops
dalega. `orders.vertical_key` default 'grocery' hi hai — food checkout aane par wo
apne orders me 'food' khud set karega.

**Home polish (founder's round):** food banner ab **asli founder file** hai
(`1797865198422.png` 4096×1024 → convert: `assets/food/food-banner.webp`,
2400×600 / 90,178 B, natural 4:1 me render — poora band ek tap, Explore
picture ke andar);
niche wali rail ab **poora master catalogue** dikhati hai — stock wali dish par
asli price + store aur seedha product page, bina stock wali par koi price nahi
(silent) aur tap par menu. ReUse ki rail 48-hour rule se 19 Dec ko gayab hui thi
(demo seed17 Dec ko hua, kisi ne re-confirm nahi kiya) — **208** demo shelf ko
rule se exempt karta hai, aur live par15 demo listings ka `confirmed_at`
21 Dec ko refresh kar diya gaya.

# Zaff Food — Delivery me ek aur option, aur uska pehla eent

**Likha: 2026-11-26.** Aapne do cheezein kahi: Delivery me **Food** ka option, aur search
results ke baad **Veg / Non-veg** filter. Doosra aaj ship ho gaya (neeche §4); pehla ye
doc hai — scope, aur wo teen cheezein jo pehle theek karni hongi.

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

## 7. Agla kadam

1. **Menu + merchant ka accept/reject** (206) — sabse chhota loop jo asli order deta hai.
2. **Prep time aur "aaj khatam"** — customer ko jhoothi ETA se bachata hai.
3. **Home ka Food entry** — pehle iske bina koi customer usko dhoondh hi nahi payega.

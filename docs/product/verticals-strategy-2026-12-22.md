# Zaff ReUse, Zaff Food, Zaff Properties — audit, design, aur paisa

**Likha: 2026-12-22.** Teen sawaal the: ReUse aur Food me kya kami hai, Properties
launch karna chahiye ya nahi, aur Blinkit/Zepto/Instamart se alag kaise dikhein.

Ye doc **naye faisle** likhta hai. Jo pehle se tay hai usse dobara nahi likhta:

| Pehle se tay                    | Kahan                                   |
| ------------------------------- | --------------------------------------- |
| Food v1 ka scope, GST/packaging | `docs/product/food-vertical.md`          |
| Properties ka scope, RERA, verification | `docs/product/properties-and-books.md` |
| ReUse hub ke rounds, jo nahi kiya | `docs/REUSE_HUB_2026.md`              |
| Seller plans, 5% track          | `docs/product/seller-subscriptions.md`   |
| ₹9 handling fee                 | `docs/product/handling-fee.md`           |

---

## 0. Aaj ka sach (file se, yaad se nahi)

| Cheez | Kya bana hua hai | Kya nahi bana |
| --- | --- | --- |
| **ReUse** | listing (178), offers + deals + rentals + PIN handshake + masked chat (179), wishlist (193), threads (194), notifications (195), offer accept (196), demo shelf (192, 208) | **koi payment nahi** — `reuse_deals.status` ka default `'held'` hai par paisa kabhi charge nahi hota; report/flag aur moderation queue nahi; deal ke baad rating nahi; seller profile page nahi |
| **Food** | master dish catalogue 14 dish + 5 combo (206), `get_food_menu`, `merchant_add_food_dish`, combos with one-store rule (`comboRail.ts`), veg/non-veg filter, home banner + rails, Food screen | restaurant/kitchen identity nahi, per-kitchen menu (`food_items`) nahi, prep time nahi, packaging charge nahi, accept/reject nahi, busy mode nahi, FSSAI field nahi |
| **Properties** | sirf design doc | ek bhi table nahi (migration 205+ plan hai) |

Yani: **ReUse paisa maangta hai par leta nahi; Food menu dikhata hai par kitchen nahi;
Properties ka paper hai, eent nahi.**

---

## 1. Zaff ReUse — kya kami hai

### 1.1 P0: "held" naam ka jhooth (code me, customer ko nahi)

**Correction, 2026-12-22 (round 2):** pehle likha tha ki app customer ko "paisa safe hai"
dikhata hai. Wo galat tha. Customer-facing copy pehle se imaandaar hai —
`reuseDealNote` kehta hai *"Pay at handover — nothing is charged in the app yet"*. Jhooth
sirf **code ke naam me** hai: `reuse_deals.status` ka default `'held'` hai, aur
`core/reuse/deal.ts` ka comment usi ko "money is still waiting on a handshake" padhta hai,
jabki ReUse me ek bhi payment path nahi hai (Razorpay functions me `reuse` ka zikr nahi).
Yani schema ek din ka naam aage chal raha hai, aur woh naam padhne wale engineer ko
galat bataata hai ki paisa kahin ruka hai.

Fix do hisson me: comment aaj theek (status ka matlab "deal agreed, no money moved"), aur
asli rename tab jab Safe Pay Hold (A rasta) bane. Do raste, dono theek — par ek chunna
padega:

| Rasta | Kya karna hoga | Kab sahi |
| --- | --- | --- |
| **A. Paisa sach me hold karo** | Razorpay order per deal, webhook par `held`, handshake PIN par `released`, dispute window 48 ghante, refund path | jab monthly deals 50+ ho aur support ek insaan ka ho |
| **B. Hold ka naam hatao** | comment + (migration ke saath) `status` ka default `'agreed'` | **abhi** |

Recommendation: **B abhi, A tab** jab ReUse me mahine ke 50 deal ho jaayein. Customer copy
pehle se sahi hai — sirf code ka naam jhooth bol raha hai, aur woh agle engineer ko
dhoka dega.

### 1.2 Trust ki teen kami (deal ke baad ka sach)

| Kami | Kyun bhaari hai | Chhota fix |
| --- | --- | --- |
| Deal ke baad **rating/review nahi** | 20 deal ke baad bhi kisi ko pata nahi kaun bharosemand hai; har naya customer andhere me | deal `released` hone par ek 1–5 star + 2 tag ("time par aaya", "jaisa dikhaya waisa") — dono taraf |
| **Report/flag nahi** | `REUSE_HUB_2026.md` ne khud likha tha "strangers milne se pehle zaroori" | ek `reuse_reports` table + admin queue; button jo kahin na jaaye, woh button nahi hota |
| **Seller profile nahi** | "is seller ke aur 3 saman" — sabse sasta cross-sell, aur trust ka sabse seedha signal | ek read-only route: seller ka naam, member-since, kitne deal, rating, active listings |

### 1.3 Condition ka sabooot (rental me sabse zyada)

179 me rental ke chaar photo (2 pickup se pehle, 2 return ke baad) ka schema hai — par
customer ko "isse pehle kisne liya tha" dikhna chahiye. Ek line ka fix: listing par
**"last rental: 12 din, deposit wapas mila"** aur condition photo strip. Ye ReUse ko
Cashify se alag karta hai: wahan machine grade karti hai, yahan **padosi ka record**.

### 1.4 ReUse ka paisa (naya, par chhota)

| Model | Rate | Kab | Guardrail |
| --- | --- | --- | --- |
| **Boost** (7 din top of rail) | ₹29 / listing / hafta | 100+ active listing ke baad | rail me max 2 boost, aur "Sponsored" label — sort kabhi chhupta nahi |
| **Verified seller badge** | ₹99 ek baar (OTP + ek photo ID) | 50 seller ke baad | badge ka matlab sirf "ID dekhi", ownership ka daawa nahi |
| **Loader add-on** | ₹149–₹299 per deal (services vertical ka rider) | jab services me loader live ho | deal ke andar hi book, alag app nahi |
| **Deposit protection** | deal amount ka 1.5% (min ₹19) | sirf tab jab A (real hold) live ho | bina hold ke ye fee lena scam hai |

Boost ko `REUSE_HUB_2026.md` ne mana kiya tha ("no paid placement"). Wo niyam **sahi**
tha jab listings 15 thi. 100+ par boost chalu karne ka matlab ye nahi ki sort bikta hai —
matlab ye ki **ek slot** bikta hai aur woh slot dikhta hai. Farq likhna padega, warna
"closer first" ka bharosa chala jaayega.

---

## 2. Zaff Food — kya kami hai

### 2.1 Asli problem: Food ke paas menu hai, kitchen nahi

Aaj Food screen `get_food_menu()` se **dish** dikhata hai, aur har dish par ek dukaan ka
naam. Customer ke paas in sawaalon ka jawab nahi:

- kaun bana raha hai (restaurant ka naam, rating, FSSAI)?
- kitni der lagegi (prep time + rider)?
- packaging ka kitna lagega?
- "aaj band hai" kya?
- is kitchen ka poora menu kya hai ("in se aur kya loon")?

Inke bina Food = grocery ka garam version. `food-vertical.md` §3 me yahi v1 likha tha;
206 ne usme se sirf catalogue banaya. Isliye agla kaam **catalogue badhana nahi, kitchen
jodna** hai.

### 2.2 V1.5 — "Kitchen first" (do hafte, ek vertical)

Screen ka naksha (Food screen, upar se neeche):

```
┌────────────────────────────────────────────┐
│  Zaff Food            [veg toggle]  [🔍]   │
│  "aaj Makrana me 3 kitchen khuli hain"     │
├────────────────────────────────────────────┤
│  Breakfast · Lunch · Dinner · Snacks       │  ← meal tabs, ghadi se default
├────────────────────────────────────────────┤
│  ╭──────────────╮ ╭──────────────╮         │
│  │ Sharma Bhoj. │ │ Marble Canteen│        │  ← kitchen cards
│  │ ★4.6 · 22 min│ │ ★4.2 · 18 min │        │
│  │ ₹120 for two │ │ ₹80 for two   │        │
│  │ [Open till 3]│ │ [Busy]        │        │
│  ╰──────────────╯ ╰──────────────╯         │
├────────────────────────────────────────────┤
│  Aaj ke combos (ek hi kitchen se)          │
│  [Chai + Nashta  ₹60   + Add]              │
├────────────────────────────────────────────┤
│  Poora menu                                │
│  ┌────┬──────────────────────┬─────┬─────┐ │
│  │ 🍛 │ Poha            ₹30 │ +1  │  +  │ │  ← inline qty, not a page
│  │    │ Sharma Bhoj. · 10m │     │     │ │
│  └────┴──────────────────────┴─────┴─────┘ │
└────────────────────────────────────────────┘
```

Naye components (sab `features/food/`, pure logic alag file me taaki `node --test` chale):

| Cheez | File | Rule |
| --- | --- | --- |
| Meal grouping + ghadi se default tab | `mealSections.ts` | ek dish ek section me; "sweet"/"drink" apna section; khali section render nahi |
| Kitchen card | `KitchenCard.tsx` | rating aur prep time **tabhi** jab data ho; "Busy" ek sach hai, "closed" se alag |
| Inline qty stepper | `DishRow.tsx` | `addToCart` wahi store ka; doosri dukaan ka dish add karne par cart ka single-store rule hi chalta hai |
| Search (dish + kitchen) | `FoodScreen` | `get_food_menu` par client filter (14 dish), server search baad me |

### 2.3 Food ka paisa (jab kitchen asli ho)

| Model | Rate | Kab | Note |
| --- | --- | --- | --- |
| Commission | 12–18% (grocery 5% se zyada, kyunki food margin zyada) | pehle din se, per kitchen deal | `seller-subscriptions.md` ka 5% track food par nahi — food me packaging aur rider cost zyada hai |
| Kitchen subscription | ₹499/mo (unlimited orders, 0% commission) | 20 kitchen ke baad | chhote kitchen ko 0% commission chahiye hota hai, warna woh app chhod deta hai |
| Sponsored dish | ₹15/din, max 2 slot per meal window | 30 kitchen ke baad | label zaroori |
| Packaging | pass-through + ₹0 platform margin | hamesha | customer ko alag line me dikhna chahiye (CCPA) |

**Ek niyam:** Food ka commission kabhi delivery fee se cross-subsidise mat karo. Grocery
ka ₹9 handling fee food order par lagana customer ko "chhupa hua charge" lagta hai.

### 2.4 Food ko promote kaise karein (Makrana ke hisaab se)

1. **Lunch bell, 12:00** — ek local notification: "aaj 3 kitchen khuli, Sharma Bhojanalaya
   me dal-bati ₹90". Roz nahi, hafte me 3 din. Permission wale users ko hi.
2. **Office/factory WhatsApp group** — marble factory aur dukaan ke staff ke liye
   "10+ order par ₹20 off per plate" — group order ek hi kitchen se jaata hai.
3. **Kirana counter QR** — jahan grocery order hota hai wahi sticker: "khana bhi yahin se".
4. **Pehla order free delivery** (₹25 tak), sirf naye customer par, kitchen ke khaate se
   nahi — platform khud bhare.
5. **Home par Food rail ka niyam wahi jo ReUse ka hai**: stock na ho to rail render hi na
   ho. Khali rail se "Food" ka bharosa pehle hafte me hi chala jaata hai.

---

## 3. Zaff Properties — haan, par sirf kiraya se

`properties-and-books.md` ka scope sahi hai aur badalne ki zaroorat nahi: **kiraya-first,
no money in v1, RERA number required, ownership verify nahi**. Us doc ke upar teen cheezein
jod raha hoon — do revenue, ek moat.

### 3.1 Idea ka imaandaar verdict

**Haan, karo — par "portal" ki tarah nahi.** Makrana me property ka dard brokerage aur
bharosa hai, "listing dhoondhna" nahi. 99acres/Magicbricks/NoBroker jaisa portal banane
ka matlab hai: SEO, hazaron listing, builder sales team — teen cheezein jo ek hyperlocal
app ke paas nahi hain aur jinke bina portal khali dikhta hai.

Jo cheez aapke paas hai aur unke paas nahi: **wahi 5,000 log jo grocery order karte hain,
wahi rider jo ghar ka darwaza jaanta hai, wahi Zaffy jo Hinglish/Marwari samajhta hai.**
Isliye Properties ka pehla product **"kiraya dhoondhna" nahi, "kiraya ho jaana"** hona
chahiye.

### 3.2 Teen cheezein jo doc me nahi thi

| Naya | Kya | Paisa |
| --- | --- | --- |
| **Rent agreement + police verification** | 11-mahine ka agreement, stamp paper, tenant ka police verification form — sab ek flow me, rider document pickup ke saath | ₹399 (agreement) + ₹149 (verification) — Makrana me lawyer ₹1,500–2,500 leta hai |
| **Tenant screening (owner ke liye)** | phone, pichhla pata, kaam, kitne log rahenge — owner ko structured card | ₹99 per application, owner bhare |
| **"Khaali hai" freshness** | 48-ghante ka confirm tap, ReUse jaisa hi — property ka sabse bada jhooth purani listing hai | free, par listing ka ranking isi par |

Pehla wala hi asli revenue hai: **₹399 ka agreement** ek baar me 20 listing se zyada kamata
hai, aur usme platform ka kaam asli hai (document, payment, delivery).

### 3.3 Kya nahi karna

- **Brokerage nahi** — 0% brokerage hi is feature ka poora point hai. Broker listing
  allowed, par uska commission hum nahi lete, aur listing par "broker" badge dikhta hai.
- **Booking amount nahi** — "₹5,000 de do, ghar pakka" wala scam is sheher me already
  chalta hai; platform usme naam nahi dega.
- **Plot/khareedna v1 me sirf listing** — registry, stamp duty, mutation me paisa lena
  legal advice ban jaata hai (doc §2.5).

### 3.4 Launch ka tarika (Makrana, 6 hafte)

1. **Hafta 1–2**: tables + listing flow + search/filters (doc §2.2 ka 1, 2, 5).
2. **Hafta 3**: owner ka lead inbox + "khaali hai" confirm + duplicate detection.
3. **Hafta 4**: 50 listing seed — 20 owner se seedha (rider jaake photo), 30 community
   groups se. **Listing se pehle koi marketing nahi** — khali feature launch karna
   bharosa khota hai.
4. **Hafta 5**: saved search + alert (cron + notification path pehle se hai).
5. **Hafta 6**: rent agreement service — pehla paying feature.

Kill criteria (imaandari se): 6 hafte me 50 listing aur 20 saved-search na ho to
Properties ko "coming soon" me daal do, aur woh engineering Food/ReUse me lagao.

---

## 4. Paisa — poora naksha ek jagah

| Vertical | Model | Rate | Aaj | Guardrail |
| --- | --- | --- | --- | --- |
| Grocery | Commission | 5% (ya ₹499/mo plan) | live | `seller-subscriptions.md` |
| Grocery | Handling fee | ₹9 | live | `handling-fee.md` |
| Food | Commission | 12–18% | kitchen ke baad | packaging pass-through |
| Food | Kitchen plan | ₹499/mo | 20 kitchen | 0% commission wale ko bhi |
| ReUse | Boost | ₹29/hafta | 100 listing | max 2 slot, label |
| ReUse | Verified badge | ₹99 | 50 seller | ID only |
| ReUse | Loader | ₹149–299 | services live | deal ke andar |
| ReUse | Deposit protection | 1.5% | real hold ke baad | warna scam |
| Properties | Agreement | ₹399 | hafta 6 | lawyer-reviewed template |
| Properties | Screening | ₹99 | hafta 6 | owner pays |
| Properties | Boost | ₹99/15 din | 100 listing | label |
| Ads | Local sponsored slot | ₹15/din | 30 kitchen / 100 store | max 2, label |

**Teen niyam jo har rate se upar hain:**

1. **Ranking kabhi nahi bikti.** Slot bikta hai, position nahi. Label ke bina sponsored
   card = poora sort bharosa khatam.
2. **Jo deliver nahi kar sakte uska paisa nahi.** Deposit protection sirf real hold ke
   saath; agreement sirf registered template ke saath.
3. **Fee hamesha checkout se pehle, alag line me.** CCPA ka drip-pricing niyam, aur
   customer ka bharosa — dono ek hi taraf hain.

---

## 5. Zaffy ka role — teen vertical me ek hi niyam

Zaffy ka pehla niyam (project context): **routine sawaal cache se, LLM se nahi.** Har
vertical me wahi niyam, teen naye deterministic intents:

| Vertical | Intent | Kaam | Model round |
| --- | --- | --- | --- |
| ReUse | `reuse_near` | "mere paas cycle hai kya" → radius + category filter, seedha rail | 0 |
| ReUse | `reuse_price` | "iska rate kya chal raha hai" → us category ke active listing ka median | 0 |
| ReUse | `reuse_post` | "mixer bechna hai" → draft sheet, price guide bhar ke | 0 (draft), 1 (photo/desc) |
| Food | `food_now` | "khaana mangwa do" → ghadi ka meal + khuli kitchen + combo | 0 |
| Food | `food_kitchen` | "Sharma ji ka kya hai" → kitchen ka menu | 0 |
| Food | `food_budget` | "₹100 me do log" → combo/plate filter | 0 |
| Properties | `prop_search` | "station ke paas 2 kamre ₹5000 tak" → saved search bana do | 0 |
| Properties | `prop_alert` | "naya aaye to batao" → saved search + notification | 0 |
| Properties | `prop_agreement` | "kirayanama banwana hai" → ₹399 flow | 0 |

**Jo Zaffy nahi karega:** price negotiate nahi, "ye ghar accha hai" jaisi raay nahi,
property ka legal opinion nahi. Teenon me woh **form bharta hai aur sach dikhata hai** —
faisla customer ka.

Moat yahi hai: Blinkit ka app aapko 10 minute me doodh dega, par aapke padosi ka mixer,
aapke mohalle ka khaali kamra, aur aapki list ka cart — teenon ek hi jagah, ek hi
Hinglish line me. **Wo AI feature nahi, wo verticals ka jod hai.**

---

## 6. Blinkit / Zepto / Instamart se alag kaise

Numbers pehle (12-2026 tak, sources neeche):

- Instamart + Blinkit ke orders: **₹30,000 cr (2024) → ₹64,000 cr (2025)** — category
  jeeti ja chuki hai, aur woh **metro** me jeeti hai.
- Zepto: 1,000+ store, revenue **₹9,366 cr (FY25)**, loss **₹3,367 cr (FY24)**,
  16,898 employee — 10-minute game **paisa jalane** ka game hai.
- India e-commerce: **$125B (2024) → $345B (2030)**; incremental buyers me **~65% tier-2+**
  se, par chhote sheher me internet users ka sirf **25–30%** hi online khareedta hai.
- Retail: **$1,094B (2025)** — 90%+ abhi bhi offline hai.

Yani: unka game **density** hai (ek sheher me 30 dark store, 8 minute). Aapka game
**rishta** hai (ek sheher, har dukaan, har padosi, har khaali kamra). Density se rishta
nahi jeeta jaata, aur rishte ko 8-minute se nahi haraya jaata.

Aath wedge, har ek aisa jise woh copy nahi kar sakte bina apna model todne ke:

| # | Wedge | Kyun woh nahi kar sakte |
| --- | --- | --- |
| 1 | **Kirana-first, dark store nahi** | Unka poora margin dark store ke control par tika hai; aap dukaan ko customer dete ho, woh dukaan ko replace karte hain |
| 2 | **List → cart** (aaj ship hua) | Unke paas "list" ek feature nahi, ek cart hai; mahine ka grocery list unke model me nahi |
| 3 | **ReUse** (padosi ka saman, kiraya) | Unka SKU model hai; doosra haath ka saman unke warehouse me fit nahi |
| 4 | **Properties** | Unke liye ye ek naya company kharidna hai |
| 5 | **Zaffy Hinglish/Marwari, cache se** | Unka search keyword hai, sawaal nahi; "2 litre doodh aur ek bread, kal subah" unke liye do queries hain |
| 6 | **Cash + UPI, chhota cart** | Unka AOV ₹500+ chahiye; ₹60 ka order unke liye loss hai, aapke liye ek rishta |
| 7 | **Local services** (laundry, medicine, rider, loader) | Unka focus grocery; services unke app me ek link out hai |
| 8 | **Ek sheher, poora sheher** | Unke liye Makrana ek "expansion decision" hai; aapke liye poora market |

**Jahan unse ladna nahi hai:** 10-minute promise, ₹1 delivery, unlimited SKU. Teenon me
woh jeetenge, aur koshish me sirf paisa jaayega.

**Jahan unse jeetna hai:** "mera sheher, meri dukaan, mera padosi, meri bhasha." Ek line
me positioning: **"Blinkit 10 minute me pahunchata hai. Zaff-It aapke sheher ko jaanta
hai."**

---

## 7. Aur kya daal sakte hai — 20 ideas, score ke saath

Score: **Impact** (1–5), **Effort** (1–5, kam = aasan), **Risk** (1–5, kam = safe).

| Idea | Impact | Effort | Risk | Note |
| --- | --- | --- | --- | --- |
| Monthly grocery subscription ("har mahine yahi list") | 5 | 2 | 1 | list + cart + cron; retention ka sabse bada lever |
| Society/apartment group order (ek address, 10 log) | 5 | 3 | 2 | Makrana me PG/mazdoor basti me asli |
| Bill/parchi scan se list (OCR already hai) | 4 | 2 | 2 | `parchi-ocr` ka natural agla use |
| ReUse rental for events (tent, chairs, cooler) | 4 | 2 | 2 | wahi tables, sirf category + dates |
| Kitchen "aaj ka special" broadcast | 4 | 2 | 1 | notification + `food_items` |
| Property saved-search alert | 4 | 2 | 1 | cron + notification already |
| Rent agreement service | 4 | 3 | 3 | legal template review chahiye |
| Medicine refill reminder (prescription se) | 4 | 3 | 3 | health data — consent saaf chahiye |
| Rider/loader booking standalone | 3 | 3 | 2 | services vertical ka hissa |
| Marble workshop supplies (B2B kirana) | 5 | 4 | 3 | Makrana ka sabse bada paisa, par naya catalogue |
| "Zaff Khata" (udhaar khata for kirana) | 5 | 4 | 5 | paisa + recovery + legal; bina NBFC partner nahi |
| Local jobs (kaarigar, driver) | 3 | 3 | 3 | `PostJobModal` already hai |
| Books (student, used + new) | 3 | 3 | 2 | doc ready, launch baad me |
| Events/tickets (local) | 3 | 4 | 3 | season-dependent |
| EV/battery swap for riders | 2 | 5 | 4 | partner chahiye |
| Insurance micro-cover (order ke saath) | 3 | 4 | 4 | IRDAI partner |
| Loyalty (ZaffCoins) | 3 | 2 | 2 | engine already hai |
| Referral with cashback cap | 4 | 2 | 3 | fraud guard chahiye |
| Seller ads self-serve | 3 | 3 | 2 | 100 store ke baad |
| "Sheher ka bhav" price index | 3 | 2 | 1 | data already; brand ke liye sona |

**Sabse pehla teen (is mahine):** monthly subscription, society group order, parchi → list.
Teenon list/cart/OCR par tike hain — jo already bana hua hai.

---

## 8. Tech — kya jodna hai, aur kya nahi (trigger ke saath)

`properties-and-books.md` §1 ka niyam yahan bhi lagta hai: **naya infra tabhi, jab uska
trigger poora ho.** Us table me teen naam the (Redis, Meilisearch, ClickHouse) — wahi
rehte hain. Neeche sirf woh cheezein hain jo **naye verticals** ke liye chahiye:

| Cheez | Kyun | Kya unlock hota hai | Kab |
| --- | --- | --- | --- |
| `pg_trgm` + `tsvector` (already installed) | "2 bhk station ke paas" | property search, dish search | abhi |
| PostGIS (already installed) | radius, "station se 1 km" | ReUse radius, property map | abhi |
| `pg_cron` + queue table (already) | saved search alert, deal expiry, "khaali hai" reminder | teen vertical ke reminders | abhi |
| Notification path (already) | deal/offer/alert | ReUse + Properties | abhi |
| **WhatsApp Business API** | Makrana me WhatsApp hi inbox hai; order confirm, deal PIN, property lead | ReUse ka handshake bina app khole, Food ka daily menu | 500 orders/mo |
| **ONDC (Beckn) seller app** | doosre sheher ka catalogue bina inventory | 10x SKU, zero dark store | 2 sheher |
| **UPI Autopay / mandate** | subscription (grocery plan, kitchen plan, deposit) | recurring revenue bina card | pehla subscription plan |
| **Razorpay Route** | ReUse real hold + loader payout split | Safe Pay (A rasta) | 50 deal/mo |
| **pgvector** | "sasta 2 bhk", "bachon ka khel" | semantic search | 10k listing |
| **On-device OCR (already)** | parchi, prescription, property document | list from bill, refill, agreement prefill | abhi |
| **Image pipeline (R2 + AVIF)** | property/ReUse photos 10 per listing | storage cost, load time | 1k listing |

**Jo nahi jodna:** alag property database, Firebase, naya vector DB (jab tak pgvector
trigger na ho), apna payment gateway, apna map tile server. Har ek ek naya failure mode
hai aur revenue ek bhi nahi.

---

## 9. 90 din — order, aur metric

| Hafta | Kaam | Done ka matlab |
| --- | --- | --- |
| 1 | ReUse ka "held" jhooth theek (B rasta), deal ke baad rating, report button + queue | deal strip par sach, ek rating likhi gayi, ek report admin tak |
| 2–3 | Food kitchen-first: meal tabs, kitchen card, inline add, prep time | ek kitchen ka poora menu, ek order usi kitchen se |
| 4 | Monthly grocery subscription (list → cron → cart) | ek customer ne doosra mahina khud order kiya |
| 5–6 | Properties tables + listing + search | 50 listing, 20 saved search |
| 7 | Rent agreement service | pehla ₹399 |
| 8 | ReUse boost + verified badge | pehla ₹29, sort label ke saath |
| 9–10 | Society group order | 10-order ek address |
| 11–12 | Zaffy ke 9 naye deterministic intents (§5) | har intent ka test, 0 model round |

**Metric jo dekhein (vanity nahi):**

- **Repeat rate (30 din)** — ek hi customer ka doosra order. Sabse pehla number.
- **List → cart conversion** — list banane wale me se kitne cart tak.
- **ReUse deal → rating %** — 50% se kam ho to trust ka kaam adhoora hai.
- **Property listing freshness** — 48 ghante me confirm hui listing ka %. 70% se kam =
  portal ban raha hai, product nahi.
- **Zaffy ka model-round share** — routine sawaal me LLM call ka %. 20% se zyada = paisa
  jal raha hai.

---

## 10. Sources

- India e-commerce $125B → $345B, tier-2+ 65% incremental, small-city penetration 25–30%:
  IBEF e-commerce page (checked 2026-12-22).
- Retail $1,094B (2025): IBEF retail page (checked 2026-12-22).
- Instamart + Blinkit ₹30,000 cr → ₹64,000 cr: Wikipedia *Q-commerce* (checked 2026-12-22).
- Zepto revenue ₹9,366 cr, loss ₹3,367 cr, 1,000+ stores, 16,898 employees:
  Wikipedia *Zepto (company)* (checked 2026-12-22).
- Cashify FY23 revenue ₹815.9 cr, 80% supply direct, 20% revenue refurb retail:
  Wikipedia *Cashify* — recommerce ka working model (checked 2026-12-22).
- NoBroker $361M raised, subscription model: Wikipedia *NoBroker* (checked 2026-12-22).

Ye numbers **direction** ke liye hain, decision ke liye nahi. Koi bhi number jo is doc me
rate ban gaya, woh `ops_*_config` table me jaayega — code me hardcode nahi.

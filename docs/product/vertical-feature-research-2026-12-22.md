# Food, ReUse, Property: bahar se kya seekha, hum kya le rahe hain

**Likha: 2026-12-22.** Founder ka sawaal: internet par research karo, dekho ki in teen
verticals me kya-kya adopt karna chahiye, sab ko aapas me deeply link karo, aur abhi ek
app rahe — future me standalone app ban sake to bane.

---

## 0. Method (aur uski kamzori, saaf-saaf)

Sandbox ki network allowlist chhoti hai. Jo chala: Wikipedia (raw wikitext), repo ke apne
pehle ke research (`properties-and-books.md`, RERA section). Jo **nahi** chala:
`swiggy.com`, `nobroker.in`, `olx.in` (0–136 bytes — JS/geo block), Tavily (plan limit 432).
Isliye neeche har claim ke saath source hai, aur jahan source product page hota to woh
"product page blocked" ke roop me likha hai — memory se feature list nahi banayi.

Sources padhe (22 Dec 2026):

- Swiggy — <https://en.wikipedia.org/wiki/Swiggy> (Genie shut May 2025; Instamart 100 cities; Scenes Dec 2024)
- Zomato — <https://en.wikipedia.org/wiki/Zomato> (Zomato Gold paid membership 2017; contactless dining 2020; Blinkit via Eternal)
- NoBroker — <https://en.wikipedia.org/wiki/NoBroker> (2024: owners se tenant-data subscription fee, Bengaluru/Chennai — The Ken)
- ONDC — <https://en.wikipedia.org/wiki/Open_Network_for_Digital_Commerce> ("application nahi, specifications"; inventory + logistics + dispute resolution; 25% target)
- Meituan — <https://en.wikipedia.org/wiki/Meituan> (on-demand retail, guaranteed delivery network)
- Grab — <https://en.wikipedia.org/wiki/Grab_Holdings> (GrabExpress 2018; super app 2019)
- Urban Company — <https://en.wikipedia.org/wiki/Urban_Company> (2022: NSDC ke saath professionals ki training)
- OLX — <https://en.wikipedia.org/wiki/OLX> (OLX Autos portfolio; Nigeria se 2018 pullout)

---

## 1. Paanch sabak jo teenon verticals par lagte hain

**1.1 Ek hi delivery network, teen verticals.** Meituan aur Grab dono ek hi baat par bade
hue: unka rider network food ke liye bana aur grocery/parcel usi par chadha. Humare paas
rider assignment already hai (`auto_assign_delivery_task`). Isliye Food ka delivery ReUse
ya Property ke liye naya network **nahi** banayega — wahi task, alag SLA.

**1.2 Super app banta hai, par har cheez super app se nahi banti.** Swiggy ne Genie
(same-day parcel) May 2025 me band kiya; OLX ne Nigeria chhoda; NoBroker "zero brokerage"
se subscription fees tak gaya. Teenon ka ek hi sabak: **ek vertical ko doosre ke network
par tabhi chadhao jab woh pehle khud khada ho.** Isliye humne ReUse/Property ko paisa
nahi diya — pehle demand, phir infrastructure.

**1.3 Free browse, paid convenience — par naam se pehle likhna.** NoBroker ka drift yeh
tha ki free browse ka bill kahin se aana tha, aur woh "owner se tenant data ka fee" ban
gaya. Humara faisla: browse hamesha free; paisa sirf us cheez par jo **kaam bacha rahi
hai** (agreement typing, stamp, visit coordination), aur woh fee pehle screen par likhi
jaayegi — chhup kar baad me nahi.

**1.4 Verified badge sirf tab, jab check hua ho.** Urban Company ne professionals ki
training NSDC ke saath ki, khud se "verified" stamp nahi lagaya. Humare paas phone OTP ke
alawa koi verification nahi — isliye `property_listings` me ownership column hi nahi hai,
aur RERA number ke saath "hum check nahi karte" line har page par hai.

**1.5 ONDC ka model humara future-proofing hai.** ONDC "application nahi, specifications"
hai: inventory, logistics, dispute resolution alag-alag bolte hain. Humara registry
(`features/verticals/registry.ts`) wahi karta hai andar-andar — har vertical ka apna
`tablePrefix`, apna route, apna naam. Aaj ek app; kal kisi vertical ko standalone
banana ho to uska catalog + orders + leads already alag hain, sirf `auth` share hai.

---

## 2. Zaff Food — kya adopt karna chahiye

| # | Feature | Kahan se | Faisla | Sabse chhota slice |
|---|---|---|---|---|
| F1 | Restaurant apna menu khud chalaye (on/off, prep time) | Swiggy partner, Zomato | **Adopt** | `food_menu_items` owner column + merchant tab; abhi menu platform ka hai |
| F2 | ETA = prep time + rider distance | Swiggy/Zomato ka core | **Adopt** | prep_time_min per kitchen + existing distance; ETA = max(prep, ride) |
| F3 | Rating sirf delivered order ke baad | dono | **Adopt, par shart ke saath** | `food_reviews` with `order_id` FK — bina order ke rating nahi |
| F4 | Scheduled order ("kal subah 8 baje") | Swiggy | **Adopt (Phase 2)** | slot table + checkout me slot picker; Aaj ka kaam nahi |
| F5 | Group order | Swiggy | **Skip (v1)** | Makrana ke 3-order/din par group cart sirf bug hai |
| F6 | Dineout / events | Zomato District, Swiggy Scenes | **Skip** | Do bade players ka mahina-bhar ka kaam; humein listings chahiye |
| F7 | Subscription (free delivery) | Swiggy One, Zomato Gold | **Adapt** | ZaffCoins already hai — subscription nahi, cashback |
| F8 | Restaurant ko supply (atta, oil, packing) | Zomato Hyperpure (B2B) | **Adopt (Phase 3)** | wahi `store_products` + merchant role; naya app nahi |

**Jo hum nahi karenge:** "FSSAI verified" badge jab tak license number check na ho;
invented ratings; prep time guess karke ETA ka wada.

---

## 3. Zaff ReUse — kya adopt karna chahiye

| # | Feature | Kahan se | Faisla | Sabse chhota slice |
|---|---|---|---|---|
| R1 | Saved search + naya item aaye to alert | OLX/99acres ka sabse kaam ka feature | **Adopt** | `reuse_saved_searches(filters jsonb)` + notify job; property me bhi wahi table shape |
| R2 | "Similar items" / seller ke doosre items | OLX, FB Marketplace | **Ship ho gaya** | `listingForStore`-jaisa rail (aaj ReuseItemSheet me) |
| R3 | Price suggestion ("aise cycle ₹2,500 me bikti hai") | OLX | **Adapt** | apne hi `reuse_listings` ka median — bahar se data nahi |
| R4 | Phone masking + in-app chat | OLX safety | **Already chat hai** | number kabhi listing par na dikhe (aaj nahi dikhta) |
| R5 | Promoted listing | OLX/Quikr | **Skip** | 40 listings par promotion = jhooth; pehle 500 listings |
| R6 | Escrow / buyer protection | OLX Pay, Quikr | **Skip (v1)** | refund + dispute ke bina escrow = naya jhagda |
| R7 | Categories ke andar condition grading | OLX Autos | **Ship ho gaya** | `condition` + deal |

**Naya, jo research se aaya:** ReUse ka sabse strong link **Property** ke saath hai, aur
woh ek line me hai — *ghar badalne wale ko saamaan bechna/khareedna hota hai.* Ise aaj
cross-link ke roop me wire kiya (neeche §5).

---

## 4. Zaff Property — kya adopt karna chahiye

| # | Feature | Kahan se | Faisla | Sabse chhota slice |
|---|---|---|---|---|
| P1 | Saved search + alert | 99acres/MagicBricks | **Adopt (next)** | `property_saved_searches` — R1 ke saath ek hi shape |
| P2 | Price trend per locality | 99acres | **Adapt** | apne listings ka p25/p50/p75, mahine ka; bahar ka data nahi |
| P3 | Rent agreement + e-stamp (paid service) | NoBroker | **Adopt, careful** | `property_leads.kind='typing'` already hai; template + fee tab, jab partner ho |
| P4 | Tenant verification | NoBroker | **Skip (v1)** | police verification = partner chahiye; jhootha badge nahi |
| P5 | Map/radius search | sab | **Adopt (Phase 2)** | PostGIS already live; radius sheet ReUse se copy |
| P6 | Virtual tour / video | 99acres | **Skip** | Makrana ke 2BHK par 360° video se pehle photo upload chahiye |
| P7 | Broker registration + badge | MagicBricks | **Adapt** | broker ka `rera agent` number optional field; badge sirf verified par |
| P8 | Report listing ("kiraye pe chala gaya") | portals | **Adopt (next)** | `property_reports` + owner prompt; portal kabadkhana isi se bachta hai |

**Sabse bada sabak:** property me **money ka raasta** hi fraud ka raasta hai. NoBroker
jaisa paid agreement **kaam** bechta hai (typing + stamp), paisa nahi rakhta. Hum bhi
wahi karenge — jab karenge.

---

## 5. Aaj kya wire hua (code, not slides)

Naya module: `apps/mobile/src/features/verticals/`

| File | Kaam |
|---|---|
| `registry.ts` | teen verticals ka ek sach: id, route, `tablePrefix`, icon, money rule |
| `registry.test.ts` | registry ka `tablePrefix` asli migration me `create table` hona chahiye; routes unique; koi vertical apne aap ko link na kare |
| `crossLinks.ts` | context se links: ghar → shift/ReUse, ReUse furniture → Property rent, Food → ReUse (function ke bartan) / Property (cloud kitchen) |
| `crossLinks.test.ts` | deterministic order, self-link nahi, sirf known routes, har label key en locale me maujood |

Wire kiya gaya:

- `PropertyScreen` — bottom me "iske saath kaam aaye" row (Move + ReUse), aur route ab
  `intent` param leta hai, taaki Food se "cloud kitchen ki dukaan" tap karne par seedha
  commercial tab khule.
- `FoodScreen` — menu ke neeche wahi row (ReUse rentals + Property commercial).
- `ReUseScreen` — grid ke neeche row (Property rent + Move).

Yeh "deeply linked" ka matlab yahan yeh hai: **ek hi registry, ek hi link function, teen
screens** — teen jagah hardcoded navigate nahi.

---

## 6. Aage ka order (har slice apne gate ke saath)

1. **Saved search + alert, teenon verticals ke liye ek table shape.** Sabse zyada kaam ka,
   sabse sasta (cron + notifications already hai).
2. **Owner flows:** property listing compose (photo + quality score), ReUse "meri listings",
   food kitchen menu toggle.
3. **Money, sirf kaam par:** agreement typing + stamp assist — fee pehle likhi hui,
   Zaff paisa nahi rakhta.
4. **Map/radius** property me (PostGIS hai), ReUse ka radius sheet reuse karke.
5. **Standalone split, jab numbers bolein:** registry se app nikalna = naya entry + apna
   auth audience; tab tak ek app.

---

## 7. Doosra slice — saved search + report (ship ho gaya)

Research ke §6 ka step 1 aur 2, ek hi din:

**`saved_searches`** (migration 242) — ek table, do verticals. `vertical` batata hai ki
`filters` me kis app ki bhasha hai; SQL matcher per-vertical hai kyunki columns alag hain,
par Promise ek hi: "jo filter tumne lagaya, wahi match hoga".

- Property matcher (`property_saved_search_matches`) aur app ka matcher ek hi niyam par
  hain, aur wahi ajeeb case dono me likhe hain: **monthly budget sale ko kabhi nahi chhupata**
  (₹10,000 cap ₹35 lakh ke ghar ko nahi hataata), aur **BHK floor plot/dukaan ko drop karta
  hai**, unhe 0 nahi maanta.
- **30-minute cooldown** (`last_notified_at`): broker ek minute me 12 flat daale to 12 alert
  nahi — ek alert. In-app count listings se banta hai, isliye cooldown se kuch "kho" nahi.
- Ek hi filter dobara save karna galti hai, do search nahi → `md5(filters::text)` par unique
  index; app 23505 ko success maanta hai.
- ReUse matcher: `deal = 'both'` listing "sell" search me bhi aati hai (seller dono offer
  sunega), aur max price sirf un listings par lagta hai jinka price hai.

**`property_reports`** — "kiraye pe chala gaya / photo galat / phone nahi lagta". Ek tap,
free-text box nahi: report ek signal hai, support ticket nahi. Ek hi aadmi ek hi reason
dobara bheje to ek hi row.

UI: Property screen par "Ye search save karo" + saved chips (tap = filter wapas), ReUse grid
par bhi wahi strip (radius **save nahi hota** — "500 m jahan tum khade the" koi jagah nahi
hai). Property sheet me report chips.

Tests: `__tests__/saved-search.test.ts` (10) — dono matchers ke kinare, count-since-mark,
chip label, aur `toPropertyFilters` ka gap-fill.

**Baaki (isi order me):** owner listing compose + photo quality score; property map/radius;
food ka prep-time ETA aur delivered-order-only rating; Zaffy ke property FAQ.

**Zaffy, teesri vertical ke liye bhi:** `property_rent`, `property_services`, `property_money`
— teen topics, 4 bhasha, 14 corpus lines. Dev **177/177**, holdout **35/35**, misroute **0**.
"Kiraynama banwana hai" aur "ghar ka deposit kitna" ab model tak nahi jaate, jaise
"delivery charge" nahi jaata.

---

## 8. Teesra slice — owner compose (ship ho gaya)

Property me ab owner apni listing daal sakta hai: intent → type → BHK → title → mohalla →
price → deposit → brokerage → photo. `propertyCompose.ts` pure hai aur 9 tests pin karte
hain ki BHK plot par `null` jaata hai, sale par deposit kabhi nahi, aur brokerage garbage
`0` ban jaata hai (NaN nahi).

Photo `r2-presign-upload` ke naye `property_photo` purpose se jaati hai — bucket me
customer ke liye write policy jaan-boojh kar nahi hai (175), isliye role check presigner me
hota hai aur object key owner ke user id ke neeche banti hai.

Compose ke bina "property_list" ka FAQ jawab jhooth hota, isliye woh topic ab bhi nahi
hai — jaise-jaise feature aata hai, waise hi uski line likhi jaayegi.

# Zaff Properties aur Zaff Books — scope, aur kaunsa database

**Likha: 2026-11-26.** Do nayi cheezein: property listings (ReUse se alag), aur students
ke liye books (used + new). Neeche teen hisse hain — pehle database ka faisla (kyunki
dono features ka poora sach usi par tika hai), phir dono features ka scope, phir woh
cheezein jo hum **nahi** karenge.

Har number aaj ke production project (`mglypwlmwzktxnvlomke`) se liya gaya hai.

---

## 1. Database: kitne chahiye?

**Ek hi.** Aaj ek Postgres hai — 171 tables, 10 views, 365 functions, 252 RLS policies,
54 MB, 207 migrations. Properties aur Books dono usi ke andar naye tables hain. Doosra
database jodna sirf tab samajh me aata hai jab koi ek cheez us ek database me **fit hi
na ho** — aur abhi aisi koi cheez nahi hai.

Kyun: paisa, order, listing — sab ek jagah hone se ek hi transaction me sach rehta hai.
Do database ka matlab hai do backup, do RLS policy set, do migration ledger, aur ek naya
sawaal har bug par: "iska sach kaunse DB me hai?" Repo ka apna rule bhi yahi kehta hai
(`PRIORITIZED_REMEDIATION_PLAN.md`): database hi paisa aur state ka authority hai.

### 1.1 Jo aaj hai, aur usme kya jodna hai

| Zaroorat                               | Aaj ka jawab                              | Aage kab badalna                                     | Kya jodenge                        |
| -------------------------------------- | ----------------------------------------- | ---------------------------------------------------- | ---------------------------------- |
| Listing, order, paisa                  | Supabase Postgres                         | —                                                    | naye tables (205+)                 |
| Property ka naksha/distance            | **PostGIS 3.3.7 already installed**       | —                                                    | `geography(Point)`, `ST_DWithin`   |
| Naam se search ("2 BHK Malviya Nagar") | `tsvector` + `pg_trgm` (donon live)       | jab listings ~1 lakh se upar, ya search p95 > 300 ms | Meilisearch / Typesense            |
| ISBN se kitaab                         | kuch nahi                                 | Books v1 ke saath                                    | `book_titles` cache + Open Library |
| Photo                                  | Supabase Storage (`sku-images`, 723 file) | R2 secrets daalte hi                                 | Cloudflare R2 (`zaff-it-media`)    |
| Rate limit                             | `rate_limit_events` table                 | ~50 req/s se upar ya multi-region                    | Upstash Redis                      |
| Analytics                              | `app_events` + 30-din prune               | ~10M events/month ya founder dashboard               | ClickHouse ya BigQuery             |
| Queue (ingest, notify)                 | Postgres queue table + pg_cron            | 1000+ ingest/day                                     | Cloudflare Queues                  |

Yani aage bhi **teen hi naye naam** aa sakte hain, aur woh bhi tab jab unka trigger poora
ho: **Redis** (traffic), **Meilisearch** (search), **ClickHouse** (analytics). Abhi teenon
ki zaroorat nahi — teenon paise aur ek extra failure mode hain.

### 1.2 Jo hum **nahi** karenge

- **Alag "properties database" nahi.** Wahi Postgres, `property_*` tables.
- **MongoDB / Firebase nahi.** Dono ek hi cheez karte hain jo Postgres kar raha hai, par
  RLS ka poora model chhodna padega — 252 policies bekaar ho jaayengi.
- **Vector database nahi.** `pgvector` bhi abhi install nahi hai aur zaroorat nahi.
  Semantic search sirf tab, jab customer "sasta 2 bhk" jaise vaakey likhne lage.
- **RERA ya Bhu-Naksha se scraping nahi.** Unka koi public API nahi hai aur unke terms
  iske against hain. Hum sirf number store karte hain aur official portal ka link dete
  hain — check customer khud kare.

---

## 2. Zaff Properties

**ReUse ke andar ya uske rail me nahi.** Property apna feature, apne tables, apna route,
apna home block hai — ReUse ke saath sirf platform ki cheezein share karta hai
(`media_assets`, `addresses`, `notifications`, `approvals`), koi card ya listing nahi.
Detail: `docs/design/size-system-review.md` §6.

ReUse se alag kaise: ReUse **saamaan** hai (ek baar ka sauda, cheez haath badalti hai).
Property **jagah** hai (mahina-bhar ka rishta, ya saal-bhar ka contract) — isliye filters,
map, aur "kab se khaali hai" yahan maayne rakhte hain, aur condition-grading nahi.

### 2.1 Makrana jaisa sheher kya maangta hai

Makrana marble ka sheher hai: kaarigar, thekedaar, dukaan, godown, aur bahar se aane wale
mazdoor. Isliye sabse zyada demand **kiraye** ki hai, plot/ghar khareedne se zyada. Pehla
release isi par, aur teen intents par:

| Intent            | Kaun                            | Misal                                   |
| ----------------- | ------------------------------- | --------------------------------------- |
| Kiraya — ghar     | parivaar, teacher, doctor       | 2 kamre, ₹4,000/mahina, station ke paas |
| Kiraya — kamra/PG | mazdoor, student                | ek kamra, shared bathroom, ₹1,500       |
| Commercial        | dukaan, godown, marble workshop | 400 sqft dukaan, main road frontage     |

Plot/ghar **khareedna** v1 me sirf listing ke roop me (contact karo), kyunki usme paisa
aur kanoon dono bhaari hain — Section 2.5 dekhein.

### 2.2 Customer ko kya dikhega

1. **Search + filters** — kiraya/khareedna/commercial; locality (Makrana ke ward/mohalle),
   budget, kamre (1/2/3), area (sqft), furnished/semi/unfurnished, floor, facing,
   kitna purana, **kab se khaali**, parking, family/bachelor, pet.
2. **Map search** — PostGIS radius (500 m / 1 km / 2 km) aur "station / hospital / school /
   marble mandi se kitna door". Makrana chhota hai, isliye yahan map hi asli filter hai.
3. **Listing page** — 3–10 photo, floor plan (agar ho), amenities checklist, price/sqft
   (khud jod ke dikhaya, owner ne nahi likha), **deposit aur brokerage alag-alag** lines
   me (0 brokerage wali listing par "brokerage: 0" tag), aur "kab se khaali".
4. **Contact** — masked call ya in-app chat; visit ka slot maangna. **Koi booking amount
   nahi, koi advance nahi** (Section 2.6).
5. **Shortlist + compare** — 2–3 listings side by side (kiraya, deposit, area, distance).
6. **Saved search + alert** — "Malviya Nagar me 2 kamre, ₹5,000 tak" — naya listing aaye
   to notification. Yahi cheez property me sabse zyada kaam karti hai.
7. **Report** — "already kiraye pe chala gaya", "photo galat hai", "phone nahi lagta".
   Ye teen sabse aam shikayatein hain portals par.

### 2.3 Owner ko kya dikhega

1. **Guided listing flow** — ek-ek step, har step par photo tips aur "ye missing hai"
   quality score (repo me ReUse ka sell sheet isi tarah ka hai).
2. **Price guide** — apne hi data se: is locality me is size ka median kiraya. Bahar se
   number nahi khareedte.
3. **Lead inbox** — kitne call, kitne chat, kitne visit; aur "listing 60 din purani, renew
   karein?" (expiry ke bina portal kabadkhane jaisa ho jaata hai).
4. **Duplicate detection** — ek hi ghar teen baar list na ho (portals ki sabse badi
   shikayat yahi hai).

### 2.4 Compliance — RERA (ye negotiable nahi hai)

Rajasthan me:

- Jahan land 500 sq m se zyada hai **ya** 8 se zyada flats/plots hain, wahan project ka
  RajRERA registration zaroori hai — advertise karne se **pehle**.
- Registration number ka format `RAJ/P/YYYY/NNNN` hai, aur Section 11(2) kehta hai
  advertisement me **number aur authority ki website dono** honi chahiye.
- RajRERA ke 2024 regulations QR code bhi maangte hain, aur site par 5×4 feet ka board.
- Bihar RERA ne 2025 me ek bade portal par **unregistered projects list karne** par
  karyavahi ki thi — yani portal ki zimmedari hai, builder ki nahi.

Isliye:

- Naya project / builder listing → `rera_number` **required field**, aur listing page par
  number + `rera.rajasthan.gov.in` ka link + QR (jahan mile).
- Broker listing → agent registration number optional field, badge ke saath.
- Har property page par ek line, plain bhasha me: _"Ye number hum check nahi karte — project
  ki asli sthiti rera.rajasthan.gov.in par khud dekh lein."_ Jhooth bolne se behtar hai
  saaf bolna.
- Admin un listings ko band kar sakta hai jinke bina registration number ke project hain.

### 2.5 Hum kya verify karte hain — aur kya nahi

| Badge                  | Kaise milta hai                                       | Kya matlab hai          |
| ---------------------- | ----------------------------------------------------- | ----------------------- |
| **Phone verified**     | OTP                                                   | number asli hai         |
| **Owner**              | usi number se listing, aur koi broker-fee nahi maangi | owner khud bol raha hai |
| **Photos verified**    | humne photo upload ke waqt date/EXIF dekha            | photo purani nahi hai   |
| **Ownership verified** | **v1 me nahi**                                        | —                       |

Ownership verification ka matlab hota hai registry/jamabandi document dekhna, aur wo hum
abhi nahi kar sakte. Isliye kabhi "verified property" nahi likhenge — sirf "phone verified".
Ek jhootha badge yahan crore ka nuksaan kar sakta hai.

### 2.6 Paisa: v1 me bilkul nahi

Property me paisa aata hai booking amount, token, deposit ke roop me — aur wahi fraud ka
sabse aam raasta hai. v1 me Zaff **ek rupya nahi** leta:

- koi booking/token nahi,
- deposit Zaff ke paas nahi (malik aur kirayedar ke beech),
- rent payment bhi nahi (baad me soch sakte hain, agreement aur dispute ke saath).

Jab bhi paisa jodenge, pehle likhenge ki paisa kis account me jaata hai, wapas kab hota
hai, aur kaun dispute sunta hai. Iske bina Razorpay jodna sirf ek naya jhagda hai.

### 2.7 Tables (migration 205+)

```
property_listings        id, owner_id, intent(rent|sale|commercial), property_type,
                         bhk, area_sqft, floor, total_floors, facing, age_years,
                         furnishing, available_from, price_paise, deposit_paise,
                         brokerage_paise, locality, point geography(Point,4326),
                         amenities text[], rera_number, rera_status, status,
                         expires_at, created_at
property_photos          listing_id, storage_key, sort, width, height, taken_at
property_shortlists      user_id, listing_id
property_saved_searches  user_id, filters jsonb, channel, last_notified_at
property_leads           listing_id, seeker_id, kind(call|chat|visit), status
property_visit_slots     listing_id, owner_id, starts_at, status
property_reports         listing_id, reporter_id, reason, note, status
property_price_stats     locality, intent, month, p25, p50, p75 (per sqft; nightly job)
```

Reuse: `addresses`, `service_zones`, `media_assets`, `notifications`, `approvals`,
`audit_logs`, `feature_flags`.

RLS ka niyam wahi jo aaj hai: `anon` ko sirf active listings ka `select`; owner apni
listing likhe; `price_paise`, `status`, `rera_status` client se kabhi na badle (RPC hi
likhe). Deny-all by design par `scripts/check-db-invariants.mjs` ki allowlist update karni
padegi.

---

### 2.8 Services: broker, vakil, typist, stamp (2026-12-22)

Property ka asli kaam listing par khatam nahi hota — registry, agreement, typing aur
stamp duty uske baad aate hain. v1 me yeh **ask** ke roop me hai, **directory** ke roop
me nahi:

- screen par chaar tile hain — broker, vakil/contract, typing/agreement, stamp/registry;
- tap karne par ek `property_leads` row banti hai (`kind = broker|legal|typing|stamp`)
  aur sheet saaf kehti hai ki hum call karenge, kyunki providers abhi onboard ho rahe
  hain;
- koi naam, rating ya fee nahi dikhaya jaata jab tak asli partner na ho — nakli vakil
  ki list is app ki sabse mehngi jhooth hoti.

`property_leads.kind = 'visit'` listing se juda hota hai (constraint), baaki kinds
listing ke bina bhi aate hain. Ek hi seeker ek listing par ek hi open visit rakh sakta
hai (partial unique index) — double tap ek visit hai, do nahi.

### 2.9 Aaj kya bana (2026-12-22)

| Hissa | Status |
|---|---|
| `property_listings` + `property_leads` + RLS | bana — `240_property_listings.sql` |
| Demo rows (guarded, `is_demo`, bina photo) | bana — `241_property_demo_listings.sql` |
| Browse: rent / sale / commercial, locality search, BHK floor | bana — `PropertyScreen` |
| Item sheet: deposit aur brokerage alag, RERA line, visit lead | bana — `PropertyItemSheet` |
| Services ask (broker/vakil/typist/stamp) | bana — `PropertyServiceSheet` |
| Owner listing flow (photos, quality score) | **nahi** — agla |
| Saved search + alert, report, price stats, visit slots | **nahi** — agle |
| Lease/agreement template, stamp-duty calculator | **nahi** — paisa aur kanoon, soch ke |

## 3. Zaff Books (students)

Yahan do cheezein alag-alag hain, aur unhe mila dena sabse aam galti hai:

- **Purani kitaab** (used) — ReUse jaisa peer-to-peer, par ISBN aur condition ke saath.
- **Nayi kitaab** (new) — ye merchant ka kaam hai. Hum stock nahi rakhenge; local
  bookseller `products`/`store_products` me list karega, jaisa aaj grocery hota hai.

### 3.1 Student ka asli sawaal

"Class 9 CBSE ka poora set chahiye" ya "2nd year engineering ki Somayaa (Thermo) chahiye"
— **kitaab** nahi, **syllabus** chahiye. Isliye listing ka pehla field title nahi,
syllabus hona chahiye:

- board/class (CBSE, RBSE, English/Hindi medium), ya
- college/branch/semester, ya
- competitive exam (NEET, JEE, RPSC, Rajasthan Police, SSC) + **edition year**.

Edition year compulsory hai, kyunki exam guides har saal badalte hain aur purani edition
ki keemat 10–20% MRP tak gir jaati hai, jabki wahi kitaab exam se ek mahina pehle
50–60% par bikti hai.

### 3.2 Features

1. **ISBN scan se auto-fill** — camera se barcode, title/author/publisher/cover khud
   bhar jaayein. Metadata Open Library (free, bina key) se, aur na mile to Google Books
   se (key chahiye).
2. **Condition grading, honest photo ke saath** — Like New / Very Good / Good / Fair.
   Har grade ka matlab screen par likha ho ("Good = kuch highlight, koi page missing
   nahi"). Photo: cover, spine, aur ek andar ka page — damage ka photo.
3. **Price guide** — MRP ka 30–50% (condition ke hisaab se), aur season ka asar dikhaya
   jaye: school sets March–July me sabse achhi keemat par bikte hain, November me 30%
   par bhi mushkil.
4. **Set / bundle** — "Class 9 NCERT set (10 books)" ek hi listing me, ek hi sauda.
5. **Buy · Rent · Donate** — semester ke liye kiraya (return date aur deposit ke saath),
   aur "Book Bank" — jo donate kare, usko ZaffCoins (jo system already hai).
6. **ISO / Wanted ads** — "Class 10 Maths chahiye" — reverse listing, kyunki demand
   supply se pehle aati hai.
7. **Handoff** — school/college gate, hostel, ya ghar se pickup; same-day local, shipping
   baad me. COD nahi — haath par paisa, ya UPI par seedha.
8. **Seasonal nudge** — March me "sets bechne ka sahi waqt", June me "college books".
   Ye marketing nahi, sach hai — aur yahi cheez ReUse me missing hai.
9. **Syllabus browse** — "Class 9 CBSE" → poori set, nayi (bookseller) aur purani (student)
   dono ek screen par.

### 3.3 Nayi kitaab kahan se

- Local bookseller merchant banta hai, `products` me ISBN (SKU), `store_products` me stock.
  Wahi inventory, wahi checkout, wahi wallet — naya kuch nahi.
- NCERT ki official PDFs free hain; jahan PDF kaafi hai wahan hum kitaab bechne ki koshish
  nahi karenge — "PDF free hai" link dena imaandari hai.

### 3.4 Metadata: kaun, kitna, aur kya shart

| Source                      | Kya                                 | Limit                                                                   | Shart                                                                                         |
| --------------------------- | ----------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **Open Library**            | ISBN lookup, works/editions, covers | 1 req/s (3 agar User-Agent me naam+email ho); covers 100 per IP / 5 min | bulk backend ke liye nahi — cache karo, dumps available hain                                  |
| **Google Books**            | volume search, descriptions, covers | key zaroori (bina key 429); quota per project, ~1000/day report         | "powered by Google" graphic + har result ka apna link; users se paisa lene ki permission alag |
| **Publisher/ISBN (ISBNdb)** | paid                                | —                                                                       | v1 me nahi                                                                                    |

Isliye `book_titles` cache hai hi: har ISBN ek baar fetch, phir hamesha apne paas. Aur
cover par credit line + Open Library ka link (`covers` par licence clear nahi hai, isliye
link back karna zaroori hai).

### 3.5 Tables (migration 231+)

```
book_titles      isbn13 pk, title, authors text[], publisher, edition_year, language,
                 subjects text[], cover_key, source, source_licence, fetched_at
book_syllabus    board, class_or_semester, subject, isbn13, year  (curated, admin)
book_copies      seller_id, isbn13, condition, price_paise, mrp_paise, photos text[],
                 notes, status, handoff_zone, created_at, expires_at
book_rentals     copy_id, borrower_id, due_at, deposit_paise, returned_at, condition_back
book_wanted      seeker_id, isbn13 nullable, syllabus_text, budget_paise, active
book_donations   user_id, isbn13, coins_awarded, book_bank_id
```

Reuse: `products`/`store_products` (nayi kitaab), `media_assets` (photo), `notifications`,
`coin_*` (Book Bank ke ZaffCoins), `orders`/`payments` (nayi kitaab).

### 3.6 Jo allowed nahi

- Pirated copy, photocopy-bound book.
- Notebook, brochure, guide ka xerox — community platforms isi wajah se reject karte hain.
- "Unreadable" condition.
- Koi kitaab jo syllabus se match nahi karti aur edition year nahi batati.

---

## 4. Dono ke liye ek hi niyam

1. **UI me technical shabd nahi**, chaar bhashaon me (`plain-language.test.ts`).
2. **Paisa ho to saaf bolo** — kitna, kab, kisko, wapas kab. Paisa na ho to bhi bolo:
   "Zaff ne aapse kuch nahi liya."
3. **Jo verify nahi kiya, uska badge nahi.** Property me "ownership verified" tab tak
   nahi, jab tak asli document check na ho.
4. **Kanoon ka field required hai** — RERA number, ISBN, edition year.
5. **Naya vertical = naya `ops_vertical_config` row**, taaki ek flag se band ho sake.

---

## 5. Agla kadam (suggested order)

1. **Books v1** — chhota, sasta, crowd already hai (school/college), aur ek hi naya
   integration (ISBN metadata). Property se pehle isliye ki yahan paisa, kanoon aur
   disputes sab halke hain.
2. **Properties v1 kiraya-only** — Makrana me kiraya hi asli demand hai; sale/plot baad me.
3. **R2 secrets + media flow** dono se pehle — dono features photo par khade hain, aur
   aaj saari photo Supabase Storage me hai, R2 khaali hai.
4. Phir `price_history` jaisa data banao: property ka price-per-sqft aur book ka
   condition-price — dono apne hi saudaat se, bahar se nahi.

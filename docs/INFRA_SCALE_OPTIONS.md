# Infra jo scale par na toote — research aur options

Sawaal: **"Shuru se aisa infra banana hai jo baad me scale karne pe dikkat na de.
Internet research karke options do — kitne app?"**

Do jawab hain, aur pehla doosre se zyada important hai:

1. **Kitne app** — _packaging_ ka sawaal hai. Industry me scale par 3 apps hi hote hain
   (customer / merchant / rider), par ek hi codebase se. Aaj 2 nikaalo, kal 3 — aur
   **infra ko farq nahi padna chahiye**.
2. **Infra kaise banayein ki app count badalne se kuch na toote** — yahi asli kaam hai.
   Aage §3.

Neeche har baat ke saath source hai (Nov–Dec 2026 ke docs/policies padhe).

---

## 1. Research: duniya kya karti hai

| Cheez                                                           | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Hamare liye matlab                                                                                                                               |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **3 apps, ek codebase**                                         | Swiggy ke paas teen alag apps hain: Swiggy (customer), Swiggy Partner App / "Swiggy Owner" (restaurant), Swiggy Delivery Partner (rider). Rider app **sirf Android** par hai — iPhone par nahi ([partner apps](https://dineomai.com/blog/zomato-swiggy-partner-login), [rider app](https://alphareach.tech/blog/swiggy-delivery-partner-app/))                                                                                                                                                                                                                                      | 3 apps scale par normal hai — par wo _packaging_ hai, alag products nahi                                                                         |
| **Background location Play par restricted**                     | Manifest me `ACCESS_BACKGROUND_LOCATION` ho to Play Console me declaration + **video demo** + in-app disclosure + privacy policy chahiye; "core functionality" ke bina reject ([Play policy](https://support.google.com/googleplay/android-developer/answer/9799150)). **Jan 27, 2027** se `ACCESS_FINE_LOCATION` ke liye bhi declaration, aur Android 17+ par one-time location ke liye location button ([2027 update](https://support.google.com/googleplay/games-on-pc-developer/thread/479832550/mandatory-steps-for-location-permission-policy-compliance-by-january-27-2027)) | Background location **sirf rider app** me. Customer/seller app me daalna = poore app ka review risk                                              |
| **Push project ke hisaab se hota hai**                          | Expo: **600 notifications/second per project**; ek request me **do project ke token mix nahi** kar sakte (`PUSH_TOO_MANY_EXPERIENCE_IDS`); 100 message/request, receipts 24h ([Expo docs](https://docs.expo.dev/push-notifications/sending-notifications/))                                                                                                                                                                                                                                                                                                                         | App count = Expo project count = push routing. Ye hi cheez hamare repo me tooti hui hai (`device_tokens.expo_project_id` kabhi likha nahi jaata) |
| **Edge Functions chhoti hain**                                  | 2s CPU, 256MB, wall clock 150s (free) / 400s (paid), 20MB bundle ([Supabase limits](https://supabase.com/docs/guides/functions/limits))                                                                                                                                                                                                                                                                                                                                                                                                                                             | Image resize, report, bulk import — Edge Function me **nahi**. Queue + worker chahiye                                                            |
| **OSM tile server aapka nahi hai**                              | Volunteer servers; heavy use par **block** ho jaate hain; policy kehti hai apna tile server lagao ([Blocked tiles](https://wiki.openstreetmap.org/wiki/Blocked_tiles))                                                                                                                                                                                                                                                                                                                                                                                                              | ZAFFMAP ke apne tiles sirf "achha" nahi, **zaroori** hain jab volume badhe                                                                       |
| **Self-host tiles sasta hai**                                   | Protomaps planet 139 GB; `pmtiles extract --bbox` se sirf apna region; R2 **$0.015/GB-month, egress free**; 3GB region ≈ **$0.05/mo**, ~$0.36 per million range reads ([Protomaps/R2 guide](https://www.hititmedya.com/blog/self-host-openstreetmap-tiles-pmtiles))                                                                                                                                                                                                                                                                                                                 | Makrana–Borawar ka poora map **mahine ke ₹10 se kam** me apna                                                                                    |
| **RLS scale par tab tak theek hai jab tak index + initplan ho** | Supabase ke test: `auth.uid() = user_id` **171ms → <0.1ms** sirf index se; `is_admin() OR auth.uid()=…` **11,000ms → 10ms** `(select …)` wrap se; policy par `TO authenticated` ([Supabase RLS perf](https://supabase.com/docs/guides/troubleshooting/rls-performance-and-best-practices-Z5Jjwv), [measured](https://now-next.nl/en/insights/supabase-rls-select-auth-uid-performance/))                                                                                                                                                                                            | Humara RLS model sahi hai — par **policy style** aaj se hi theek likhna padega, warna 10 lakh orders par collapse                                |

**Nateeja:** app count ek packaging decision hai (3 apps industry-standard hai), par
teen cheezein app count se _seedha_ bandhi hain — **background location permission**,
**push project**, aur **Play listing/review**. Isliye app count ko architecture se alag
rakhna hi asli infra design hai.

---

## 2. "Kitne app" — options

|                                        | A: 3 apps (aaj)                          | **B: 2 apps aaj, 3 kal**                             | C: 2 apps (seller+rider ek) | D: 1 app            |
| -------------------------------------- | ---------------------------------------- | ---------------------------------------------------- | --------------------------- | ------------------- |
| Aaj ka kaam                            | seller app me shopping + seller features | **seller = customer app + Business tab; rider alag** | do apps ek me               | ek app              |
| Play listings / review                 | 3                                        | **2 → 3**                                            | 2                           | 1                   |
| Background location risk               | sirf rider                               | **sirf rider**                                       | seller+rider app par        | poore app par       |
| Push (Expo projects)                   | 3, teenon group karke bhejna             | **2 → 3**                                            | 2                           | 1                   |
| Seller-only cheezein (payout, invoice) | yahin jagah banti hai                    | **baad me, bina rewrite**                            | possible                    | possible            |
| Scale par dard                         | listing/release ×3                       | **kam**                                              | review + permissions        | permissions + bloat |

**Recommendation (B):**

- **Aaj:** Customer app (customer + seller ka Business tab) + Rider app. Do listing,
  do Expo project, do OTA channel.
- **Kal:** jab seller-only surfaces (payouts, GST invoice, returns, printer, staff)
  ban jaayein — `APP_VARIANT=seller` build ko Play par daal do. Code wahi rahega;
  variant already buildable hai (`seller-production` profile maujood hai).
- **Kabhi na karo:** seller aur rider ko ek app me daalna (C). Rider ka background
  location shopkeeper ke phone par = restricted-permission review poore app par.

Row "kal 3 apps" ka matlab: **infra ko aaj se aisa banao ki 3rd app ek packaging
decision ho, migration nahi.** Neeche wahi list hai.

---

## 3. Infra jo scale par na toote — 10 layers

Har layer ke saath "aaj kya hai" aur "kya karna hai". (Repo ki asli haalat ke hisaab se.)

### 3.1 Client packaging — _ek codebase, N apps_

Aaj: 3 variants, `metro` se resolve, isolation gate, per-variant package id + EAS profile. ✅
Karna: **gate me "must contain" rule** (abhi wo sirf "kya nahi hona chahiye" check karta
hai — isi wajah se seller app "ok" nikli aur shopping ke bina ship hui).

### 3.2 Identity aur roles — _server hi sach bole_

Aaj: Supabase phone OTP, `user_roles`, `my_roles()`, RLS. ✅ (JWT `role` par bharosa
karna bug tha — ab `roles` se padhte hain.)
Karna: har naye screen par role **`my_roles()`** se, kabhi token se nahi. Ek naya role
(`support`, `warehouse`) DB me add karke chalta hai — app release nahi chahiye.

### 3.3 RLS — _aaj likho, warna 10 lakh row par na likho_

Numbers (§1) saaf hain: index + `(select auth.uid())` + `TO authenticated`.
Kya hua:

- ~~policy me use hone wale har column par index~~ → **158 laga diya** (prod par 21 index,
  local schema par 25; `scripts/check-rls-indexes.mjs` `quality:check` ka hissa hai);
- ~~har policy me `auth.uid()` ko `(select auth.uid())` me wrap~~ → **159 laga diya**
  (neeche numbers; `scripts/check-rls-initplan.mjs` = `npm run rls:initplan`,
  `quality:check` ka hissa);
- ~~policy par `TO authenticated`~~ → prod par **0 policy `{public}` role par nahi** hai:
  173 sirf `authenticated`, 24 `anon`+`authenticated` (storefront browse), 0 `public`;
- **Supabase Performance Advisor** ko release gate me daalo (lint 0003/0006) — **baaki**.

Index audit ka evidence: prod par 229 policies, har identity column ka leading index maujood
(`still_missing = 0`), 21 naye index `idx_<table>_<column>` naam se. `is_active`/`status` par
jaan-boojh kar index **nahi** banaya — planner unhe ignore karta hai aur har write me cost aati hai.

InitPlan (159) ka evidence, prod `pg_policies` par:

| Cheez                                                              | Pehle  | Ab                                    |
| ------------------------------------------------------------------ | ------ | ------------------------------------- |
| policies (`public`)                                                | 197    | **197** (ek bhi nahi gira)            |
| `auth.uid()` bare                                                  | 108    | **0** (`( SELECT auth.uid() AS uid)`) |
| `is_admin()` bare                                                  | 106    | **0**                                 |
| `has_role('…')` bare                                               | 13     | **0**                                 |
| `{public}` role wali policy                                        | 0      | 0                                     |
| column-helper (`is_merchant_owner_of_store`, `is_rider_for_order`) | 20 + 3 | **20 + 3 — jaan-boojh kar bare**      |

Column-helpers ko wrap **nahi** kiya: wo row ki column lete hain, unhe `(select …)` me daalne se
per-row call per-row _correlated subquery_ ban jaata — mehnga, sasta nahi. Unka ilaaj index hai (158).

Local par transform ka proof: 229 policy → 229 policy, naam/`TO` role/`cmd`/permissive sab same,
199 ka text badla, 0 drift (script: pre-159 aur post-159 deparse ko `wrap()` se compare karta hai).
**Ye latency claim nahi hai** — prod par load test nahi kiya; 171 ms → <0.1 ms wala number
Supabase ka published test hai (§1), hamara nahi. Jo proven hai: koi policy nahi badli, koi call
per-row nahi bachi, aur SQL suite (17 script, 0 fail) same rows deta hai.

### 3.4 Multi-city — _Makrana se pehle hi_

Aaj: `zones`, per-zone fees/thresholds. ✅ Writer bhi ab hai: **`admin_upsert_zone()`**
(161 + case-fix 162) — admin-only, validated, `code` par idempotent, aur naye zone
par fee/threshold **majboori** maangta hai (chup-chaap default nahi). 27 checks
`scripts/test-sql-zones.mjs` me. Iska matlab: naya shehar = ek RPC call, migration nahi
(`docs/ZONE_CREATION.md`).
Karna: har naye table me **`zone_id`**; pricing/delivery/hour windows zone se; admin
console me zone switcher + zone form. Prod par aaj do zone hain (`MKN-CENTRAL`,
`MKN-BORAWAR-IND` — dono city Makrana); Borawar **town** ka apna zone abhi nahi hai,
aur uske fees/radius **founder ke numbers** hain — code unhe guess nahi karega.

### 3.5 API surface — _CRUD RPC me, orchestration Edge me_

Aaj: PostgREST + RPC, Edge Functions webhooks/payments ke liye. ✅
Karna: **2s CPU** ki limit ko rule banao —

| Kaam                                         | Kahan                                              |
| -------------------------------------------- | -------------------------------------------------- |
| CRUD, order transitions, pricing             | Postgres RPC (definer, allow-list)                 |
| Webhook (Razorpay), presign, OTP hook        | Edge Function (thin)                               |
| Image variants, monthly reports, bulk import | **Queue + worker** (pgmq/pg_cron ya ek chhota VPS) |

### 3.6 Tracking — _firehose mat banao_

Aaj: **157 prod par laga hai** (`rider_live_position` ek row per rider, `rider_report_location`
15s/25m server-side throttle, `get_order_rider_track` ek call = poora map payload).
Customer poll karta hai (15s, sirf card khula ho tab), realtime socket nahi — cost ka pura
hisaab `docs/RIDER_TRACKING_COST.md` me. Baaki: history 30 din baad archive.

### 3.7 Maps — _apna tile server, mahine ke ₹10 me_

Aaj: OSM public tiles + ZAFFMAP branding + ek env var se switch. ✅ Pipeline ka **code**
bhi ab hai: `scripts/zaffmap-extract.mjs` (bbox → tile tree from MBTiles, TMS→XYZ flip,
`--plan` numbers, `--upload` keys ke bina mana kar deta hai) aur 10 pinned checks.
Karna: asli R2 bucket + keys (dashboard), tilemaker config, monthly refresh = ek
command + ek upload. Tab OSM block ka risk khatam.

### 3.8 Push — _app count = project count_

Aaj: **160 laga diya** — token apna project yaad rakhta hai aur sweep project ke hisaab se
batch banata hai. `register_device_token` ab `p_expo_project_id` leta hai (purana 3-arg
overload `drop` — warna do darwaze khule rehte), `select_sweep_candidates` har token ke
saath `project_id` deta hai, `notify-sweep` `batchesByProject()` se group karta hai (ek
batch me do project = Expo poora reject), aur client `Constants.expoConfig.extra.eas.projectId`
bhejta hai. Purane rows (`null`) `EXPO_PROJECT_ID` par fall back karte hain — yaani aaj ka
behaviour wahi hai jab tak dono apps naya build na bhejein.

Baaki (founder ke bina nahi ho sakta): do asli EAS project ids, dono apps ka build jo apna
id bheje, aur 600/s per project ki limit — usse zyada ho to queue.

### 3.9 Data growth — _orders partition, baaki archive_

Karna (jab orders ~5–10 lakh ho):

- `orders`/`order_items` monthly partition (aur read path pe change nahi);
- `rider_locations`, `notification_dispatches`, `audit_logs` retention job;
- heavy dashboards materialized view (nightly refresh) — live table par nahi.

### 3.10 Observability aur release

Aaj: Sentry seam, kill switches, parity tests, migration probes. ✅
Karna: har event me `app_variant` + `zone_id`; order id = trace id; "p95 order→assign"
aur "p95 assign→pickup" dashboards; fail hone par bhi order na atke (idempotent RPCs jaise
`rider_accept_task`).

---

## 4. Cost picture (ballpark, Nov 2026 rates)

| Stage    | Orders/day | Kya chahiye                                                         | ~Monthly           |
| -------- | ---------- | ------------------------------------------------------------------- | ------------------ |
| Pilot    | ≤ 500      | Supabase Pro ($25), R2 (<$1), Expo free, Cloudflare free, SMS OTP   | **$25–40 + SMS**   |
| Ek city  | ~5 000     | + compute upgrade, read replica, queue, 2 rider-zone workers, tiles | **$150–400 + SMS** |
| 3–5 city | ~50 000    | + replicas, partitioning, dedicated worker box, CDN                 | **$800–2 000**     |

**Sabse bada variable cost SMS OTP hai**, database nahi: 1 000 orders/day × ~2 OTP
≈ 60 000 SMS/month. ₹0.15–0.25/SMS par ₹9k–15k/month. Isliye: session lamba rakho,
OTP sirf naye device par, aur (baad me) WhatsApp OTP.

---

## 5. Aaj kya karein (order of work)

1. **2 apps final karo** (B): `variants/seller` → `CustomerApp`, gate me "must contain" rule.
2. ~~**RLS policy style fix**~~ ✅ — indexes **158**, InitPlan wrap **159** (`npm run
rls:initplan` gate), `{public}` role 0. Baaki sirf Performance Advisor lint gate.
3. ~~**Do Expo project**: `device_tokens.expo_project_id` likhna + sweeper group by project~~
   ✅ **160** — code taiyaar; do asli project ids dashboard se chahiye.
4. ~~**`rider_locations` writer** (RPC + 30s throttle)~~ ✅ **157 laga diya** — tracking chalti hai
   (poll 15s, ETA free; `docs/RIDER_TRACKING_COST.md`).
5. **ZAFFMAP tiles** R2 par (region extract) + env var.
6. **Zone id** har jagah + Borawar ko zone banana — writer ✅ (`admin_upsert_zone`,
   161/162), baaki: founder ke fees/radius + console form.

Baaki (partitioning, queue, replicas) **tab** karna jab numbers aayein — inko aaj karne se
sirf complexity milegi, aur inka design aaj ke faislon se badal nahi jaata.

---

## 6. Jo hamare paas already sahi hai (isko mat todo)

- Server-authoritative pricing (client total nahi bhejta) ✅
- RPC allow-lists + SECURITY DEFINER (`rider_accept_task` jaise) ✅
- Kill switches, feature flags, parity/prod-drift tests ✅
- Variant isolation gate + per-variant package id/versionCode ✅
- Order state machine DB me, app me nahi ✅
- Admin web par (Play listing ke bahar) ✅

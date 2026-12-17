# Apna infra — kya banana chahiye, kya kabhi nahi

**Likha 2026-11-26.** Founder ka sawaal: "hame apna kya kya infra banana chahiye?" Ye doc us
sawaal ka jawab hai — par pehle us asool ke saath jo `ORIGINALITY_POLICY.md` me hai: apna
banana tabhi worth hai jab woh **control, sach ya paisa** deta hai. "Sab kuch khud" koi
strategy nahi, woh ek bill hai.

Aaj jo chal raha hai: **Supabase** (Postgres + auth + storage + 26 edge functions),
**Cloudflare** (web deploy), **GitHub Actions** (13 workflows), **Razorpay** (payments),
**Open Food Facts** (scan-time lookup). Ye sab free tier pe hain aur **sahi choice** hain —
inhe replace karne ki zaroorat aaj nahi hai.

---

## Tier 1 — abhi banao (free/cheap, aur har hafte dard khatam karega)

### 1. Apna image CDN — Cloudflare R2 + ek resize worker
**Aaj:** product images ya bundled art (app me) ya seller ka URL (jo kabhi kabhi slow/dead
hota hai). ReUse photos aayengi, merchant catalogue photos aayengi — 500 SKUs pe ye phatta hai.
**Banana:** `zaf-img` bucket (R2), upload edge function jo 3 size likhe (160 / 400 / 800 px,
WebP), aur ek public read path `img.zaffit.in/<key>-<size>.webp`.
**Kyun:** R2 ka egress ₹0 hai (S3 ka sabse bada bill yahi hota hai), image ek jagah se serve
hoti hai, app me `resize` ki zaroorat nahi, aur seller URL dead ho gaya to **hamaari copy**
bachi rehti hai.

### 2. Apna "verification" workflow (catalogue ka sach)
**Aaj:** 462 products, 167 `unverified`, koi merchant-confirm queue nahi.
**Banana:** `catalog-enrich` / `catalog-ingest` functions me hi: har unverified SKU ke liye
ek row + admin screen "photo dekho → confirm karo". Confirm hone pe `verification_status`
badle, image hamare R2 pe copy ho, aur `facts_read_on` set ho.
**Kyun:** sach ko ek process chahiye, goodwill nahi. Aur ye wahi cheez hai jo `image_url =
NULL` policy ko *kaam karne wala* banati hai.

### 3. Apna error + event log (Supabase me, third-party nahi)
**Aaj:** logger console seam pe, `verify-live` cron health check karta hai.
**Banana:** `app_events` table (level, screen, code, device, ts) + edge function `log-relay`
(publishable key se, rate-limited) + admin screen "aaj kya toota".
**Kyun:** Sentry/PostHog free tier me data unke paas jaata hai; ek table 0 ₹ me wahi kaam
karta hai aur RLS se hi apna rehta hai.

### 4. Backups that are actually restorable
**Aaj:** `db-backup.yml` cron chal raha hai.
**Banana:** restore **drill** — mahine me ek baar backup ko ek scratch project me uthao aur
`select count(*)` verify karo. Restore kabhi na test kiya hua backup = backup nahi.

---

## Tier 2 — tab banao jab pehle asli order aa jaayen

| Infra | Kya replace karta hai | Kab |
| --- | --- | --- |
| **Dispatch engine** (rider assignment, batching, reassign) | abhi `delivery_tasks` + manual/admin | jab ek din me 50+ orders hon; psql functions me hi rahe, alag service nahi |
| **Notification relay** (push + WhatsApp + SMS fallback) | kuch nahi, aaj manual | pehle 100 orders se pehle — order status customer ko khud jaana chahiye |
| **Search** (Postgres FTS → trigram + synonyms) | abhi FTS | jab catalogue 2,000+ ho; tab tak `search_products` RPC kaafi hai |
| **Payments ka apna ledger** (double-entry, `payments` ke upar) | Razorpay dashboard = truth | jab refunds/disputes regular hon |
| **Analytics pipeline** (events → daily rollup table → Metabase/Pages) | koi third-party | jab tak business sawaal "kitne orders" se aage na jaaye, zaroorat nahi |

---

## Tier 3 — **kabhi khud na banao** (ye rent hi sahi hai)

- **Payments rail / UPI** — RBI licence ka maamla, aur Razorpay 2% leta hai jo apne rail ke
  ₹lakhs+ compliance se sasta hai.
- **SMS/OTP delivery** — DLT registration + operator pe chhod do; hum sirf provider badalte rahein.
- **Maps / geocoding** — OSM self-host tempting lagta hai, par tiles + routing ka maintenance
  ek poora kaam hai; free tier se shuru.
- **Push transport (APNs/FCM)** — Expo unhe handle karta hai; hum sirf tokens rakhein.
- **Video/CDN edge** — Cloudflare already hai.

---

## Ek line ka faisla

**Jo cheez app ka *sach* hai — catalogue, images, orders, dispatch, logs, backups — woh apni
honi chahiye. Jo cheez duniya ki *rail* hai — paisa, SMS, maps, push — woh rent pe.**

Sabse pehla kaam Tier 1 #1 hai (R2 image CDN): woh ek hi baar me app ki image problem, ReUse
ki supply ki photos, aur merchant catalogue ki photos — teeno ka rasta bana deta hai.

---

## Status — image CDN (2026-11-26)

**Pehle se maujood:** `_shared/storageAdapter.ts` (R2 + Supabase Storage, ek interface), `r2-presign-upload` (signed PUT), `catalog-ingest` (R2 me likhta hai), `zise-media-gateway`.

**Naya (aaj):** `supabase/functions/_shared/imageVariants.ts` — size contract. Ek photo = **teen WebP**:
`thumb 160` · `card 400` · `hero 800`, key `p/<scope>/<id>/<variant>.webp`.

Kyun client par resize: Expo me `expo-image-manipulator` hai — matlab **worker nahi, paid image service nahi, server CPU nahi**. 800 px product page ki asli zaroorat hai (`pageWidth` ×2), usse bada kuch bytes ka waste hai.

**Blocked:** R2 ke 5 credentials (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL`) — code taiyar hai, dashboard se values daalte hi live.

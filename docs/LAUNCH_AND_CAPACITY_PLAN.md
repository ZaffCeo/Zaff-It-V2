# Launch plan, backend needs, and the free-tier ceiling

**Written 2026-11-26.** All free-tier numbers re-verified this date; sources at the bottom.
Companion to `docs/LAUNCH_READINESS.md` (live-verified blockers) and
`docs/MAP_AND_LOCATION_DESIGN.md` (the location stack).

---

## 1. Where the app actually stands

**It runs.** The web build is live on Cloudflare, 262 tests + 7 gates are green,
89 migrations and 16 edge functions are deployed, and 29/29 email accounts are
verified. This is not a prototype stage — it is an **ops stage**: the code is
ready, the accounts are not.

`LAUNCH_READINESS.md` lists 5 blockers. Ranked by launch-day risk, not by effort:

| # | Blocker | What breaks on day 1 | Time |
|---|---|---|---|
| 1 | **Email: 2/hour Supabase rate limit** | 50 people open the app → ~48 get no OTP. **This is the launch killer.** | 10 min (Brevo SMTP) |
| 2 | **Razorpay live vs test** | Orders "succeed" and **no money arrives** | 2 min (check key prefix) |
| 3 | **R2 keys missing** | Prescription upload, product images, chat media → 500 | 20 min |
| 4 | **No SMS** | Phone OTP dead (email OTP works) | 10 min (Fast2SMS, no DLT needed) |
| 5 | **GitHub deploy secrets** | Site is live via Cloudflare Workers; the *gate* that verifies bytes is off | 2 min |

**All five together are ~45 minutes of dashboard work.** Nothing here is code.

### What I still need from you (the backend list you asked for)

| # | I need | Where | Why it cannot be faked |
|---|---|---|---|
| 1 | **Brevo SMTP** host/port/user/**password** (or Resend + a verified domain) | Supabase → Auth → SMTP | 300/day free, 2 000/mo — the only thing standing between the app and its first 50 users |
| 2 | **Razorpay `key_id` + `key_secret` + webhook secret**, and **which mode they are in** | Razorpay dashboard + Supabase secrets | Test keys accept test cards; live keys need KYC + a current account. I cannot tell from the repo. |
| 3 | **Cloudflare R2**: account id, access key, secret, bucket name | Cloudflare dashboard | Product images and prescriptions have nowhere to live |
| 4 | **Fast2SMS API key** (optional at launch) | fast2sms.com | Email OTP is enough for launch; SMS is for people without email |
| 5 | **A decision on OSRM hosting** | — | Either Oracle Always Free (2 OCPU/12 GB, but capacity lottery) or **Hetzner CX22 ≈ €4/mo**. This is the only line where "free" has a real asterisk. |
| 6 | **Domain for email** | — | Brevo's free plan sends from `@brevo.com` with a "Sent with Brevo" tag. A real `@zaffit.com` sender needs domain verification (free, 10 min DNS). |
| 7 | **Play Console account (₹1 700 one-time)** | play.google.com/console | Required to put it on Play; not required for the web build |

**What I do NOT need:** an SMS DLT registration (Fast2SMS `route=q` skips it),
a paid email plan, a paid map provider, a paid push provider, or a paid
database. That is the whole point of §3 below.

---

## 2. Launch date

Two launch definitions, and they are very different:

### A. Soft launch — **1–3 days from today**

Closed beta, 50–200 people in Makrana, **web build first** (already deployed).

| Day | Work |
|---|---|
| **Today** | Brevo SMTP, Razorpay live check, R2 keys (45 min total) |
| **Day 1** | 10 real orders placed by 5 people; verify merchant accept → rider assign → OTP handover → settlement |
| **Day 2** | 50 users, watch egress/OTP/error rates for 24 h |
| **Day 3** | Fix what the 50 found. This is always the real work. |

I can do every code-side thing in this window. **The gate is the four keys.**

### B. Public launch (Play Store) — **3–4 weeks**

| Week | Work |
|---|---|
| **W1** | Soft launch + fix list; Play Console account + first internal build (EAS `production` profile exists) |
| **W2** | Closed testing track (Google requires 12 testers × 14 days for a new personal account) |
| **W3** | Location stack passes 34–37 (PostGIS, serviceability, address map) |
| **W4** | Rider GPS + tracking (38–39), OSRM ETA (40), then submit |

The 12-tester/14-day Play requirement is **calendar time, not work time** — it
is why public launch cannot be sooner than ~3 weeks even if everything is green.

**My honest answer: soft launch in 1–3 days once the keys land, Play Store in
3–4 weeks.** If the keys do not land, nothing moves — the code is not the
bottleneck.

---

## 3. How far can it go before ₹1 is paid

The question is "how many users before we must switch to paid". Wrong unit —
each service has its own ceiling, and **one of them breaks ~1 000× sooner than
the rest**. So: all five ceilings, then the binding one.

### 3.1 The ceilings (free tier, verified 2026-11-26)

| Service | Free ceiling | What it counts |
|---|---|---|
| **Supabase Auth** | **50 000 monthly active users** | distinct sign-ins/month |
| Supabase Edge Functions | 500 000 invocations/month | every function call |
| Supabase DB | 500 MB (fixed 2 GB disk) | rows + indexes + WAL |
| Supabase egress | **5 GB + 5 GB cached/month** | every byte out |
| Supabase Realtime | **200 concurrent connections**, 2M msgs | live trackers |
| Supabase Storage | 1 GB, 50 MB/file | images |
| **Brevo email** | **300/day, 2 000/month** | every transactional email |
| **Expo Push / FCM** | **unlimited** | — |
| **OpenFreeMap tiles** | **unlimited**, commercial OK | map views |
| PostGIS | free with Supabase | — |

### 3.2 Convert the ceilings into users

Makrana-scale assumptions, stated so they can be argued with:
a household orders **4×/month**; ~**1.5 orders per active household per week**;
images are **served from R2, not Supabase Storage** (that is why R2 is
blocker #3 — it moves the tightest ceiling out of Supabase).

| Constraint | Math | Users it supports |
|---|---|---|
| **Egress 5 GB** | ~40 KB per API response × ~120 responses/day/user ≈ 4.8 MB/user/day → 150 MB/month/user | **~33 000 MAU** |
| **Edge invocations 500 k** | ~2 per order + ~1 per app open ≈ 30/user/day | **~550 000 calls/month ≈ 18 000 MAU** |
| **DB 500 MB** | ~45 MB for 5 000 orders+addresses+products; grows ~9 KB/order | **~50 000 orders ≈ 6 000 households** |
| **Auth 50 000 MAU** | direct | **50 000** |
| **Realtime 200 conns** | peak 10 % of DAU tracking at once | **~2 000 DAU ≈ 6 000 MAU** (or switch to 10 s polling → free forever) |
| **Email 300/day** | 1 OTP per sign-in; existing sessions do not re-OTP | **~300 new/churned sign-ins per day** → fine past 10 000 MAU |

### 3.3 The answer

> **≈ 6 000–18 000 monthly active users — i.e. roughly 2 500–7 000 Makrana
> households placing ~8 000 orders a month — before anything must be paid.**

The binding constraints are **database size** and **realtime connections**, and
both have free escapes:

- realtime → 10 s polling (already designed as the fallback) removes that ceiling entirely;
- DB → images already on R2; orders are tiny rows, so 500 MB holds ~50 000 orders.

After that the first bill is **Supabase Pro $25/month** (8 GB DB, 250 GB egress,
100 000 MAU, no pausing). That single upgrade moves every Supabase ceiling by
5–30×. Email is the next wall at 2 000/month → Brevo Starter $9.

**Total monthly cost at 6 000 MAU: ₹0. At 20 000 MAU: ~$34 (₹2 900).**
For a city of Makrana's size (≈ 1 lakh population), 6 000 MAU is already a
serious business — the free tier covers the entire pilot city.

⚠️ One trap: a Free project **pauses after 7 days of low activity**, and there
are **no automatic backups**. A launch that goes quiet for a week wakes up dead.
Mitigation: a daily cron ping (the app already has `notify-sweep`) plus a weekly
`supabase db dump` — free, and it must exist before launch, not after.

---

## 4. What I need to decide with you (3 questions)

1. **Email sender:** Brevo's free plan stamps "Sent with Brevo" and sends from
   their domain. Acceptable for beta, or do we want `@zaffit.com` (needs DNS)?
2. **OSRM hosting:** Oracle Always Free (₹0, capacity lottery) or Hetzner €4
   (reliable, first real cost)? I lean Hetzner for the rider ETA — a lottery
   instance failing mid-delivery is worse than €4.
3. **Play launch:** do we need Play Store for launch, or is the web build +
   APK enough for the Makrana pilot? That single answer is the difference
   between 1–3 days and 3–4 weeks.

---

## Sources (all read 2026-11-26)

- Supabase free plan limits — supabase.com/pricing, /docs/guides/platform/billing-on-supabase,
  /docs/guides/platform/pausing
- PostGIS on Supabase (schema + GiST + KNN) — supabase.com/docs/guides/database/extensions/postgis
- OpenFreeMap: unlimited, commercial, no key — geoapify.com/free-maps-api, overpass.ch/guides/map-tile-api-pricing
- MapTiler/Stadia free tiers are non-commercial — capawesome.io/blog/maplibre-vs-google-maps
- OSRM region costs and latency — bigiron.cc/guides/openrouteservice-vs-osrm-vs-valhalla-self-hosted-routing
- Oracle Always Free cut to 2 OCPU/12 GB — docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm
- Brevo 300/day, 2 000/mo, 2 000 automation contacts — help.brevo.com (pricing + free-plan FAQ)
- Expo Push free, 600/s — appypie.com/blog/push-notification-cost-small-app, courier.com/blog/top-push-notification-platforms
- FCM free at any scale, 600 000 msgs/min — courier.com (same article)

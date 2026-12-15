# Rider location on the customer's map — at what cost

`docs/INFRA_SCALE_OPTIONS.md` §3.6 listed the gap: `rider_locations` (001) has
RLS, indexes and **no writer anywhere in the app**, so nobody — not the customer,
not dispatch — has ever seen a rider's live position. This round closes the gap
with the cheapest shape that is honest, and this file is the arithmetic behind
that shape.

Nothing here is measured on production. It is arithmetic from the schema in this
repository (157), the plan quotas quoted below, and the geography of the pilot
(Makrana–Borawar, ~5 km per delivery, 25 km/h town speed). Where a number is an
assumption it is labelled as one.

## 1. What the customer sees

```text
  order placed            no map. no rider exists yet; a map here is a lie.
  rider assigned    ──▶   card appears; "location paused" until the first ping
  picked up               dot slides toward the drop point, ~1 update per 15 s
  arrived                 dot at the door; handover OTP is the next screen
  delivered         ──▶   card gone, timers stopped, zero requests
```

Two rules make that sequence cheap:

- **the page is built once per order.** Position updates are injected into the
  living WebView (`__zaffSetRider`), so a poll moves two Leaflet markers with
  `setLatLng` and fetches **no tile**;
- **the card polls, it does not subscribe.** One PostgREST call to
  `get_order_rider_track(order_id)` returns rider + shop + drop + both statuses,
  so one request draws the whole map.

## 2. Cost per delivery (arithmetic)

Assumptions: 20 minutes on the road, rider moving at 25 km/h, customer watching
the screen for ~10 of those minutes.

| Thing | Cadence | Per delivery | Where it lands |
| --- | --- | --- | --- |
| Rider writes (`rider_report_location`) | 20 s watcher, 15 s / 25 m server rule | ~55–60 UPSERTs | one row per rider (`rider_live_position`) |
| History rows (`rider_locations`) | 120 s | ~10 INSERTs | append-only, pruned later |
| Customer reads (`get_order_rider_track`) | 15 s *while the card is open* | ~40 calls | PostgREST, ~0.4 KB each |
| Realtime messages | — | **0** | no socket is opened for tracking |
| Tiles | once per order, cached by the WebView | ~12 tiles | R2/CDN, egress free on R2 |

At **1 000 orders/day** (the "one city" band in the infra doc):

| Metric | Per month | Against the plan |
| --- | --- | --- |
| Rider writes | ~1.8 M | Postgres on a Micro handles ~100 writes/s sustained |
| History rows | ~300 k | ~0.3 GB with indexes |
| Tracking reads | ~1.2 M | included ("unlimited API requests"); ~0.5 GB egress of 250 GB |
| Realtime messages | 0 | quota untouched |
| Tile requests | ~360 k | R2 egress free, Cloudflare cache in front |

The entire feature fits inside the **existing Pro plan** at pilot and one-city
volume. The cost that would appear is not here — it is in the three mistakes
below.

## 3. The three ways this gets expensive (and what stops each)

| Mistake | What it costs | What this round does |
| --- | --- | --- |
| **History per ping** — one `rider_locations` row every 5 s | 240 rows/delivery → **7 M rows/month**, ~7 GB, vacuum and index bloat | 15 s / 25 m server throttle, history at most every 120 s |
| **Rebuilding the WebView** on each position update | ~40 reloads × 12 tiles = **~480 tile fetches per delivery** (~7 GB/day at 1 000 orders) plus a blinking map | page built once; `injectJavaScript` moves the dot |
| **A realtime socket per viewer** | billing follows *peak connections* (500 included) and messages ($2.50/M after 5 M); a tracking screen holds a connection for as long as someone stares at it | polling; realtime stays a later flag |

Also stopped on purpose: a client-side throttle is a suggestion, so the 15 s /
25 m rule is enforced in SQL — a modified APK cannot turn a phone into a write
amplifier.

## 4. Why polling, and when to switch

| Approach | Requests at 1 000 orders/day | Billing lever | Verdict |
| --- | --- | --- | --- |
| **Poll `get_order_rider_track` (chosen)** | ~40 k/day | ordinary API requests, already included | **ship now** |
| Realtime broadcast from the rider client | 0 reads, ~3.6 M messages/mo | messages + peak connections | later, behind a flag |
| `postgres_changes` on the position table | 0 extra reads | every write fanned out to every subscriber, RLS re-checked per subscriber | never for a firehose |

Switch to broadcast when *both* hold: the customer's card is being watched for
minutes at a time (not glanced at), **and** peak concurrent viewers approach the
500-connection allowance. Until then a 15 s poll is cheaper per delivery than a
message and does not degrade as viewers pile up — it has no connection ceiling.

## 5. What was built (and what was not)

| Piece | Path | State |
| --- | --- | --- |
| Live row + writer + reader RPCs | `infrastructure/database/157_rider_live_track.sql` | written, **not applied** to production |
| Proofs on a real Postgres (33 checks) | `scripts/test-sql-rider-track.mjs` | passing |
| Cadence / parsing / staleness | `apps/mobile/src/features/tracking/riderTrack.ts` | tested |
| Polling hook | `apps/mobile/src/features/tracking/useRiderTrack.ts` | tested via the pure module |
| Map card | `apps/mobile/src/features/tracking/RiderTrackCard.tsx` | wired into `OrderTrackingScreen` |
| Rider reporter (foreground only) | `apps/mobile/src/features/rider/hooks/useRiderLocationReporter.ts` | wired into `RiderTasksScreen` |
| Movable dot, built once | `features/map/zaffMapHtml.ts`, `ZaffMap.tsx` | tested (`rider-track.test.ts`) |

Not done, deliberately:

- **background tracking** — needs the Play declaration and a foreground service;
  the reporter stops when the app leaves the foreground, and the card says
  "location paused" rather than pretending;
- **route-following ETAs** — a straight line is drawn, because we know two ends
  and not the road; per-tick routing is a per-request cost with no customer value
  yet;
- **history pruning** — `rider_locations` still grows at ~300 k rows/month;
  retention belongs with the partitioning work in `INFRA_SCALE_OPTIONS.md` §3.9.

## 6. A bug this round found

`buildZaffMapHtml` shipped a CSP whose `script-src` listed only the Leaflet CDN.
An inline `<script>` in a page with that policy is **blocked**, which means
Leaflet loaded and `L.map('map', …)` never ran: ZAFFMAP would have rendered as a
dark rectangle with a correct credit strip. The policy now allows the page's own
script (`'unsafe-inline'`, with the reasoning in the module), and
`rider-track.test.ts` asserts both the allowance and the absence of a blanket
`https:` source. This is not claimed to have been observed on a device — it is a
reading of the policy as shipped, which is why the test now pins it.

## 7. What this document does not claim

- No production query timings, no measured battery numbers.
- No promise that 15 s is the ideal cadence for a different city; it is derived
  from 25 km/h and 100 m of travel.
- 157 is **not applied**: the tracking card stays empty (it renders nothing until
  a track exists) and the reporter's writes are refused until the migration runs.

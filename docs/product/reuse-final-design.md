# Zaff ReUse — final design (2026-12-26)

ReUse is the used-item and rental mini-app inside Zaff-It. This note is the
end-to-end design and the state of every piece after migration **253**
(`infrastructure/database/253_reuse_final.sql`). It closes the three gaps the
2026-12-22 strategy audit named for ReUse: rent had no dates, a finished deal
could not be rated, and a seller had no profile.

## What a used-item + rental mini-app needs (outside reading)

Sources read for this round:

- appzex.com — marketplace app features (buyer: search, listing, chat, saved,
  notifications; seller: listing management, bookings, earnings; admin:
  approval, reports, disputes).
- stealthtechnocrats.com — P2P rental marketplace MVP: calendar booking,
  deposit details on the item page, owner accept/decline, handover and return
  checks, two-sided reviews.
- mythex.ai — rental data model: listings (rate, deposit), blocked dates,
  rentals (start/end, status, deposit), reviews by author and subject,
  condition reports.
- globesofts.com — rental-specific: non-overlapping dates, day/week pricing,
  deposit hold/deduct/refund, identity and trust on both sides.
- designer-rahul.jaraware.com — rental UX: total for the chosen dates (never a
  bare day rate), deposit visible before checkout, condition check at handover.
- totalxsoftware.com — the calendar is the heart of the product; deposit has
  three moves (hold, deduct, refund); both sides have a handover checklist.

The rule from `verticals-as-apps.md` still holds: **the screen only promises
what the database does.** Where money does not move, the copy says so.

## The ReUse app, screen by screen

| Screen / sheet                        | Job                                                                                                                | Tables / RPCs                                                      |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Hub (`ReUseScreen`)                   | Buy / Rent grid, category + radius + search, three sorts, saved searches, wishlist, chats dock, Sell disc          | `reuse_listings`, `reuse_saved_listings`                           |
| Item sheet (`ReuseItemSheet`)         | Price, condition, handover mode, offer chips, rent date picker, Buy/Reserve, Chat, View seller, report             | `reuse_offers` (insert), `reuse_reports`                           |
| Rent picker (in item sheet)           | Start today/tomorrow + 1/3/7/14/30 days, live total = day rate × days, deposit shown                               | `reuse_offers.starts_on`, `reuse_offers.days`                      |
| Chat thread (`ReuseChatThreadScreen`) | Masked chat, deal strip, accept offer, handover PIN, post-deal review                                              | `reuse_threads`, `reuse_chat_messages`, `reuse_deals`              |
| Handover strip (`ReuseHandoverStrip`) | Buyer shows PIN, seller enters PIN, both confirm → `released`; rental dates + deposit line                         | `reuse_handshake_issue`, `reuse_verify_handshake`, `reuse_rentals` |
| Review strip (`ReuseReviewStrip`)     | After `released`: 1–5 stars, up to 3 of 4 tags, optional 300-char note, both sides                                 | `reuse_submit_review`, `reuse_reviews`                             |
| Seller sheet (`ReuseSellerSheet`)     | Name, member since, deals done, rating, recent reviews, live listings                                              | `reuse_seller_profile(seller_id)`                                  |
| Sell sheet (`ReuseComposer`)          | Photo (up to 3), title, category, sell/rent/both, price / day rate, deposit, floor, condition, area, handover mode | `reuse_listings` insert, R2 presign `reuse_photo`                  |
| My listings (`ReuseMyListingsSheet`)  | “Still available” (48-hour clock), “Mark as sold”                                                                  | `reuse_listings` update (guarded by 229)                           |
| Admin → Approvals → Reports           | Open ReUse reports; keep or remove the listing                                                                     | `admin_list_reuse_reports`, `admin_resolve_reuse_report`           |

## Flows end to end

### 1. Sell

Post → listing `active` with `confirmed_at = now()`. The 48-hour sweep pauses
unconfirmed listings; the seller revives with one tap. Accepted offer closes
the listing so the same chair cannot be sold twice.

### 2. Rent (new in 253)

1. Renter opens a `deal = 'rent'` listing, picks start (today/tomorrow) and
   days (1/3/7/14/30). Screen shows total = day rate × days and the deposit.
2. Reserve inserts a `reuse_offers` row with `starts_on`, `days`, `kind =
'reserve'`. The RLS still checks listing active, not own listing, and floor.
3. Seller accepts via `reuse_accept_offer`. The RPC **recomputes** amount as
   `rent_per_day_paise × days`, copies `deposit_paise`, writes
   `reuse_rentals(starts_on, ends_on = starts_on + days - 1)` and the
   generated `days` column.
4. The chat deal strip shows the rental line: “Rent: N days from date ·
   ₹X deposit”. Handover uses the same PIN loop as a sale.
5. After release, both sides can review.

No money moves in the app: the deposit is recorded for the period, not held.

### 3. Handover

Buyer issues a 4-digit PIN (salted hash, 5-try lock, 10-minute lockout),
seller enters it, buyer confirms. Both confirmed → deal `released` + both
notified (`reuse_notification_body('released', …)`).

### 4. Reviews (new in 253)

After `released`, one review per side per deal:

- rating 1..5 (required), up to 3 of `on_time`, `as_described`, `polite`,
  `careful`, optional body ≤ 300 chars;
- written only through `reuse_submit_review` (checks: signed in, party of the
  deal, deal `released`, subject = other party, limits, once per side);
- readable by anyone (`reuse_reviews` select for anon + authenticated;
  no insert/update/delete grant).

### 5. Seller profile (new in 253)

`reuse_seller_profile(p_seller_id)` is a `SECURITY DEFINER` RPC readable by
anon and authenticated because `profiles` itself is own-or-admin (001). It
returns name, `member_since`, `deals_done` (count of `released` deals as
seller only), `rating_avg` (2 dp), `review_count`, and the five newest reviews
with reviewer name. The seller sheet opens from “View seller” in the item
sheet and lists the seller’s live items (tap opens that listing).

## Safety and admin

- Listing report chips: sold, wrong photo, no answer, scam (252).
- Admin queue under Admin → Approvals → Reports: keep (close report) or
  remove (close report + close listing).
- Masked chat strips phone numbers, links and QR payloads before insert.
- Reuse trust badges (`verified_neighbor`, `doorstep_check`, `is_demo`,
  `views`) are admin-only, forced false / 0 by trigger (229).

## Deliberately not built

- Real payment hold / deposit capture: needs Razorpay order per deal, webhook,
  refund and a dispute window. Copy stays honest (“Pay at handover”).
- Overlapping-date check across concurrent requests on one listing: accepting
  any offer closes the listing, so a second rental cannot be accepted until
  the listing is re-listed. A shared calendar (blocked dates, hourly slots)
  belongs with real payments.
- Condition photos at pickup/return UI: the columns exist (`photos_before`,
  `photos_after`), the guided check waits for the rental return flow with money
  on the line.
- Boost / paid placement: ranking is still a pure function of data.

## Tests

- `scripts/test-sql-reuse-final.mjs` — PGlite proof of 253 (booking price
  recompute, rental row, reviews, seller profile): 35 checks.
- `apps/mobile/__tests__/reuse-final.test.ts` — pure rules (`core/reuse/
reuseFinal.ts`), migration shape, screen wiring, i18n in four locales.
- Existing: `reuse-handover` (33 SQL checks), `reuse-reports` (22 SQL checks),
  `reuse-deal`, `reuse-listings`, `reuse-offers-and-chat`, `reuse-wishlist`,
  `reuse-seller`, `reuse-chat`, `reuse-notifications`.

## Migration state

251 (handover), 252 (reports) and 253 (this design) must be applied to prod
through the `db-migrate` workflow (`apply` input). Until then the new RPCs do
not exist in prod and the UI shows its failure message.

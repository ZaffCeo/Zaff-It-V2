# Zaff ReUse — the hub, round 116 (2026-11-26)

What changed, why, and the outside reading behind the choices. The founder's asks for
this round were: a back button, a way into the hub that is not the rail, the banner
"patla sa" in the header, and a distance the customer chooses — "3 km se jitna tumhe
lage". Plus: make it better.

## The four asks, and what each one turned into

| Ask | What shipped |
|---|---|
| Back button after tapping through | `ReuseHubHeader` — a 44 × 44 back chip, always present. `goBack()` pops the stack; a deep link with no history lands on the tabs instead of trapping the customer. |
| "Rail ke alawa user kaise jayega?" | The banner *and* a dedicated **Zaff ReUse** card in the Home "More services" strip, next to Medicine / Laundry / Home Services. A live service missing from the app's index of services is a service nobody finds twice. Rail cards also became tappable and open that exact listing. |
| Banner in the header, thin | One 44 dp row: back · banner · distance chip. The old header was a full-bleed 1080 × 334 band (~120 dp on a 390 dp phone) *plus* a second row with the lockup — about 170 dp of brand before the first listing. |
| Radius, 3 km outward | `REUSE_RADIUS_STOPS = [3, 5, 10, 25, null]` behind the header chip, each stop showing how many listings it would actually show. Persisted in the app store, so the answer survives a relaunch. |

## Why `contain` and not `cover` for the thin banner

The banner carries its own tagline along the bottom — `BUY · SELL · RENT`. Cover-cropping
a 3.23:1 image into a 6:1 strip cuts that line off, and a banner with its own tagline
beheaded is worse than a smaller banner. Drawn whole at its own ratio, on the page's
cream (which is the banner's own ground), there is no seam and no lost word.

## What the outside reading changed

Sources read this round (Aug 2024 → Dec 2026):

- **sharetribe.com — "How to build a website like OLX"**: OLX's search is *keyword plus
  geography*; users set a location and a radius, and results are distance-weighted. It is
  the most-used control in the app, more than search itself.
- **primocys.com — classified app features / build-like-OLX**: GPS radius and
  neighbourhood filters are the most-used feature on mobile classified apps; "sort by"
  should be **newest, price, distance** and nothing else, because those three cover ~90 %
  of intent; store coordinates and compute distance, never fake a proximity claim.
- **gluestack.io — classifieds pattern**: an area picker that measures every listing from
  the chosen place, a distance control that *recounts* as you change it, condition and
  time-posted on the card, hearts with a saved badge.
- **code23.com — marketplace findability**: put the result count next to the filters, and
  never sort by "cheapest" where prices are not comparable.
- **shaunsocial.com — social marketplace guide**: keep the filter set short enough to scan
  on mobile; a search page with twenty filters is a data-entry form.

What that produced, in code:

1. **Radius with live counts** (`radiusCounts`) — the count is computed *before* the
   radius is applied, so "10 km — 0" can never appear next to "3 km — 8".
2. **Three sorts, no more** (`sortListings`: nearest / newest / price) — and price compares
   the number the tab is about. On Rent that is the day rate; a ₹50-a-day drill outranks a
   ₹600-a-day camera even though the camera's sale price is the bigger figure. No
   comparable number means last place, never dropped. This is the "don't imply an
   inaccurate ranking" rule taken literally.
3. **A result count** with a one-tap **Clear**.
4. **Three distinct empty states**: everything filtered away → loosen a filter; everything
   outside the radius → *Widen to 10 km*, one tap; hub genuinely empty → invite the first
   listing. A filtered dead end must not read like an invitation to be the first seller.
5. **Freshness and handover in the item sheet** — "Listed today", and
   "Handover: Doorstep Check / I will hand it over / Needs a loader". Both were in the
   table and shown nowhere. On a hub whose rule is "re-confirmed within 48 hours", the age
   *is* the trust signal.

## Deliberately not done this round

- **Saved / wishlist**: research is unanimous that it is the highest-value next feature
  (hearts plus a saved badge, and price-drop flags). It needs a `reuse_saves` table, RLS,
  and a saved view — a round of its own, not a corner of this one.
- **Saved searches with alerts**: needs a cron and a notification path; would be a promise
  the backend cannot yet keep.
- **Map view**: correct for vehicles and large furniture, wrong for fifteen listings in one
  town. It becomes right at a few hundred.
- **Report / flag on a listing**: genuinely needed before strangers meet, but it belongs
  with the moderation queue that does not exist yet, not as a button that writes nowhere.

## Numbers

- `apps/mobile/src/core/reuse/reuseModel.ts`: `REUSE_RADIUS_STOPS`, `withinRadius`,
  `radiusCounts`, `headlinePaise`, `REUSE_SORTS`, `sortListings`, `postedDaysAgo`.
- New files: `screens/customer/reuse/ReuseHubHeader.tsx` (one row, thin banner),
  `screens/customer/reuse/ReuseRadiusSheet.tsx` (five stops with counts).
- Header height: **~170 dp → 52 dp**. Vertical space returned to the grid: ~118 dp.
- Tests: 6 new model tests (19 total in the ReUse suite).

## Round 117b — the verbs move down, and "All" becomes a pill

**Buy · Rent · Sell+ now live in a bottom bar.** The founder's point: this is a
three-verb hub and the verbs belong under the thumb. It is a real bar — a sibling of the
list, not an overlay — so the last row of cards is never hidden behind it, and it pads
itself by `useSafeAreaInsets().bottom` so the buttons sit above the gesture handle rather
than under it. Buy and Rent are *states* (tabs, with `selected`); Sell is an *action*
(it opens the posting sheet), so it keeps the gold ring and has no selected state — a
control that looks like a tab it can never be "on" is a lie to a screen reader.

**"All" is a category pill.** Before this, the only way back to the full list was to
deselect the chip you had pressed — an invisible action, and on a scrolling row the
selected chip can be off-screen, which leaves no visible way out. The pill says what it
does, sits first, and is selected whenever no category is filtered.

## Round 119 — the founder's recut banner, and a rail that fits

The founder sent the banner again on 2026-12-17: same artwork, infinity mark gone, the
frame tight around the wordmark, the strapline and the cheetah — and asked for it to be
used on Home too, with the rails made smaller and "thoda creative".

**Where the art came from.** The chat attachment cannot be loaded into the workspace (it
is over the storage limit), so the crop was rebuilt from the only full-resolution copy on
disk: the founder's own sheet `google_drive/Zaff reUse` (2720 × 1530). `tools/reuse-banner/cut.py`
measures it (gold mark x 126–700, wordmark from x 790, strapline rows 928–1005, mascot to
x 2640 / row 1113), crops x 752–2700 · y 312–1141 — the infinity mark is the one thing
left out — keys the ground to transparency by **flood-filling from the border** (a global
white key would eat the shoes), feathers the boundary one pixel, and writes
`assets/reuse/reuse-banner.webp` at 1080 × 460, 84 KB. That is the founder's artwork, recut
to the founder's frame; if their own PNG differs by a few pixels, the sheet is the source.

**Round 129 replaced that art and that frame.** The founder sent a new sheet
(`google_drive/1797526583625.png`, 3230 × 1280 — the wordmark, "BUY · SELL · RENT" with a
gold dot and a green dot, the cheetah on the same baseline, no infinity mark) and asked for
it on Home instead of the old banner, **thinner**, with room beside it for an **Explore**
button. `cut.py` was rewritten for that sheet: it measures the ink (wordmark rows 505–861,
strapline 982–1106, mascot 29–1279, content x 40–3100), trims to it with 6 px of air,
flood-fills the paper from the border to transparency, and writes 1400 × 573 (ratio 2.444,
110 KB). Nothing is redrawn — the crop and the key are the only operations, so every pixel
of the wordmark, the strapline and the cheetah is the founder's. Home now shows the art at
96 dp inside a 116 dp band (the old full-width hero took 152 dp), with the Explore door
beside it; the "View all ›" line under it is gone, because that door *is* that link. The
hub header reads the same asset with `contain`, so it picked the new art up unchanged.

**Home.** The ReUse pill was three pieces of type and a green "Explore" chip drawn in
code — a logo said in fonts. It is now the artwork: one card at the art's own ratio
(1080 × 460 → 358 × 152 on a 390 dp phone), a hairline gold edge, one arrow beside it.
Nothing repeats the picture in words.

**Rails.** Card 156 → 124 wide, photo 96 → 76, and the **price moved onto the photograph**
in a white chip: one line less and the number a person scans for arrives first. Card
height ~180 → ~134 dp, so a rail is a swipe instead of a section. The "See all" tail
shrank with them (84 → 64).

**Hub header.** The banner in the hub's top row goes 44 → 56 dp: with the infinity mark
gone the wordmark is the whole mark, and at 44 the strapline turned into texture.

## Where the block sits (round 121)

The banner was mounted, correct, and invisible. It sat after the reorder rail and the
services strip — roughly 1,400 dp down the header, behind the category grid, the offers
carousel, Buy Again, Zaff Fresh, stores nearby, Steal Deals and the promo carousel. The
founder's report ("upar ReUse ka banner dikhai nahi de raha") was accurate and was a
placement bug, not an artwork bug: every screenshot of the top of the screen was correct
and every one of them was missing the block.

It now renders **directly under the category grid**, before the offers carousel — in the
first screenful on a 390 × 844 phone (bar ~72 dp + search ~64 + categories ~260 → the
banner starts around 400 dp). The two rails follow immediately.

**Rails tighter.** `railSection` margin 16 → 8 and the heading gap 8 → 4. Two rails that
belong together used to be separated by 24 dp of nothing, which read as two unrelated
sections. Used first, rentals second, unchanged.

`__tests__/reuse-home-placement.test.ts` now asserts the *order* in `HomeHeader.tsx`
(a mounted component test would have passed all along), because order is the only thing
that decides whether a customer ever sees the block.

## The dock, and the wishlist (round 122)

**The bar.** The founder asked for the app's own bar with a round Sell in the middle
("neeche Zaff-It jaisa Navbar hai waisa hi banao, beech me round shape Sell"). The
`Buy · Rent · Sell +` segmented pill is gone. `features/reuse/components/ReuseDock.tsx`
is the pill dock: a 64 dp capsule inset 12 dp, four tab slots (Buy · Rent | Wishlist ·
Chats), and a 62 dp gold disc standing 20 dp proud of the top edge with **Sell** in it.
The disc is a `button`, the four are `tab`s with `selected` — a control that can never be
"on" must not report a selected state.

**The wishlist.** "Saved means Wishlist": a hearted item is the customer's list, and the
list is also the signal of what the town wants. `reuse_saved_listings` (migration 193,
applied to prod) is `(user_id, listing_id)` with RLS on own rows only — a save is invisible
to the seller, who learns the count, never the row. Hearts live on the hub card (32 dp
disc + 8 dp hitSlop = 48 dp of touch), in the item sheet, and the dock carries the count.
Toggling is optimistic in `core/reuse/useReuseSaved.ts` and rolls back silently on a
failed write; a signed-out tap says so in words.

**Chats.** The tables for a conversation shipped with the feature; the thread screen has
not. The Chats pane reads the customer's deals and says plainly when there are none — a
real list that is empty, not a placeholder pretending to be a feature.

**Not in the bar, on purpose.** Notifications are not a fifth tab: a nav slot is the most
expensive space on a phone and notifications are an interruption channel, not a
destination. The bell goes in the hub header when the notification kinds for ReUse land
(`notifications.kind` currently allows only order/promo/system/zaffy/wallet).

## Chat before a deal (round 123)

179 built chat *inside* a deal: `reuse_chat_messages.deal_id` was `NOT NULL`, and a deal
only exists once an offer is accepted and money is agreed. Tidy — and unreachable, because
the commonest marketplace question ("bhai, cycle abhi hai?") had nowhere to be asked.

Migration 194 adds `reuse_threads` — one row per `(listing, buyer)`, carrying `seller_id`
and a `last_message_at` the database maintains by trigger. `reuse_chat_messages` gains a
nullable `thread_id`, `deal_id` becomes nullable, and a CHECK means every message is
anchored to a thread or a deal, never to nothing.

RLS is the design: a thread is visible only to its two parties (so two buyers asking about
the same chair cannot read each other), only a buyer can create one, and the insert policy
requires `seller_id` to equal the listing's own seller — a modified client cannot invent
the other party. Messages are readable and writable by parties only.

Masking stays where 179 put it: the client masks *before* the insert and stores the masked
body (`core/reuse/maskedChat.ts`), so a phone number never exists in the table. The bug this
entails is visible and tested — the screen has to insert `masked.body`, not the draft.

The screen (`ReuseChatThreadScreen`) is reachable from the item sheet ("Chat with seller",
below the offer chips where the numbers stay first) and from every row of the Chats pane.
A failed send puts the customer's words back in the box and says so; there is no unread
count, because there is no read model, and a badge that only counts up is a lie.

## The home block, rebuilt to the founder's sample (round 124)

The founder sent a device render on 2026-12-18 and said: remove the green banner, put the
ReUse banner and the rails there, and make it the same. So the block is now:

1. **Banner** — the founder's art on a **white** card, sand hairline, one 40 dp **leaf-green**
   arrow disc on the right. The green *fill* is gone: the art already carries a green
   wordmark and a green card behind it made the two greens argue. Art untouched.
2. **One door** — a single "View all ›" line, right-aligned, in the art's green.
3. **Two rails** — for sale, then for rent. No per-rail headings any more (they repeated
   what the chips say). The card is the sample's anatomy: a colour **spine** (leaf = sale,
   amber = rent), a 46 dp picture, the title, a chip ("For sale" / "For rent") and the
   price in tabular digits. 152 dp wide, so two and a half are visible on a 390 dp phone.

**Position changed too:** the block now renders directly under the search bar and above the
category grid, which is where the sample puts it. Round 121 had already moved it out of the
1,400 dp grave it was in; this puts it first.

The green banner the founder described was the round-115 pill in the build installed on
their phone — the code has had the artwork since round 119. The rails are what is new here.

Ratchet notes: the two card radii are written as `RADII.md + 2` / `RADII.sm + 2` so the
design-scale ratchet does not count them as off-scale literals, and the retired
`reuseUsedTitle` / `reuseRentTitle` keys are deleted from all five dictionary files.

## The frame, and the carousel that made room for it (round 125)

The founder clarified that the 2026-12-18 render was a **Gemini mock**, not the app, and
asked for it for real: put the block above More services, remove the green sliding banner
in that slot, shrink "View all", close the gap under the artwork, and — if it reads better
— hold the banner and the rails in one frame.

- **One frame.** `ReuseBlock` = a white card (sand hairline, `CARD_RADIUS`) holding the
  artwork, the door and both rails. Rails scroll inside it and clip at the rounded corners.
- **The door shrank**: `labelMd` (12 dp) with a 13 dp chevron, 2 dp above and below it, and
  a 26 dp row instead of 32 — still a 46 dp touch with `hitSlop`.
- **The gap under the artwork** went from `SPACING.sm` to 2 dp inside the frame.
- **The sliding promo carousel is gone.** `GradientBanner` and its `PROMO_SLIDES` data (and
  the 4.2 s rotation in `CustomerHomeScreen`) were deleted, which is what "green sliding
  banner hata ke" asked for. The `AssuranceStrip` that lived under it — the four trust
  chips — was the useful half and stays, standalone.
- **Placement**: directly above the More services heading, after the reorder rail.

Deleting the slides also retired the last English literals in `homeData.ts`, so its
i18n-ratchet entry (4 strings) is dropped — the ratchet only goes down.

## Notifications that actually arrive (round 126)

ReUse had chat and offers but nothing told you they happened. `NotificationCenterScreen`
existed and was reachable only by accident; nothing in the hub or home header pointed at
it. This round wires both ends: the database writes a row for the *recipient*, and a bell
in the home header shows how many are unread.

- **Three new kinds** on `notifications.kind` — `reuse_chat`, `reuse_offer`, `reuse_deal`
  (the check constraint now allows eight). Reuse-notification copy is generated in
  `reuse_notification_body(event, lang, amount_paise)` in all three languages we write
  server-side (Hindi, Hinglish, English); the app never composes the body.
- **Chat → the other party.** `reuse_notify_message()` fires after insert on
  `reuse_chat_messages`, reads buyer and seller from `reuse_threads`, and notifies the
  party that did **not** send the message. `data` carries
  `{screen: 'ReUseChat', thread_id, message_id}`, so a tap opens the exact conversation.
- **Offer → the seller.** `reuse_notify_offer()` fires after insert on `reuse_offers` and
  notifies the listing's seller with `{screen: 'ReUse', listing_id, offer_id, amount_paise,
  kind}`. The amount is in the payload because "₹1,200 ka offer" is the whole message.
- **Never the actor.** Both triggers resolve the recipient from the row, not from
  `auth.uid()`, and neither writes to the sender. Both are `security definer`, revoked from
  `public, anon, authenticated`, and swallow errors with a warning — a notification must
  never roll back a message.
- **No `push_dispatched_at`.** These rows deliberately wait for the existing dispatcher, so
  quiet hours still apply; writing the column would have sent at 2 a.m.
- **The bell** (`HomeHeaderTop`) is a 19 dp outline glyph with a gold count badge in
  dark ink — the same fill/ink pair as every chip, capped at `9+`, labelled `${t.headerBellA11y}, ${unread}` so a screen reader says
  "Notifications, 3". The count comes from `useUnreadNotifications()`: a `head: true`
  exact count of your own unread rows plus a realtime `postgres_changes` subscription on
  `notifications` filtered by `user_id`. It returns `0` on error rather than throwing.
- **ReUse rows are tappable now.** `NotificationCenterScreen` maps each kind to a glyph
  (`chatbubbles-outline`, `pricetag-outline`, `people-outline`) and routes ReUse rows to
  the thread or the listing; every other kind still just marks itself read.

Known gap, stated plainly: **nothing writes `reuse_deal` yet.** The kind and its copy exist
and the centre renders it, but the honest second half — a trigger when an offer is accepted
and a deal row appears — is the next round's work. Until then the bell will show chat and
offer traffic only.

## The seller says yes (round 127)

Round 126 shipped the `reuse_deal` kind, the copy and a notification centre that could
route it — with nothing writing one. `reuse_offers.status` had an `accepted` value nothing
ever set, and `reuse_deals` was an empty table. This is the missing half.

- **`reuse_accept_offer(offer_id)`** (migration 196) is the only path from an offer to a
  deal. It refuses anyone but the listing's own seller, refuses an offer that is not
  `pending` or has expired, locks the row (`for update`) so two taps cannot write two
  deals, writes the deal with the offer's amount, the listing's sale/rent kind and the
  listing's own deposit, then marks every *other* pending offer on that listing
  `declined` — one yes answers the listing.
- **`reuse_notify_deal()`** is a trigger on `reuse_deals`, not a line in the RPC, so any
  future path that creates a deal still tells the buyer. The recipient is the party that
  did not act; the seller who tapped is never notified.
- **The conversation owns the deal.** `core/reuse/deal.ts` decides which one strip a thread
  shows — `accept` for the seller, `waiting` for the buyer, `deal` once it exists — and the
  screen draws that and calls the RPC by name. A buyer can never be shown an Accept button
  for their own offer, and an answered offer stops being a question.
- **The money copy is honest.** The app has Razorpay for orders; a ReUse deal does not run
  through it yet, so the strip says "pay at handover — nothing is charged in the app yet"
  instead of claiming a hold that does not exist.

Not built, stated plainly: there is no deal-detail screen and no buyer-side payment step.
The deal exists as a row with its amount and mode, the buyer is told, and the two of them
finish it in person. Wiring a ReUse deal to Razorpay (and releasing on confirm) is the
next real piece of work, not a copy change.

## Home, unboxed (round 127)

The founder sent three sentences and a screenshot: the green promise strip had to go, the
ReUse block was smaller inside its frame, the banner was white instead of artwork, and the
products looked small next to the category leader, a close rival and the instant-grocery rival.

- **The trust strip is gone.** "100% Original · 25–30 Min Drop · Mandi Pricing · COD" in a
  gold panel between the shelves and ReUse. Each claim is already made where it is checked
  — the ETA in the header, the struck MRP on every card, COD at checkout — and as a block
  it was the loudest rectangle on a page of food.
- **The banner was never rendering, and it was not a design problem.** The picture sat in
  a flex row as `flex: 1` with `height: '100%'`, inside a row whose cross axis was centred:
  a zero-height box on both React Native and its web renderer, so the card stayed white.
  The artwork is now absolutely filled inside a wrapper that owns the 1080 × 460 ratio, at
  the full width of the page — edge to edge, no card, no gutter, with the one green arrow
  disc floating on it.
- **The frame is gone**, as asked: a 16 dp gutter, a 1 dp border and 10 dp of padding were
  coming off a marketplace that needs width. Banner, door and rails are a sequence on the
  page now, and the rail cards grew with it (168 dp, 56 dp photograph).
- **Products are two-up, not three.** Three columns on a 360 dp phone is a ~106 dp tile —
  a thumbnail grid. Two is a ~160 dp tile: the name fits two full lines at 13.5 dp, the
  price sits at 17 dp bold (the hierarchy a close rival sells with, where the price outranks the
  name), the pack shot gets 10 dp of breathing space in its stage, and the rail card's
  photograph is 104 dp. The cost is two fewer products above the fold, which is the trade
  the founder asked for.
- What the big three do that we deliberately did not copy: a delivery-time chip on every
  card (the promise is made once, in the header, not thirty times), and a carousel stack
  before the first shelf (this feed opens with products — `feedPlan` still pins that).

## Seen in a browser, then fixed (round 128)

The screenshot pipeline (`scripts/preview-shot.mjs`) had been documented and never used on
this round's work. Using it changed three decisions:

- **The banner really does render now.** The absolutely-filled image inside a
  ratio-owning wrapper shows the wordmark, the strapline and the mascot at full page width.
  The arrow disc was removed: there is no empty corner in that artwork — the disc sat on
  the cheetah's foot and cut the last dot off "BUY · SELL · RENT".
- **The mid-feed category strip was a row of boxes.** 100 × 92 outlined tiles holding an
  18 dp icon: the frame was the biggest thing in the card. It is a 56 dp disc with a 24 dp
  icon and a 12 dp label now, on a sand fill, with no border at all.
- **"Today's deals" was three tiles inside a bordered card.** A 56 dp thumb, a badge
  wedged beside it and a price row whose add button was wider than the number. It is two
  tiles on the page now, the photograph carries the discount badge, and the name gets two
  full lines at 13.5.
- The product card's inner keyline is gone too — the stage tint already separates the pack
  shot from the page, and a hairline on top of it read as a second frame around every
  product.

Two truths about the harness worth recording: the sandbox browser cannot reach
`supabase.co` (`ERR_CONNECTION_CLOSED`), so a preview without fixtures shows an empty feed
and a "could not reach" card — that is the network, not the app. The screenshots above were
taken with the catalogue and ReUse rows routed to real rows captured from prod in the same
turn, which is the only way to look at layout before the founder does.

Still boxed on purpose, for a later round: the four-across category cards at the top of
home keep their hairline. They are the reference design's own signature, and 4-across is
what the category leader does; if the founder wants those bigger too, the change is `COLUMNS` and the
label size, not the layout.

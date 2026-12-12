# Home information architecture — the founder's brief vs the code

Audit 2026-11-26 against `main` @ `f35e578`. Purpose: record where the proposed
six-zone, twelve-section home already exists, where it differs, and what is
deliberately **not** being reshuffled yet.

## 1. Zones, mapped to code

| Brief                                                                        | In the app today                                                                                                       | Verdict                                                                                             |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| A · Header (location, wallet, notifications, profile, search, voice, parchi) | `HomeHeaderTop` + `SearchBar` + `AuroraSearchField` (mic, parchi/scan, Zaffy)                                          | **exists**; rotating multilingual placeholder shipped today                                         |
| B · Category shortcuts                                                       | `ShopByCategorySection` → `CategoryGrid`, Kwick + Same Day tiers                                                       | **exists**, and a tile now opens the shelf's own page instead of re-filtering                       |
| C · Zaff Kwick — 25–30 min                                                   | `MorningEssentialsRail` + Kwick category tier + `ThemedRow` feed                                                       | **exists**                                                                                          |
| D · Zaff Fresh — fresh market                                                | `WelcomeOffersSlider` creatives, fresh rail (`buildFreshRail`), category banner registry                               | **exists**; Fruits & Veggies now has its own banner on the category page                            |
| E · Zaff Local — nearby shops                                                | `StoresNearbySection`                                                                                                  | **exists**                                                                                          |
| F · Zaff Services                                                            | three `ComingSoonCard`s under "More services", each marked LIVE with its own screen (Medicine, Laundry, Home Services) | **partial** — no electrician/plumber/carpenter catalogue, no professional profiles, no slot booking |
| G · Same Day + discovery                                                     | `BuyAgainRail`, `ReorderRail`, promo carousel, Same Day tier                                                           | **partial** — Trending Near You, Best Deals, Recently Viewed are not on home                        |

## 2. Section order — brief vs build

Brief: search → categories → promo → Kwick → Fresh → Same Day → Buy Again →
Local → Services → Trending → Deals → Recently Viewed.

`HomeHeader.tsx` today: header → search → filter chips → Morning Essentials
(Kwick) → Breakfast card → **Buy Again** → **promo carousel** → categories →
nearby stores → assurance strip → **Reorder** → services.

Two real differences. **#1 is fixed** (this commit); #2 is still open.

1. ~~Buy Again sits above the promo banner.~~ **Fixed 2026-11-26:** the offer
   carousel now opens the feed, above the Kwick rail and above Buy Again. The old
   order assumed a repeat purchase is the most likely act — true for a returning
   customer, false for everyone else, and on a fresh install it left the top of the
   page as a gap where the offer belonged.
2. **Categories sit below the rail.** The brief puts shortcuts directly under
   search. Ours puts a product rail first, which is a browsing decision, not a
   shopping one. Still open: moving the two tier grids up changes what the first
   screenful contains for every customer, so it wants a screenshot review first.

**Found while fixing #1:** the carousel is gated on
`isSupabaseConfigured() && isFirstTimeCustomer && offers.length > 0`, so a **guest**
sees no promo at all. Guests are the most first-time customers there are. Whether to
show the welcome offers to a guest (who could still be a returning customer on
another device) is a commercial decision, not a layout one — flagged, not changed.

`HomeHeader.tsx` is 581 lines with a **0-slack line budget and a copy budget of 1**
in `scripts/check-structure.mjs`. Reordering it is not a diff of three lines: the
promo block, its `openZaffyWithPrompt` wiring and the toast live in the same
function. It ships as its own PR, with the budget raised explicitly in the same
commit and a screenshot before/after — that is the repo's rule for moving a
section, and it is why this document exists rather than a silent reshuffle.

## 3. Navigation — the one structural change the brief asks for

Current dock (`CustomerApp.tsx`), 5 tabs:

`HomeTab · ExploreTab · AccountTab · CartTab · TrackingTab`

Brief: `Home · Explore · Zaff (centre) · Basket · Orders`, with Profile, Wallet
and Notifications moved into the header.

The count already matches; the **centre slot differs**: today it is `AccountTab`,
the brief wants the Zaff assistant as the brand anchor and account in the header.
This is a navigation change, not a cosmetic one — every `navigate('AccountTab')`
call site moves, deep links (`/account`) change, and the header needs the avatar,
wallet and bell it currently does not render. It is the next structural batch, and
it should land **behind a visual review with the founder** before it ships.

## 4. What this brief changes about priorities

The founder's own verdict is the right one and is recorded here so it survives:

- **Launch 3 experiences excellent: Kwick, Fresh, Local.** Services launch only
  when professional verification, pricing, availability and service-quality
  operations exist. Three businesses at once is operational complexity with no
  extra trust.
- **Home stays shopping-first.** Services and local discovery get depth in
  Explore, not a third of the home screen.
- **Makrana first**, then the same architecture to Borawar and nearby towns.

## 5. Queue that follows from this document

1. Home order pass (promo above Buy Again; categories under search) — one PR,
   budget raised in-commit, before/after screenshots.
2. Centre-tab = Zaff; Account → header (avatar, wallet, bell). Navigation + deep
   links + tests.
3. Trending Near You / Recently Viewed / Best Deals — data already in the store
   for recently viewed; the other two need a real signal, not a static list.
4. Services depth in Explore (Electrician … Painting) — gated on operations.

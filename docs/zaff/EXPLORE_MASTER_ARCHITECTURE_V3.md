# ZAFF-IT Explore — master production architecture v3

> Source: `zaff_it_explore_master_architecture_v3.zip` (Google Drive, 2026-12-10), stored
> here verbatim as the reference for the Explore tab. The zip itself is gitignored; this
> file is the searchable copy.
>
> **Where the shipped app stands against it** — read this before treating the spec as a
> to-do list:
>
> | Spec area                                                                 | Status in the app                                                                                                                           |
> | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
> | §1.1 Explore scope, §1.3 guest browse + OTP at booking                    | **Shipped** — guest browse everywhere, One Zaff-ID OTP at booking/checkout                                                                  |
> | §1.2 five-tab nav (Home · Explore · ZAFF · Basket · Orders)               | **Shipped** — existing dock, unchanged by this PR                                                                                           |
> | §2.1 colours, §2.2 tabular numerals                                       | **Shipped** — tokens-only; prices/ETAs/km carry `fontVariant: ['tabular-nums']`                                                             |
> | §2.3 48dp targets, `minHeight` not `height`                               | **Shipped** — CTA 48dp, chips 44dp + hitSlop                                                                                                |
> | §3.1 search + zone sheet                                                  | **Partial** — search filters the directory inline; the 55/90% zone bottom sheet and voice search are backlog                                |
> | §3.2 zone multipliers (Z_mult 1.0 / 1.15), >8 km hard block               | **Backlog** — server-side pricing; the app quotes from the zone grid                                                                        |
> | §3.3 fare card: Base ₹25 (2 km) ₹7/km etc.                                | **Shipped in seed** — `baseKmIncluded` on every vehicle; integer paise; hydra = RFQ                                                         |
> | §3.3 10-state booking machine, cancel policy                              | **Backlog** — needs the Move RPCs and a rider app                                                                                           |
> | §3.4 Pros categories + inspection-to-quote                                | **Shipped (seed)** — 7 categories, visit fees, verified/insured badges, no fake ratings                                                     |
> | §3.5 Meds Rx pipeline, Schedule H/H1/X                                    | **Partial** — Rx photo now uploads with the request (R2 `customer_request_photo`); pharmacist queue + schedule enforcement are backend work |
> | §3.6 Print & Xerox page pricing, Request-It bidding                       | **Partial** — Request-It is live and text+photo; page counting and quote bidding are backlog                                                |
> | §4.1–4.6 Local Pulse, Zaff Jal, Rent, Recycle, Tiffin, upgraded directory | **Backlog** — new service lines, each its own feature with its own backend                                                                  |
> | §5 motion/haptics matrix                                                  | **Partial** — press feedback + SectionReveal; Reanimated gesture set and haptics are backlog                                                |
> | §6 anti-fraud, arrears ledger, §7 TRAI/DPDP/Play compliance               | **Backlog** — backend/ops, intentionally out of this PR                                                                                     |
>
> Numbers the app now shares with the spec: bike ₹25 base / 2 km included / ₹7 per km ·
> auto ₹40 / 2 / ₹12 · Chhota Hathi ₹180 / 3 / ₹22 · parcel ₹29 / 2 / ₹8 (15 kg) ·
> hydra ₹1,200 floor, priced only after inspection · pharmacy promise 25–30 min.

================================================================================
ZAFF-IT EXPLORE TAB — MASTER PRODUCTION ARCHITECTURE, ANTI-FRAUD, UI & MOTION SPEC
================================================================================

Version: 3.0 (Complete Enterprise Edition — Anti-Fraud + Full Ecosystem)
Date: 2026-12-10
Target Stack: React Native 0.88–0.89 / Expo SDK 58 (New Architecture / Fabric)
Backend Stack: Cloudflare Workers + KV + R2 + Supabase PostgreSQL/PostGIS/H3 + Redis
Payment Stack: Razorpay / UPI Intent (All currency stored in integer paise)
Geography: Makrana (341505) & Borawar (341502), Rajasthan (Core 0–5 km | Ext 5–8 km)
Compiled By: Zaff Technology Specialist Agents (Marketplace & Logistics Architect,
Principal RN UI/UX & Motion Engineer, Security & Edge-Case Auditor,
Anti-Fraud & Risk Intelligence Architect, Hyperlocal Product Strategist)
================================================================================

---

PART 1: PRODUCT BOUNDARIES, NAVIGATION & AUTH ARCHITECTURE
--------------------------------------------------------------------------------

1.1 WHAT LIVES IN EXPLORE VS OUTSIDE EXPLORE

- IN EXPLORE TAB (Services, Local Logistics, Medical, Utilities & Directory Hub):
  1. Makrana Local Pulse Strip (24x7 Medical, Railway Phatak / Mandi Advisory, Emergency/Blood)
  2. Zaff Move (City Bike, Auto Sawari, Parcel, Chhota Hathi, Marble Slabs & Hydra Crane)
  3. Zaff Pros / Services (AC Repair, Electrician, Plumber, WiFi/Fiber, RO, Carpenter, Marble Machinery)
  4. Zaff Meds (Prescription Rx upload + licensed Makrana/Borawar medical stores)
  5. Zaff Utility 2x2 Grid (Zaff Jal Water Tanker, Zaff Rent Tools/Events, Zaff Recycle Scrap, Print/Parchi)
  6. Quick Makrana Utilities (Send Parcel ₹29, Print & Xerox, Request-It / Parchi)
  7. Local Tiffin, Mess & Bulk Catering Directory (Monthly mess & bulk event inquiry)
  8. Available Near You (Verified Partners only — ZERO fake star ratings)
  9. Nearby Shops & Businesses Directory (Full-width 2-col/list shop directory + 1-tap Parchi bridge)

10. Request a Service (Custom Parchi / heavy work fallback)

- OUTSIDE EXPLORE TAB:
  - Home Tab: Zaff Fresh, Local Shops SKU rails, Zaff Kwick (25m), Same Day (2h).
  - Separate Apps: Rider/Partner App and Admin Ops Portal (strictly isolated binaries & JWT audiences).
  - External Ecosystem: Zaffsite, ZaffMail, ZaffDrive stay outside Explore.

1.2 BOTTOM NAVIGATION BAR (5-TAB ARCHITECTURE)
[ Home ] [ Explore (Active) ] [ ZAFF (Zaffy Center) ] [ Basket ] [ Orders ]

- Explore sub-filters when browsing: Shopping | Services | Move | Meds
- Center Tab (ZAFF): Uses the minimalist black Zaffy Cyber Silhouette Icon (`zaffy_nav_icon.png`).

1.3 GUEST BROWSING TO ONE ZAFF-ID OTP GATE

- Guest Mode Rule: Users can open the app, browse all Explore cards, filter Makrana zones,
  check daily scrap/tanker rates, and calculate Zaff Move fare quotes WITHOUT logging in.
- OTP Gate Trigger: Triggered ONLY at booking/order confirmation (Ride confirm, Karigar book,
  Rx submit, Parcel dispatch, Print order, Tanker/Rental booking).
- Cart & Intent Preservation: `guest_session_id` (UUID) is sent with `/v1/auth/otp/verify`,
  which atomically merges the guest cart/draft quote into `zaff_user_id` server-side.

---

PART 2: DESIGN TOKENS, TYPOGRAPHY & SMALL-SCREEN-FIRST UI DETAILING
--------------------------------------------------------------------------------

2.1 COLOR SYSTEM (Quick Velocity Commerce + Design 2 — Light-Mode Primary)

- Brand Primary Gold: #FFC703 (Pressed: #E5B200 | Soft Tint: #FFF8DB | Border: #F2D06B)
- Ink Obsidian: #121416 (Charcoal: #191C1D | Secondary: #525866 | Muted: #717784)
- Surface App Canvas: #F8F9FA
- Surface Card: #FFFFFF
- Surface Subtle: #F1F3F5
- Hairline Border: #EAECEF (1dp crisp dividers, no heavy drop shadows)
- Verified Emerald: #006C49 (Bright accent: #58E7AB | Soft Tint: #E6F5EF)
- Error / Alert Red: #D92D20 (Soft Tint: #FEF3F2)

2.2 TYPOGRAPHY & TABULAR NUMBERS

- Headings / Display / Prices: Plus Jakarta Sans (600 SemiBold, 700 Bold, 800 ExtraBold)
- Body / SKU Titles / Chips: Inter (400 Regular, 500 Medium, 600 SemiBold)
- Mandatory Numeric Rule: `fontVariant: ['tabular-nums']` on ALL prices (₹25, ₹180),
  distances (1.4 km), ETAs (20 min), countdown timers (00:30),
  and stepper counts (- 1 +) so digits never jitter horizontally.

2.3 SMALL-SCREEN-FIRST ANDROID ERGONOMICS (360dp x 800dp Baseline)

- Touch Targets: Minimum `48dp x 48dp` for primary CTAs & search bar; minimum `44dp`
  for inline steppers/chips (with `hitSlop={6}` and `>= 8dp` gap).
- 1.3x–1.5x Font Scaling: NEVER set fixed `height` on cards, chips, or buttons. Always use
  `minHeight` + `flexGrow: 1` so OS font scaling never clips text.
- Zaffy 2-Tier Rule: Use minimalist black Zaffy Cyber Icon (16–24dp) in compact search/nav
  chips; reserve full 3D Zaffy mascot (>= 64dp) for Empty States &
  Request-a-Service cards.

---

PART 3: CORE EXPLORE MODULES & "KIS SE KYA HOGA" (ACTION -> REACTION)
--------------------------------------------------------------------------------

================================================================================
3.1 TOP HEADER, SEARCH OVERLAY & HINGLISH AUTOCOMPLETE
================================================================================

- Tap Location Header ("Makrana • 4–8 km") -> Opens Zone Picker Bottom Sheet (snap ['55%', '90%'])
  to switch between All Makrana, Station Rd, Marble Mandi, Gunawati, or Borawar.
- Tap Search Bar -> Preloads keyboard immediately (`react-native-keyboard-controller`),
  opens Search Overlay with recent local searches + top 200 cached Makrana Hinglish aliases
  ("dawai" -> Zaff Meds, "pathar/crane" -> Marble Logistics, "mistry/bijli" -> Electrician,
  "paani/tanker" -> Zaff Jal, "kabadi/raddi" -> Zaff Recycle).
- Type Query -> `300ms` debounce, min 2 chars before API call, cancels stale requests via
  `AbortController`. Keeps previous rows visible with inline spinner (zero layout jump).
- Tap Mic Icon -> Voice-to-text query (Hindi/Hinglish/English).
- Tap Camera / Parchi Icon -> Opens Camera/Photo Picker for Zaff Meds Rx or Request-It Parchi.

================================================================================
3.2 MAKRANA ZONE FILTER BAR & GEO-BOUNDARIES
================================================================================

- Zone A (Makrana Core, 0–5 km): Railway Station, Charbhuja Chowk, Ganesh Colony, Manglana Rd.
  -> Multiplier Z_mult = 1.0. Search rings: 1.5 km -> 3.0 km -> 5.0 km.
- Zone B (Borawar & Marble Mandi Ring, 5–8 km): Borawar Bypass, Gunawati, RIICO Bidiyad, Ratanpura.
  -> Multiplier Z_mult = 1.15 (or ₹30 flat deadhead return fee for Bike/Auto/Parcel if crossing
  Zone A <-> Zone B with partner return probability < 0.25).
- Out-of-Zone (> 8 km): Hard-block instant Bike/Auto/Parcel; allow ONLY Scheduled Chhota Hathi /
  Marble / Hydra Crane / Water Tanker with upfront 2-way return km pricing (1.6x distance factor).
- Tap any Zone Chip -> Updates `selectedZone`, triggers `ImpactFeedbackStyle.Light`, filters all
  sections via H3 Resolution 9 + PostGIS `ST_DWithin`.

================================================================================
3.3 ZAFF MOVE (RIDES, PARCELS & MARBLE HEAVY LOGISTICS)
================================================================================

FARE FORMULA (Server-Side Integer Paise: ₹1 = 100 paise):
Total_Fare = max(F_min, B + max(0, D - D_base)*R_km + W_billable*R_wait + S_extra*R_stop + L_heavy) * Z_mult

VEHICLE CLASSES:

1. City Bike: Base ₹25 (2 km) | ₹7/km | Free wait 3m, then ₹1.5/min | Max 20 kg
2. Auto Sawari: Base ₹40 (2 km) | ₹12/km | Free wait 4m, then ₹2/min | Max 3 pax / 100 kg
3. Zaff Parcel: Base ₹29 (2 km) | ₹8/km | Free wait 5m, then ₹2/min | Max 15 kg (<= 40x40x40 cm)
4. Chhota Hathi: Base ₹180 (3 km)| ₹22/km | Free wait 30m, then ₹4/min | 750–1,000 kg (+₹150/helper)
5. Marble Slabs: Base ₹450 (3 km)| ₹35/km | Free wait 45m, then ₹6/min | +₹120/ton > 1.5T + A-frame check
6. Hydra Crane: Base ₹1,200 (1hr/3km) | ₹60/km mob | 60m free, ₹15/min | Tiers: 1-3T(1.0x), 4-6T(1.35x), 7-10T(1.75x)

10-STATE BOOKING MACHINE:
DRAFT -> QUOTED (5m lock) -> OTP_GATED -> SEARCHING_PARTNER (90s / 180s Heavy) ->
ASSIGNED (atomic Redis SETNX driver_lock) -> ARRIVING (<=75m geofence starts wait clock) ->
IN_PROGRESS (4-digit start_otp / loaded photo) -> COMPLETED / CANCELLED / NO_PARTNER_FALLBACK

- Cancel Policy: Free 0–120s after ASSIGNED (0–5m Heavy) or if partner >=5m late. After grace:
  ₹15 (Bike/Parcel), ₹25 (Auto), ₹50 (Chhota Hathi), ₹250 (Crane). Unpaid COD cancel -> `arrears_paise`.

================================================================================
3.4 ZAFF PROS / SERVICES (VERIFIED KARIGARS + MARBLE MACHINERY)
================================================================================

CATEGORIES: AC Repair (₹249), Electrician (₹149), Plumber (₹149), WiFi/Fiber (₹199),
RO Purifier (₹199), Carpenter (₹199), Marble Machinery (₹499).

- Dispatch: Instant (< 45 min) for Electrician/Plumber/WiFi/Marble Machinery; 60-min Slots for AC/RO/Carpenter.
- Inspection-to-Quote Flow: `CHECKED_IN (OTP)` -> `INSPECTING` -> `QUOTE_SUBMITTED` ->
  `CUSTOMER_APPROVED` -> `WORK_IN_PROGRESS` -> `COMPLETED`.
  100% of Inspection Fee is adjusted into final invoice if quote is approved.
- Rate-Card Lock: Parts selected from canonical fixed-rate catalog; custom industrial parts require
  photo + capped price + in-app customer tap-to-approve push alert.
- 100% Insured ("Zaff Shield"): Covers up to ₹10,000 accidental damage + 30–180 day warranty ONLY when
  100% paid via Zaff ledger (off-platform cash side-deals void warranty).
- Zero Fake Ratings: No fabricated `4.8★` scores. Display Verified Partner (Aadhaar/Police KYC),
  100% Insured, Completed Jobs Count, and Median Response SLA.

================================================================================
3.5 ZAFF MEDS (HYPERLOCAL PHARMACY & COMPLIANCE)
================================================================================

- Pipeline: Client strips EXIF + compresses Rx (<= 350 KB) -> 120s pre-signed PUT to private R2.
- OCR Advisory Only: AI extracts doctor/drug text, NEVER auto-approves.
- State Machine: `RX_UPLOADED` -> `PHARMACIST_QUEUE` -> `UNDER_REVIEW` ->
  `APPROVED_FULL` / `SUBSTITUTE_PENDING` (same salt+strength+form) / `REJECTED_INVALID_RX`.
- Drugs & Cosmetics Rules, 1945 Enforcement:
  - OTC / Schedule G: Instant checkout.
  - Schedule H: Mandatory registered pharmacist verification.
  - Schedule H1: Digital H1 3-year register entry + qty <= prescribed duration.
  - Schedule X: HARD BLOCK (`AUTO_REJECT_SCHEDULE_X`) — physical duplicate Rx law cannot be met digitally.

================================================================================
3.6 QUICK MAKRANA UTILITIES (PARCEL, PRINT & XEROX, REQUEST-IT PARCHI)
================================================================================

1. Send Parcel (₹29): Sender Pickup OTP + mandatory pickup photo + Receiver Drop OTP.
2. Print & Xerox: Server-side `pdf-lib`/`pypdf` counts pages & color. B&W ₹3/pg (1–20), ₹2/pg (21+),
   Double-sided 1.5x/sheet, Color ₹10/pg, Binding +₹25, Delivery ₹15 (<₹99) / Free (>=₹99).
   Auto-delete PDF from R2 15 minutes after `DELIVERED`.
3. Request-It / Parchi: Photo/voice/Hinglish text -> AI draft (`unverified`) -> broadcast to top 3
   category merchants within 4 km -> 15-min quote bidding -> customer accepts -> checkout.

---

PART 4: EXPANDED EXPLORE ECOSYSTEM (NEW HIGH-RETENTION FEATURES)
--------------------------------------------------------------------------------

================================================================================
4.1 MAKRANA LOCAL PULSE STRIP (STICKY TOP UTILITY WIDGET)
================================================================================

- UI Placement: Compact 56–68dp horizontal strip right under Explore header (#181A20 accents).
- KIS SE KYA HOGA:
  1. Tap `24x7 Medical` (Mint badge) -> Opens sheet with tonight's Ops-verified on-duty emergency
     medical store in Makrana/Borawar + 1-tap Masked Call & Google Maps Directions.
  2. Tap `Phatak / Mandi` (Amber badge) -> Shows live Railway Phatak status (e.g. Borawar Puliya Fatak
     Clear / Gate Closed) & Marble Mandi no-entry advisory, crowdsourced by riders + admins.
     _Staleness Guard_: Auto-expires after 30 minutes if unconfirmed -> "No active advisory".
  3. Tap `Emergency & Blood` (Red/SOS badge) -> Offline-cached directory of Makrana Govt Hospital,
     local ambulance, police/fire helplines, and verified local blood-donor groups.

================================================================================
4.2 ZAFF JAL (WATER TANKER, BOREWELL & SEPTIC SERVICE)
================================================================================

- UI Placement: Top-left hero tile in the 2x2 Zaff Utility Grid.
- KIS SE KYA HOGA:
  1. Select Service (`Drinking RO`, `Non-Drinking / Construction`, `Septic / Drainage Tanker`)
     & Capacity (`3,000L`, `5,000L`, `10,000L`) -> Locks zone pricing for Makrana/Borawar/RIICO.
  2. Pick `Express (2-Hr)` or `Scheduled Slot` -> Generates idempotent booking + 4-digit Delivery OTP.
  3. Tanker Unloads -> Order marks `COMPLETED` ONLY after user verifies water fill & gives Delivery OTP.
- Trust Rules: Strict fleet segregation (Drinking RO tankers vs Septic tankers never cross-listed);
  base rate covers 5 km from filling point, transparent per-km beyond 5 km.

================================================================================
4.3 ZAFF RENT (TOOLS, MARBLE EQUIPMENT & EVENT RENTALS)
================================================================================

- UI Placement: Top-right hero tile in 2x2 Zaff Utility Grid (`Marble & Construction`, `Power & Ladders`,
  `Wedding Sound & Tents`).
- KIS SE KYA HOGA:
  1. Pick Item (Marble Cutter, Hammer Drill, Ladder, Generator, Tent/DJ) & Duration (Hourly/Daily)
     -> Checks atomic `available_units = total - reserved`, shows Rent + Refundable Security Deposit.
  2. First-Time High-Value Renter taps `Book` -> Triggers 1-time Aadhaar/DigiLocker eKYC Gate.
  3. Dispatch & Return -> Vendor uploads timestamped Dispatch Photo; on return, uploads Return
     Inspection Photo. Clean match triggers instant automated deposit refund to UPI/wallet.

================================================================================
4.4 ZAFF RECYCLE (DOORSTEP SCRAP & KABADI PICKUP)
================================================================================

- UI Placement: Bottom-left tile in 2x2 Zaff Utility Grid with live ticker (`Iron ₹32/kg • Brass ₹410/kg`).
- KIS SE KYA HOGA:
  1. Tap `Today's Rates` -> Opens 24h zone-locked Rate Card (Iron, Brass, Cardboard, Plastic, E-Waste).
  2. Pick Categories & Slot (min ₹150 scrap value or ₹20 pickup fee) -> Nearest Kabadi partner dispatched.
  3. Weighing -> Partner weighs on digital scale & uploads mandatory **Digital Scale Photo** ->
     Customer taps `Approve Weight` -> Exact `weight_grams * rate` triggers **Instant UPI Payout** to user.

================================================================================
4.5 LOCAL TIFFIN, MESS & BULK CATERING DIRECTORY
================================================================================

- UI Placement: Horizontal swipeable rail below 2x2 Utility Grid (`Monthly Tiffin` | `Bulk Event` toggle).
- Explicitly NOT 10-minute food delivery (uses mess's own delivery or counter pickup).
- KIS SE KYA HOGA:
  1. Filter by Veg/Non-Veg, Budget, Area (Makrana/Borawar) -> View verified kitchens, FSSAI/hygiene
     badge, monthly rate (1-time/2-time), and Mon–Sun Menu Preview.
  2. Tap `Request Trial / Join Mess` -> Sends direct inquiry for 1-day paid trial or monthly start.
  3. `Bulk Event Inquiry` -> Structured form (`Event Date`, `Plate Count 50–1000+`, `Veg/Jain/Non-Veg`)
     routed to up to 3 local caterers for direct quote.

================================================================================
4.6 UPGRADED "NEARBY SHOPS & BUSINESSES" DIRECTORY
================================================================================

- UI Placement: Full-width lower feed in Explore with sticky horizontal Category Pills
  (Hardware & Marble Tools, Electronics & Mobile Repair, Printing & Stationery, Tailors & Boutiques,
  Kirana & Dairy Profiles, Auto Parts) + right-aligned `Open Now` live toggle.
- ZERO SHARED-LEAD SPAM (Unlike Justdial): One inquiry goes strictly to the ONE shop user tapped.
- KIS SE KYA HOGA:
  1. Toggle `Open Now` -> Queries merchants matching `current_ist_time BETWEEN open_time AND close_time`.
     Auto-flips merchant to `Closed` if they miss 2 consecutive inquiry pings within 15 minutes.
  2. Tap `Call` -> Server-initiated Masked Call Bridge (hides personal phone numbers on both sides).
  3. Tap `Inquire` -> Lightweight sheet with Hinglish quick chips ("Rate batao", "Stock hai kya?",
     "Shop kab khulegi?") + optional photo -> pushes instant alert to Merchant App.
  4. Tap `Get Directions` -> Google Maps deep link (`https://www.google.com/maps/search/?api=1&query=<lat>,<lng>`).
  5. Tap `Send Parchi to this Shop` -> Opens OCR/Voice Parchi pre-bound to `target_merchant_id` for
     exclusive price quote & 1-tap Basket checkout.

---

PART 5: ANIMATIONS, HAPTICS, EFFECTS & 6-STATE BUTTON MATRIX
--------------------------------------------------------------------------------

5.1 REANIMATED 4 + RNGH + FLASHLIST v2 + EXPO-IMAGE

- Gesture Rule: Wrap animated buttons in `react-native-gesture-handler` (`Pressable` / `GestureDetector`),
  NEVER core RN `Pressable` when `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` is enabled.
- `FlashList v2`: Zero `estimatedItemSize`, use `getItemType` + `useRecyclingState`.
- `expo-image`: `recyclingKey={item.id}`, `allowDownscaling={true}`, `transition={200}`, `thumbhash`,
  `cachePolicy="disk"` on <= 3 GB RAM devices; `Image.clearMemoryCache()` on background transition.

5.2 MOTION & HAPTICS MATRIX

- Button Press: `scale: 1 -> 0.96` (`withSpring({ damping: 18, stiffness: 420, mass: 0.7 })`, <120ms) + `ImpactFeedbackStyle.Light` on `onPressIn`.
- `+ Add` -> `- 1 +`: `180ms` `Easing.out(Easing.cubic)` + digit `translateY: 8 -> 0` (150ms) + `Medium`.
- Skeleton Shimmer: `250ms` delay before reveal; `1200ms` `translateX` sweep (`#EAECEF` / `#F1F3F5`).
- Pull-to-Refresh: `72dp` threshold; Zaffy Cyber Icon rotates `0° -> 360°`; `Medium` haptic at 72dp.
- Sticky Header: `scrollY [0, 56]` -> Row 1 `translateY: [0, -56]`, `opacity: [1, 0]`; Hairline `0 -> 1`.
- Bottom Sheets (v5): `damping: 24, stiffness: 280`; `ImpactFeedbackStyle.Light` on snap detent change.
- Optimistic Rollback: `translateX: [-6, 6, -4, 4, 0]` (240ms shake) + `NotificationFeedbackType.Error`.
- Reduced Motion: Opacity `1 -> 0.82` (100ms linear), zero overshoot/parallax.

5.3 6-STATE BUTTON MATRIX

| State    | Primary Gold CTA                 | Inline Stepper (`+ Add` / `- 1 +`) | Zone / Category Filter Chip |
| -------- | -------------------------------- | ---------------------------------- | --------------------------- |
| Default  | Bg #FFC703, Text #121416, >=48dp | Bg #FFFFFF, 1dp #FFC703 border     | Bg #FFFFFF, 1dp #EAECEF     |
| Pressed  | Scale 0.96, Bg #E5B200           | Scale 0.96, Bg #FFF8DB             | Scale 0.97, Bg #F1F3F5      |
| Loading  | Bg #FFD84D, spinner, taps locked | Optimistic count active, bg queued | Active chip opacity 0.75    |
| Disabled | Bg #EAECEF, Text #717784         | Bg #F8F9FA, "Out of Stock"         | Bg #F8F9FA, Text #717784    |
| Success  | Bg #006C49, checkmark (600ms)    | Solid #FFC703 `- 1 +` pill         | Bg #121416, Text #FFC703    |
| Error    | Bg #D92D20, "Retry", 240ms shake | Revert count, 240ms shake + toast  | 1dp #D92D20 border + Retry  |

5.4 KEYBOARD, EMPTY, ERROR & OFFLINE STATES

- Keyboard Controller: `<KeyboardProvider>` + `BottomSheetTextInput` + `KeyboardStickyView` keeps
  `"Verify & Continue"` docked 12dp above keyboard; Sticky Cart Pill auto-hides when keyboard > 0.
- Empty Search: Full 3D Zaffy Mascot (72dp) + "Did you mean" chips + "Clear all filters" Gold CTA.
- Offline / Slow 3G Banner: Persistent #121416 Obsidian strip (`minHeight: 40dp`):
  "You're offline • Showing saved Makrana prices" / "Slow connection • Syncing 2 updates".

---

PART 6: ENTERPRISE ANTI-FRAUD & FAKE-ORDER PREVENTION SYSTEM
--------------------------------------------------------------------------------

6.1 FAKE COD ORDER PREVENTION (REAL-TIME EDGE RISK SCORE 0–100 IN < 80ms)
Evaluated synchronously at Cloudflare Worker edge before order creation:

- Phone Velocity: `>= 2` COD orders in 60m OR `>= 4` in 24h (+25 pts); `>= 5` unconfirmed/60m -> Force 100.
- Device Fingerprint: `>= 2` phones on same `device_id` in 7d OR emulator/Frida/root flag (+25 pts); `>= 4` -> Force 100.
- Address/PIN Mismatch: GPS-to-PIN > 3 km outside Makrana/Borawar OR gibberish address < 12 chars (+20 pts).
- Historical Refusal: RTO/refusal rate >= 25% (min 2 orders) OR `>= 2` prior refusals (+30 pts); New user (+10 pts).
- Odd-Hour High-Value: 23:00–05:30 IST AND cart > ₹800 (or > ₹500 on account < 7d old) (+15 pts).
- Clean Trust Discount: `>= 3` consecutive clean orders with 0 refusals in 90d (-20 pts, floor 0).

PROGRESSIVE CHECKOUT FRICTION:

- Score 0–39 (Low): Allow COD (Zero friction, instant dispatch).
- Score 40–69 (Medium): Mandatory 4-digit IVR/OTP confirm + ₹20–₹50 Refundable UPI Token
  (₹20 for <= ₹500 cart, ₹50 for > ₹500; 3-min TTL; deducted from doorstep cash;
  auto-refunded in 15 min if merchant cancels).
- Score 70–100 (High): BLOCK COD -> Prepaid UPI Only (offer ₹15 instant UPI discount to convert real buyers).
- NDR Rescue Loop: On any failed delivery attempt, trigger WhatsApp/IVR OTP + live pin re-confirm within
  15 minutes (escalate at 2 hours) before logging a formal refusal.

6.2 PARTNER & RIDER ANTI-FRAUD (GPS SPOOFING, FAKE POD & COLLUSION)
A. Mock-GPS & Spoofing Detection (Multi-Signal Location Trust Verdict):

1.  OS Attestation: Google Play Integrity API (`MEETS_DEVICE_INTEGRITY` / `MEETS_STRONG_INTEGRITY` for cash
    riders), `appAccessRiskVerdict` overlay check, `Location.isMock() == true` -> Block ONLINE/ARRIVED.
2.  Impossible Velocity: Haversine speed > 75 km/h in Makrana/Borawar urban geofence, > 110 km/h on SH-7/SH-21,
    or > 500m jump in < 10s -> Reject ping (`SPOOF_VELOCITY` strike).
3.  Sensor & Network Cross-Check: Accelerometer stationary (`variance < 0.02 m/s²` for > 90s) while GPS
    moves > 150m, OR Cell-ID/BSSID > 2 km off -> Silent shadow-audit + mandatory live selfie/POD.

B. Hardware-Bound ePOD (Blocks Photo-of-a-Photo & Recycled PODs):

- Camera-only shutter (disable gallery pickers) locked to <= 25m geofence around customer drop pin.
- Sign JPEG SHA-256 + live lat/lng + UTC timestamp + Play Integrity nonce before R2 upload.
- Vision check detects LCD Moiré patterns/screen bezels + `pHash` (Hamming distance <= 6) blocks recycled
  photos from last 90 days. Damaged-item claims > ₹250 require reverse-pickup return before refund.

C. Customer–Partner Collusion Graph (Nightly + Real-Time SQL/Redis Graph):

- Shared Identity Cluster: Same `device_id`, `upi_vpa`, `emergency_phone`, or `/24` IP in 30d -> Block referrals/bonuses.
- Circular Ping-Pong Bookings: Same `(Partner, Customer)` pair >= 3 orders in 7d OR > 40% of partner weekly jobs
  -> Exclude from incentives + queue ops audit.
- Referral Ring Farming: >= 3 referred accounts on same `device_id` or 100m geohash -> Freeze wallet & claw back Coins.

6.3 ZAFF PROS, PRINT & PARCHI ANTI-GAMING

- Review Bombing Guard: Only `DELIVERED_AND_SETTLED` orders can rate; `>= 5` 1-star or 5-star reviews in 48h from
  accounts < 14d old (or >= 3 from same device/IP) -> auto-moved to `QUARANTINED` for 72h ops check.
- Off-Platform Cash Bypass (Disintermediation): Pro dwells >= 12 min within 50m after chat/call then marks
  `CUSTOMER_CANCELLED` -> `DISINTERMEDIATION_SUSPECT`. 2 flags in 14d -> mandatory Customer Cancel OTP;
  4 flags in 30d -> 7-day lead throttle. Chat regex masks/flags phone numbers, `@upi` handles, and bypass phrases.
- Print & Parchi Flooding: Max 2 pending jobs, 3/hr, 5/day per user/device.
  - Print > 50 pages (server PDF count): Mandatory ₹30 or 20% refundable UPI deposit before printing starts.
  - Parchi > ₹500 estimated value: Mandatory ₹50 refundable UPI token before shopper dispatches.
  - New accounts (< 7d): Capped at <= 20 pages Print and <= ₹300 Parchi on pure COD.

6.4 4-TIER AUTOMATED ENFORCEMENT, 25% ARREARS LEDGER & INSTANT APPEALS

- Tier 1 (Soft Friction): Score 40–69 / 1st late cancel -> OTP + ₹20–₹50 token (resets after 1 clean order).
- Tier 2 (Shadow-Throttle): Collusion/bypass/spam -> Silent 30s dispatch delay, no promos (lifts in 14d clean).
- Tier 3 (COD Cooldown): >= 2 RTOs in 30d or Score >= 70 -> 14-day COD ban (30d on repeat; unlocks after 3 clean UPI orders).
- Tier 4 (Hard Freeze): Play Integrity tamper / fake POD / COD cash absconding -> Suspend jobs -> Arrears Ledger.
- Arrears Ledger (`arrears_ledger_entries`, Indian Contract Act compliant): Separates `EARNED_PAYOUT_PAISE` from
  `DISPUTED_HOLD_PAISE`. Confirmed arrears recover at MAX 25% per weekly settlement (never confiscate 100% of wages).
- Instant Appeals: Tier 1–2 self-unblock in < 60s via ₹1 UPI penny-drop + OTP (or rider selfie + Play Integrity);
  Tier 3–4 evidence appeal reviewed in < 4h SLA (undisputed payout holds auto-release if unresolved in 24h).

---

PART 7: SECURITY, WEAK-NETWORK RESILIENCE & PLAY STORE FEB 2027 COMPLIANCE
--------------------------------------------------------------------------------

- TRAI DLT & OTP: Register Zaff Technology PE + `-S`/`-T` headers; ZERO `READ_SMS`/`READ_CALL_LOG` permissions
  (use Google SMS Retriever API / SMS User Consent API); 180–300s TTL, 45s resend cooldown, Android Keystore tokens.
- Deep Links: HTTPS Android App Links (`autoVerify="true"` + `assetlinks.json`), ZERO tokens/OTPs in URLs.
- DPDP Rules 2025 & Play Health Policy: Explicit consent before Rx upload; AES-256 KMS Rx encryption with
  7–30 day auto-TTL; Organization Play Console account + mandatory non-medical-device disclaimer.
- Weak-Network (Makrana/Borawar 3G): `Idempotency-Key: <UUIDv4>` on all orders/bookings/payments (24h cache);
  `409 QUOTE_EXPIRED` rollback; `callTimeout` (15s JSON / 60s media) + WorkManager exponential backoff.
- Rider & Admin Isolation (OWASP API1/API3/API5): Customer Explore reads sanitized aggregates only;
  post-booking calls use Masked Call Bridge; separate JWT `aud` rejects Customer tokens on `/rider/*` & `/admin/*`.
- Play Store Feb 15, 2027 Thresholds: R8 full mode (`>= 25%` DEX shrink/obfuscation) + P90 dynamic memory
  (anonymous RSS + swap + bitmap) within Android Vitals limits.

---

PART 8: VERIFIED INDUSTRY & OFFICIAL SOURCE REFERENCES
--------------------------------------------------------------------------------

- ClickPost FY2026 India COD & Fraud Stats: https://www.clickpost.ai/blog/ecommerce-fraud-statistics-india
- Razorpay Built-In Fraud & Smart COD: https://razorpay.com/blog/built-in-payment-gateway-fraud-detection-india/
- Google Play Integrity API Overview: https://developer.android.com/google/play/integrity/overview
- gOGig Geo-Spoofing Detection India: https://www.gogig.in/blog/geo-spoofing-epidemic-mock-location-apps-india/
- Bureau ID GPS Spoofing Detection: https://bureau.id/resources/blog/detect-location-gps-spoofing
- Locus AI Proof of Delivery Verification: https://locus.sh/blogs/ai-proof-of-delivery-verification/
- Uber Fraud Detection Graph: https://www.uber.com/in/en/blog/fraud-detection/
- Uber Trip State Machine & Driver Lock: https://techscreen.app/articles/design-uber-ride-sharing-system-design-2026
- Porter Spot & Heavy Logistics FAQ: https://porter.in/spot-faq
- Schedule H, H1, X Drugs Compliance: https://www.psrcompliance.com/blog/schedule-h-h1-x-drugs-list-india
- WhatsLead Direct WhatsApp vs Justdial: https://www.whatslead.in/blog/indian-businesses-replacing-justdial-with-whatsapp-forms
- Reanimated Performance & Flags: https://docs.swmansion.com/react-native-reanimated/docs/guides/performance/
- FlashList v2 Usage: https://shopify.github.io/flash-list/docs/usage/
- Expo Image SDK: https://docs.expo.dev/versions/latest/sdk/image/
- Expo Haptics SDK: https://docs.expo.dev/versions/latest/sdk/haptics/
- Bottom Sheet v5 Keyboard Handling: https://gorhom.dev/react-native-bottom-sheet/keyboard-handling
- Google Play Feb 2027 Quality Policy: https://support.google.com/googleplay/android-developer/answer/19029379
- Google Play Health Apps Declaration: https://support.google.com/googleplay/android-developer/answer/14738291?hl=en
- Google SMS Retriever API: https://developers.google.com/identity/sms-retriever/overview
- OWASP API Security Top 10 (2023): https://api-security.owasp.org/editions/2023/en/0x11-t10/
- DPDP Rules 2025 Gazette: https://www.dpdpa.com/DPDP_Rules_2025_English_only.pdf
- TRAI SMS DLT Rules 2026: https://smsgatewayprovider.com/guides/trai-sms-rules.html
  \================================================================================

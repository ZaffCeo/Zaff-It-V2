# Social media placement — where the links go and why

**Status:** the places are built and shipped. The links are empty (`url: null`) on purpose.
**To turn them on:** edit one file — `apps/mobile/src/core/config/social.ts` — and nothing else.

---

## 1. Why it is built this way

The instruction was *"links baad me daal denge"*. That is the right order, but only if the **places**
exist first. Otherwise the day the accounts are made, somebody hardcodes an Instagram URL into the
welcome screen, somebody else hardcodes a different one into Account, and six months later one of them
is dead and nobody knows which.

So the architecture is: **places now, values later, one file in between.**

```
apps/mobile/src/core/config/social.ts     ← the only file you edit
        │
        ├── components/SocialFollowRow.tsx    footer + list variants
        └── components/BrandFooter.tsx        share button + maker line
                │
                ├── SplashAndOnboardingScreen   (welcome, guest-facing)
                └── AccountComplianceScreen     (Legal & Safety, signed-in)
```

**The contract:** a channel with `url: null` is **not rendered at all** — not greyed out, not disabled,
not "coming soon". Today all six are null, so the app ships with no social block and looks completely
normal. Fill in one URL and exactly one icon appears, everywhere, in the right style for its surface.

---

## 2. The three placements

### 2.1 Welcome screen — "FOLLOW ZAFF-IT"

**File:** `screens/customer/auth/SplashAndOnboardingScreen.tsx`
**Position:** between the `Get started` button and the `Makrana Pilot · ZaffMind Technology` line.

```
┌──────────────────────────────┐
│        [ Zaff-It hero ]      │
│                              │
│      English हिन्दी मारवाड़ी  │
│  ┌────────────────────────┐  │
│  │     Get started →      │  │
│  └────────────────────────┘  │
│                              │
│       FOLLOW ZAFF-IT         │  ← the row
│     ⓘ  ⓕ  ▶  ✕  in  ✆       │     44×44 each
│                              │
│  Makrana Pilot · ZaffMind    │
└──────────────────────────────┘
```

**Why here:** this is the **only screen a guest can see**. Whether they sign up or bounce, this is the
one moment they are paying attention and have not yet been asked for anything. It is the cheapest
place in the entire app to convert a browser into a follower.

**Why it is quiet:** it sits directly under the primary CTA. Large coloured social buttons there would
compete with `Get started`, and `Get started` is what the business actually needs. So: small
outlined 44×44 circles, a 9px letterspaced label, no colour beyond the brand. It reads as a footer,
not a call to action.

**Why not on the home screen:** the home screen is dense — banner, chips, categories, product rows.
The pixel audit already found it overflowing at 320px. Adding a social block there would cost a
product row on the median device.

### 2.2 Account → Legal & Safety — "Follow Zaff-It"

**File:** `screens/customer/account/AccountComplianceScreen.tsx`
**Position:** inside the `LEGAL & SAFETY` card, directly under **Data Safety**, above Delete Account.

```
LEGAL & SAFETY
  🛡 Only you can see your account · No profiling
  📄 Privacy Policy              ›
  📰 Terms of Service            ›
  🖥 Data Safety                 ›
  ────────────────────────────────
  ⓘ Instagram               @zaffit  ↗   ← the rows
  ⓕ Facebook                         ↗
  ▶ YouTube                          ↗
  ────────────────────────────────
  [ Delete Account ]
```

**Why here:** this is where a customer already goes to reach the company. Privacy Policy and Terms
sit here; "how do I contact you / where are you" is the same intent. Putting social in a footer the
customer has already scrolled past is the common mistake — by the time they want it, it is gone.

**Why the `list` variant:** everything around it is a full-width labelled row. An icon row here would
look like a mistake. So this variant uses the same geometry as `LinkRow` — icon tile, label, optional
`@handle`, chevron — and inherits the familiar tap rhythm.

### 2.3 Account footer — "Share Zaff-It"

**File:** `components/BrandFooter.tsx`, rendered at the bottom of the Account screen.

```
     ┌───────────────────────┐
     │  ⤴  Share Zaff-It     │
     └───────────────────────┘
   Makrana Pilot · ZaffMind Technology
```

**Why Share is separate from Follow:** they do different jobs and send people to different places.

| | Sends | Builds |
|---|---|---|
| **Follow** | the customer → your profile | an audience |
| **Share** | the customer's **friend** → the app | a customer |

A happy customer sharing the app is worth more than the same customer following an account, so Share
gets a primary-styled pill of its own rather than becoming a seventh icon where it would read as
"follow us on another network".

**Why not in the Invite screen:** `InviteScreen` already has a share sheet, but it shares a **referral
code** — a different action with a reward attached. Merging them would make it unclear whether
sharing earns coins. Two shares, two purposes, two places.

---

## 3. Turning it on — the actual steps

### Step 1 — open the file

`apps/mobile/src/core/config/social.ts`

### Step 2 — fill in what exists

```ts
export const SOCIAL_CHANNELS: SocialChannel[] = [
  { key: 'instagram', label: 'Instagram', icon: 'logo-instagram',
    url: 'https://instagram.com/zaffit', handle: '@zaffit' },   // ← fill
  { key: 'whatsapp',  label: 'WhatsApp',  icon: 'logo-whatsapp',
    url: null, handle: null },                                   // ← leave null
  ...
];
```

**Rules the test enforces** (`__tests__/social-links.test.ts`):

- the URL must start with `https://` — no `http:`, no bare `instagram.com/...`
- a null channel is filtered out by `liveSocialChannels()` before it reaches any screen
- a component may never map `SOCIAL_CHANNELS` directly — that is how the nulls escape
- the row must render `null` (nothing) when zero channels are live
- share must be guarded on `APP_SHARE_URL !== null`
- every icon keeps a 44×44 touch target

If any of those break, `npm test` fails with the reason. That is deliberate: this is exactly the kind
of file that gets half-filled at 11pm before a launch.

### Step 3 — the app share link (separate, and usually later)

```ts
export const APP_SHARE_URL: string | null = null;
// → 'https://play.google.com/store/apps/details?id=com.zafftechnology.zaffit.customer'
```

This only becomes true when the Play Store listing is public. Until then the Share pill does not
render — a share that sends a friend to a 404 is worse than no share button.

### Step 4 — verify

```bash
cd apps/mobile && npx tsc --noEmit -p .   # types
cd ../.. && npm test                       # 7 social rules
```

Optionally rebuild and look:
```bash
npm run build && npx serve apps/mobile/dist -l 8091 -s
# welcome screen → "FOLLOW ZAFF-IT" row appears with exactly the icons you filled in
```

---

## 4. Channel order, and why

```ts
instagram → whatsapp → facebook → youtube → x → linkedin
```

Ordered by what this market actually uses, not by what a Western SaaS template lists first:

| Channel | Why this position |
|---|---|
| **Instagram** | the default shopfront for a D2C brand in India |
| **WhatsApp** | where a Makrana customer actually asks a question — arguably #1, but it is a support channel, not a feed, so it is second |
| **Facebook** | still the discovery surface for the 30+ buyer |
| **YouTube** | product demos and unboxing |
| **X** | lowest value here; present so the row is complete |
| **LinkedIn** | hiring and B2B only — last on purpose |

**Delete rows you will never use.** A channel that stays `null` forever is a decision nobody made.
Six icons that are three-real is worse than three icons that all work.

---

## 5. What is deliberately NOT built

| Not built | Why |
|---|---|
| Floating "follow us" button | covers content on a 320px screen — the pixel audit already found six clipped elements there |
| Modal on app open | asking for a follow before the first order is a dark pattern; this pilot's whole argument is that it is not that kind of app |
| "Follow to unlock ₹20" | nothing in this codebase honours it — same category of lie as a fake ZaffID |
| Social login ("Sign in with Instagram") | ZaffID is a separate product; auth does not move for a marketing link |
| Icons inside the tab bar | the tab bar is the navigation; a dead-end link there costs a real tab |
| Social links in the merchant console | a shop owner is at work; the customer-facing brand voice is not the right register there |

---

## 6. Where each piece lives

```
apps/mobile/
├── src/core/config/social.ts              ← EDIT THIS (URLs, handles, share link)
├── src/components/SocialFollowRow.tsx     ← footer + list variants, filters nulls, 44×44
├── src/components/BrandFooter.tsx         ← Share pill + maker line
├── src/screens/customer/auth/SplashAndOnboardingScreen.tsx:177   ← footer placement
├── src/screens/customer/account/AccountComplianceScreen.tsx      ← list placement + BrandFooter
├── src/i18n/locales/{en,hi,hi-Latn,mwr}.ts                       ← shareAppLabel / shareAppA11y
└── __tests__/social-links.test.ts         ← the seven rules
```

---

## 7. Honest status

- **Built and verified:** both placements render correctly, the empty state renders nothing, filling
  one URL produces exactly one icon, and the pixel audit's 44×44 minimum is met.
- **Not built, because it cannot be:** the actual URLs. Those come from creating the accounts.
- **Verified by rendering, not by reading:** one Instagram URL was temporarily added, the app was
  rebuilt, and the welcome screen was screenshotted — the row appeared with a single icon and the
  correct accessibility label `"Follow Zaff-It on Instagram"`. Then the URL was removed and all seven
  rules re-passed.

When you have the handles, the change is one file and about 30 seconds — plus a rebuild, because the
web build is committed.

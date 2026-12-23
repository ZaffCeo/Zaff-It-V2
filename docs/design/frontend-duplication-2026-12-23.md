# Where the frontend repeats itself — measured, 2026-12-23

The question was "frontend me kuch repeat ho raha hai?". Method, so the numbers
can be re-run rather than argued with:

```bash
node scripts/dup-scan.mjs   # 6-line windows, comments + imports stripped, cross-file only
```

It found **782 cross-file duplicated blocks** of six normalised lines. Most are
not defects — `flexDirection: 'row'` is not a design decision. Four clusters are
real, and they are ordered by how much they cost when the next screen copies
them.

## 1. The screen shell — 9 screens, line for line

```tsx
<SafeAreaView style={[styles.safe, { backgroundColor: surface.background }]}>
```

Nine screens: `AdminVaultScreen`, `AdminZonesScreen`, `AccountComplianceScreen`,
`AddressBookScreen`, `CartCheckoutScreen`, `OrderTrackingScreen`,
`OrdersAndSupportScreen`, `RatingTipScreen`, `MerchantStoreScreen`. Each also
carries its own `safe: { flex: 1 }`. A `ScreenShell` taking `surface` would be one
line per screen and one place to change, but a shell is also where safe-area
handling, back-gesture insets and the keyboard-avoiding view live — so this is a
refactor with a real payoff, not a cosmetic one.

## 2. Loading / error / empty — 7 screens, and the component already exists

`loadState === 'error'` is hand-rolled inline in **7** screens, and a
`stateContainer` style is re-declared in **6** separate style files. Meanwhile
`components/EdgeStates.tsx` already exports five states — `NoInternetState`,
`UnserviceableState`, `EmptyCartPremium`, `NoResultsState`,
`PremiumEmptyState` — which is the pattern the rest of the app is supposed to use.

This is the same failure as the six Home heads: not a mistake anyone made once,
but seven people solving one problem a month apart. The fix is the one that
worked there — extract, adopt, then pin with a test that fails when a new
`stateContainer` appears.

**Done this round.** `shared/ui/ScreenState.tsx` exports `ScreenErrorState`
(title, body, retry, badge, optional back chip) and all seven screens render it.
It also closed a language bug nobody had filed: three of the seven bodies were
hardcoded English — a rider in Hindi read _"Could not reach dispatch server"_ —
so `rtRadarOfflineBody`, `miSyncFailedBody`, `rkKycUnavailableTitle`/`Body` and
`mdSyncErrorBadge` now exist in all four locales. Two tests pin it:
`screen-error-state.test.ts` fails if a `loadState === 'error'` branch stops
rendering the shared component, and `screen-error-state.rntl.test.tsx` proves
the component still prints, retries and honours the a11y label.

The same round finished the other two rungs. `ScreenSkeleton` (own file, because
the shimmer needs Reanimated and a failure screen should not pay for it) gives
all seven a moving skeleton instead of six flat greys. `ScreenEmptyState` draws
the empty case with the same layout as the failure case, so a screen's three
states look like one screen. Both are ratcheted in the same test file: a new
`loadState === 'loading'` or `if (loadState === 'empty')` branch that draws its
own block fails the suite. Net: 23 dead style keys deleted, unlabelled
pressables 73 -> 66, and six English-only bodies now exist in four locales.

## 3. Copy with two spellings — 74 duplicate values, 97 redundant keys

`i18n/locales/en.ts` holds **1555** keys. **74 English values appear under more
than one key**, which is 97 keys that could be one:

| Value              | Keys                                                                         |
| ------------------ | ---------------------------------------------------------------------------- |
| `Try again`        | `retryBtn`, `crashRetry`, `payTryAgain`, `emptyCatalogueCta` (+2 more)       |
| `Other`            | `retReasonOther`, `stCatOther`, `svcCatOther`, `rdShortfallOther`, `maOther` |
| `Cash on delivery` | `trustCod`, `codTitle`, `mdCashOnDelivery`, `killSwitchCodTitle`             |
| `Close`            | `closeLabel`, `woClose`, `ccaClose`, `reuseClose`                            |
| `Sign out`         | `logoutBtn`, `lsSignOut`, `raSignOut`, `raA11ySignOut`                       |

Some of this is legitimate: an accessibility label and a visible button often
carry the same word but must diverge in Hindi. The rule worth keeping is the one
the repo already uses for tokens: **one string, one key, unless the two have a
reason to change separately** — and the reason goes in a comment.

## 4. Section heads — was six, is one, and this round finished it

`SectionHead` unified the Home rails earlier (`17/800` title, `13/600` subtitle,
28 dp disc, one heading role). `ZaffyPicksRail` was the last rail still drawing
its own: a `15/700` title, an `11` subtitle and a `12/600` See-all — three sizes
that exist nowhere else in the app.

This round it moved onto `SectionHead` (which gained a `padHorizontal` prop,
because a head inside a card body already has the page gutter applied), and its
two private styles were deleted. That is the whole change: 20 lines removed, one
ladder instead of two.

## What is _not_ duplication

- `ProductCard.tsx` (682 lines) and `CompactProductCard.tsx` (200) are two
  geometries — grid and horizontal rail — not two copies. Merging them would put
  a rail's height rules into a grid.
- `TIER_ACCENTS.kwick` and `TIER_ACCENTS['same-day']` are deliberately different
  colours: two tiers tinted the same read as one tier with a heading.
- The `flexDirection: 'row'` clusters are idioms. A `row` style in tokens would
  save nothing and hide the layout.

## Order of work, from the numbers

1. `ScreenState` from `EdgeStates` + adopt in the 7 screens, then delete the 6
   `stateContainer` copies (biggest single win, and it deletes code).
2. `ScreenShell` for the 9 safe-area screens.
3. Collapse the 97 redundant i18n keys, keeping a11y pairs separate.

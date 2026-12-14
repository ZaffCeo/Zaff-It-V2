# Design docs — index

Read this first, then the one file you need. Nothing here is aspirational: each
file either states a measured number or explicitly says what it could not verify.

| file | what it answers | status |
|---|---|---|
| `colour-research.md` | what the references actually do — 99 screens pixel-measured, 12 primary sources read | shipped |
| `colour-audit.md` | our own system against the six standard colour rules, rule by rule, with the number that decided each | current |
| `premium-ui-spec.md` | the premium layer: budgets, shadows, spacing, what is blocked on the founder | current |
| `motion.md` | the motion contract: durations, springs, 14 recipes, what must never loop | shipped |
| `checkout.md` | delivery charges, the fee table, and why it is a table | shipped |
| `delivery-fees.md` | the three fee implementations, which one charges, and the ₹15–₹50 gap between promise and till | current, founder-blocked |
| `rewards.md` | Z-Coins as the only reward currency, the 10-paise rate, and what the rule found in shipped screens | shipped |
| `referral.md` | both halves of the invite loop, and the referee entry that did not exist | shipped |
| `rider-earnings.md` | the rider payout screen, the COD deposit rule, and the tab that pointed at the wrong screen | shipped |
| `app-lock.md` | the lock's design and gate | shipped |
| `dribbble-references.md` | the reference folder in Drive, the Ziply palette, and what we took from each shot | current |
| `palette-board.html` | the five candidate palettes, rendered as a board | generated |
| `figma/zaff-design-tokens.json` | importable tokens for Figma | generated |
| `drive-screen-map.csv`, `drive-screen-inventory.md` | the 99 reference screens and where they live | reference |

## Regenerate, do not hand-edit

```
npm run palette:board     # palette-board.html
npm run design:export     # figma/zaff-design-tokens.json + spec board
```

## The rules that are enforced by tests, not by memory

If a rule matters, it has a test that fails when the rule is broken. This is the
whole point of the ratchets — a document is read once, a test runs on every push.

- `apps/mobile/__tests__/design-scale-ratchet.test.ts` — type sizes, radii, raw brand literals only go down
- `apps/mobile/__tests__/palette-registry.test.ts` — every palette's contrast and dock metal
- `apps/mobile/__tests__/dark-ramp.test.ts` — the dark ramp's brand foreground per palette
- `apps/mobile/__tests__/delivery-goal.test.ts` — the fee table, both sides of every boundary, and one meter everywhere
- `apps/mobile/__tests__/delivery-fee-parity.test.ts` — that table against migration 124's SQL, and the legacy
  distance slabs that still charge
- `apps/mobile/__tests__/rider-earnings.test.ts` — payout parsing, the COD deposit rule, owed vs overdue
- `apps/mobile/__tests__/staff-routes.test.ts` — declared tab routes == mounted routes == dock visuals
- `apps/mobile/__tests__/referral-code.test.ts` — code normalisation, server exception mapping, and that the
  invite screen calls the RPC that makes a referral real
- `apps/mobile/__tests__/wallet-perk-values.test.ts`, `wallet-copy-truth.test.ts` — a perk's rupee label is what
  its coins buy, and the wallet copy against the expiry/spend rules in SQL
- `apps/mobile/__tests__/motion-contract.test.ts` — durations, ceilings, driver choice

## Money the customer can see

`128_wallet_expiry_visibility.sql` + `features/customer/walletExpiry.ts` — coins
expire after 90 days (180 for refunds) and the wallet used to say nothing about it.
`get_z_coin_summary()` now returns a 7-day and a 30-day window plus the soonest
expiry; `expiryNotice()` decides which window wins (the 30-day one *contains* the
7-day one, so showing both would double-count coins); `CoinsExpiryCard` shows the
sentence on the wallet screen. Silence is the answer for a summary without those
fields, so an older server cannot produce a fabricated warning.

## Ops levers

`docs/FEATURE_FLAGS.md` — the kill switch end to end: the table, the client read,
the COD gate in checkout, the `orders` trigger that enforces it, the admin
endpoint that flips one, and the audit row every flip writes.

## Open, and waiting on a human

- Delivery fees: apply migration 124 in production, then port the wallet/coupon/Pro branches into
  `place_order` (or make `create_checkout_order` call `delivery_fee_for_cart()`), then repoint the
  checkout screen. Until then the meter promises the founder's ladder and the till charges distance
  slabs — see `delivery-fees.md`.

- Palette hex sign-off (`ACTIVE_PALETTE_ID` in `packages/shared/src/palette.ts`)
- 360dp screenshots — Home, ProductCard, bill summary — no renderer exists in CI, so no
  visual claim in these docs has been seen
- Vector logo, font files + licence, photographs for the 9 fresh items

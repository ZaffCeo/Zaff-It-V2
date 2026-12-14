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
- `apps/mobile/__tests__/motion-contract.test.ts` — durations, ceilings, driver choice

## Open, and waiting on a human

- Palette hex sign-off (`ACTIVE_PALETTE_ID` in `packages/shared/src/palette.ts`)
- 360dp screenshots — Home, ProductCard, bill summary — no renderer exists in CI, so no
  visual claim in these docs has been seen
- Vector logo, font files + licence, photographs for the 9 fresh items

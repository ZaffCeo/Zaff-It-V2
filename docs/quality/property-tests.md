# Property tests — the cases nobody thought of

Examples prove a case works. Properties prove a rule cannot be broken by a case nobody
imagined. `fast-check` generates those cases and shrinks a failure to its smallest form.

## What exists now

`apps/mobile/__tests__/multi-store-plan.properties.test.ts` — 9 properties, 200 generated
baskets each, over the fulfilment planner (`features/cart/logic/multiStorePlan.ts`).

| Property                                         | The promise it protects                                             |
| ------------------------------------------------ | ------------------------------------------------------------------- |
| Nothing lost, nothing invented                   | every basket line is either in a leg or has a caveat                |
| Subtotals add up                                 | each leg owns only its own lines; the plan total is the sum of legs |
| One trip pays one fee, a split pays each         | fee matches the mode, never negative                                |
| Pickup order is a permutation in packing order   | a rider is never sent to a slower shop first                        |
| A single-rider plan is genuinely one route       | ≤ 3 pickups and ≤ 3 km spread                                       |
| Same basket, same plan, whatever the array order | no flicker between renders                                          |
| Identical shops still order deterministically    | tie-break reaches the store id                                      |
| An ETA is never invented                         | `etaMinutes` is absent — the founder's rule, as a test              |
| An empty basket never claims a route             | `mode: 'empty'`, fee zero                                           |

## The two bugs it found on its first run

1. **Caveat order was input-dependent.** Caveats were collected while walking a `Map`
   built from the basket, so the "Kirana is closed" list reordered itself when the cart
   was re-read from storage.
2. **Two shops with the same name and prep time planned differently** depending on which
   arrived first — the sort had no final tie-break.

Both are fixed in the planner (`sortCaveats`, tie-break on `storeId`). Neither was
reachable by the example tests, and neither would have shown up in code review.

## Running

```bash
node --test apps/mobile/__tests__/multi-store-plan.properties.test.ts
npm run test:node     # 1037 tests, property tests included
```

## Where properties belong next

- **money**: every split (subtotal + fee − discount − wallet) must equal the amount
  charged, for any prices and any rounding path
- **coin ↔ paise**: converting up and back must be lossless or the loss must be bounded
- **substitution**: an approved swap never changes the total without telling the customer
- **feed cursor**: pagination must return every item exactly once for any page size

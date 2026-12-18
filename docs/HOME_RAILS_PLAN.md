# Named rails — what we can ship truthfully, and what we cannot

Audited 2026-11-26 against `main` @ `f46985a`. Written after reading
`features/home/feedPlan.ts`, `hooks/useHomeRails.ts` and `catalogueLoader.ts`.

## What already exists

The home feed is **not** a flat list waiting for named rails. `feedPlan.ts` already
interleaves four slot styles through the infinite feed — `deals`, `grid`,
`compact`, `collection`, plus `featured` — with:

- `Deals` only when at least `DEALS_MIN_DISCOUNTED` (2) of the next
  `DEALS_SCAN` (8) products carry a **real** MRP above the selling price;
- `GRID_COLUMNS = 3`, `DEALS_SIZE = 3`, `COLLECTION_SIZE = 4`;
- an end card that never claims the feed ended while `hasMore` is true.

That is the same idea as the category leader's rails, expressed as slots inside one scroll —
which is the architecture the founder's brief asks for. A rail that repeats a
filter of the row above it would be duplication, not discovery.

## Rails: honest vs. dishonest

| Brief's rail        | Data needed                                     | Verdict                                 |
| ------------------- | ----------------------------------------------- | --------------------------------------- |
| Under ₹99           | `selling_price_paise` — **present**             | **ship**                                |
| Deals for You       | `mrp_paise > selling_price_paise` — **present** | **already shipped** as the `deals` slot |
| Fresh Picks         | `category_name` — present                       | already shipped as the fresh rail       |
| Daily Essentials    | `category_name` in the staples set — present    | **ship**                                |
| New Arrivals        | `created_at` on the catalogue row — **absent**  | needs a loader field                    |
| Best Sellers        | `units_sold` / order-count signal — **absent**  | needs a server aggregate                |
| Trending Near You   | zone-level recent-order counts — **absent**     | needs a server aggregate                |
| Recommended for You | a ranking signal — **absent**                   | needs the above first                   |

The three that are missing are missing for the same reason: **there is no sales
signal in the payload.** A "Best Sellers" rail built from the order the RPC happens
to return is a lie with a label on it, and the founder has rejected invented data
before (ETAs from prep time). So they wait for:

1. `get_store_catalogue` (or a new `home_rails` RPC) returning
   `units_sold_last_30d` per product, and
2. `zone_trending(zone_id)` returning product ids by recent order count.

Both are small SQL additions and both are testable in the SQL tamper suites.

## What ships first

`under99` and `dailyEssentials` are pure filters over products the screen has
**already loaded** — no new query, no new pagination, no bundle cost beyond the
function:

```ts
under99(products); // selling_price_paise < 9900, cheapest first, in stock
dailyEssentials(products); // staples categories, in-stock, catalogue order
```

They land next to the existing slot planner as two builder functions with node
tests, and the header wires them only after the line/copy budgets are raised in
the same commit (HomeHeader is at zero slack; that is deliberate).

## Sizing, recorded with the banner fix

Banner artwork is now 349dp at a 385dp viewport and 324dp at 360dp — 18dp each
side (16 gutter + 2 border), measured in Chromium against the committed export.
Every rail must sit on that same 16dp gutter; `SPACING.screenPadding` is the only
value allowed, and any rail that pads itself differently is a bug.

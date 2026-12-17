# Home rails — which of the ten, and where

Decision doc for the 10 reference racks, 2026-11-26. Every "yes" below names the tab it
lives on; the Home screen gets **four** racks, not ten, because a grocery home page
whose first screen is eight shelves is a page nobody scrolls to the end of.

## Verdict

| # | Rack | Where | Why |
| --- | --- | --- | --- |
| 1 | Morning Essentials | **Home, first** | The one rail that answers "why did I open this at 7am". Tall card, weight pill, inline ADD — three facts, no tap into detail. |
| 5 | 1-Tap Reorder | **Home, second** | 70 % of quick-commerce orders are reorders (productgrowth.in). Cheapest conversion on the screen: the basket already exists. |
| 10 | Zaffy Picks | **Home, third** | One mascot-anchored rail is brand; two would be wallpaper. Amber border does the work a whole banner would. |
| 4 | Flash Deal countdown | **Offers tab** | Highest-converting rack we have, and the one that fatigues fastest. On Home it trains customers to ignore amber. On Offers it is the reason to go there. |
| 7 | Variant toggle (250 g / 500 g) | **Categories / PDP-adjacent** | Correct and cheap — but only once a category has real pack variants. Today 462 SKUs, few variants: on Home it would show one option and lie. |
| 9 | Mandi arch rack | **Mandi tab** | Local, seasonal, marble-arch — genuinely Makrana. It is also a *place*, and a place belongs on its tab. |
| 2 | Asymmetric bento | skipped | Beautiful, and it hard-codes a layout decision per screen width. Retina-fine at 390 dp, broken at 320 dp, and we cannot test every phone in Makrana. |
| 3 | 3D marble shelf | skipped | Drop shadows + cutouts = per-card image work for 462 SKUs we do not have photographs of. It would ship as 462 grey rectangles. |
| 6 | Story rings + 3-col grid | skipped | The grid is already there; rings above it compete with search, which is the fastest path on the screen. |
| 8 | Combo bundle | **later** | Needs bundle pricing the merchant sets. Until `store_products` has combos, the badge would be invented — not allowed. |

## Order on Home, and why

1. **Morning Essentials** — time-sensitive, first.
2. **1-Tap Reorder** — fastest path to a cart.
3. **Zaffy Picks** — brand, once.
4. **Three-up grid rows** (existing) — the long tail.

Rationale: intent → repeat → discovery → browse. Banners and stories would push the
first product below the fold on a 640 dp screen.

## Non-negotiables applied

- ETA string is `25–30 min` everywhere; no 9/10/11-minute placeholders anywhere in rails.
- `tabular-nums` on every `₹` and on the countdown (Offers rack only).
- 44×44 dp minimum on ADD, stepper and the reorder bar.
- 132/8 geometry (card/gap) with `snapToInterval = 132 + 8` — landed in `31def111`.
- One depth cue per card: border **or** shadow, never both.
- Add/step state comes from the existing cart hook; no rack keeps its own cart.

## Not in this round

Code for #4, #7 and #9 lands after Home's four are done, because each carries copy that
must exist in **four locales** (en / hi / mwr / hi-Latn) before it can merge — inventing
Devanagari or Marwari strings to hit a deadline is how a Hindi UI ends up worse than an
English one.

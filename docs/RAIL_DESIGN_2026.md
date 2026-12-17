# Product rails — the 2026 spec we are designing to

Researched 2026-11-26 against current design guidance
([setproduct](https://www.setproduct.com/blog/card-ui-design), published 25 Nov 2026;
[ogBlocks](https://ogblocks.dev/blog/stacked-cards-ui), 11 Oct 2026;
[ToolForte](https://toolforte.com/blog/css-scroll-snap-carousel-guide), 15 Aug 2026).
Numbers below are theirs, not invented taste.

## The rules that matter (and why)

| Rule | Value | Reason |
| --- | --- | --- |
| Peek | next card **15–20 %** visible | A rail that shows nothing more looks finished. This is the only affordance a phone user gets. |
| Snap | `snapToInterval = cardW + gap`, `decelerationRate="fast"` | Motion must *end* on a card, not between two. Native momentum beats any JS drag layer. |
| Edge padding | `contentContainerStyle` inset = screen gutter, `snapToAlignment="start"` | First card flush with the heading, last card still reachable. |
| Card width | fixed per rail, 280 px class / ~150 px for quick-commerce | Below ~280 (or ~150 for compact) a card breaks; above 400 it looks empty. |
| Radius | 16 for card, 12 for inner media | Premium reads as *soft*, not as a box. |
| Elevation | one soft shadow, no border **and** shadow together | Two depth cues cancel out. |
| Image box | fixed w×h, `recyclingKey`, `cachePolicy="memory-disk"` | Prevents layout shift; shift is the loudest "cheap" signal. |
| Animate | transform/opacity only, never `width`/`height`/`box-shadow` | Shadow animation re-rasterises every card — 60 fps dies there. |
| Hierarchy | price is the largest number, unit label under it, brand smallest | In grocery the price is the decision, not the name. |

## Applied to us

Our tokens (`homeStyles.ts`): rail card **152 px** wide, 4:5 media, gutter 16, gap 12.
That is inside the "compact" band, so peek works out to ~90 px of the next card — a lot
of affordance, which is right for a 6-item quick-commerce rail.

To change, per rail: `HomeRows.tsx` (container), `BuyAgainRail.tsx`,
`MorningEssentialsRail.tsx`, `CompactProductCard.tsx`, plus `homeStyles.ts` tokens.
`ProductCard.tsx` stays the grid card — a rail card and a grid card should not be the
same component, they have different jobs.

## Not doing

Autoplay, dots/indicators, arrow buttons, scale-on-focus. All four turn a shelf into a
carousel, and a carousel in a grocery app is decoration that costs a tap. The rail's job
is to be scrolled with a thumb.

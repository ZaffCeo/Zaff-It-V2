# UI references — the Dribbble set, and what we take from each

Drive folder: **[UI References — Grocery & Quick-commerce (2026)](https://drive.google.com/drive/folders/1kqUgNjOXKK9mvUZSP7I4vB7pt-UPpbst)**
(17 files, inside `Zaff-It`).

These are **other people's work — reference, not specification.** Nothing here is
copied; the point is to extract the _pattern_ and rebuild it on our tokens
(`premium.ts`, `motion.ts`, the palette registry) so it survives a re-theme and
reads as Zaff-It.

## The shot you sent: Ziply (iCoderz), Dribbble #27933349

> Honest gap: the sandbox has no route to `cdn.dribbble.com`, so the hero
> **image bytes** of this exact shot are not in the folder. The shot's _page_
> was fetched, which is where the palette below and the description come from —
> measured values, not guesses. The 17 files that did arrive are the nearest
> retrievable shots plus the studio's profile. If you want the hero itself in
> Drive, download it from the link above and drop it in; everything else is set
> up to receive it.

[dribbble.com/shots/27933349](https://dribbble.com/shots/27933349-Ziply-Grocery-Delivery-App-Design)

Dribbble publishes the shot's palette, so we measured it rather than guessed:

| swatch                                        | role in their design                                         |
| --------------------------------------------- | ------------------------------------------------------------ |
| `#E5E4E3`                                     | canvas — a warm grey, not white                              |
| `#040503`                                     | ink — near-black, never `#000`                               |
| `#CDBEAA`                                     | sand — cards and section fills                               |
| `#F41903`                                     | accent — vivid red-orange, CTAs and prices                   |
| `#E3A38F` · `#C6502C` · `#C1935D` · `#544435` | salmon, terracotta, ochre, brown — the produce/earthy family |

What that tells us, measured against our own rules:

- **Their accent is fill-only.** `#F41903` is **3.32:1** on their canvas and
  white on it is **4.21:1** — both under AA for body text. So their red works as
  a button and a badge, not as a link. Our kesari `#B45309` is 4.65:1 on ours and
  can be both. We should not trade that away for vividness.
- **Their accent is a different family from ours** — ΔE 13.0, comfortably apart,
  which is the point: warm-earth is the aesthetic, not the exact hue.
- **The warm-grey canvas is the lesson.** `#E5E4E3` is a _grey_, and it still
  reads warm because everything on it is sand and terracotta. That is the same
  finding our 99-screen measurement gave (50.45% near-white), arriving from a
  different direction: the canvas can be quiet as long as the accents are warm.
- **Layout we are taking:** a full-bleed promo hero with one message, category
  chips directly under a rounded search pill, a two-column product grid where
  the photograph is the tile, and a single accent used for _price + add_ and
  nothing else.

## What arrived in the folder

| file                                   | source                                                                                            | what we take                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `dribbble-01-grocery-delivery-ui.jpg`  | [shot 17726317](https://dribbble.com/shots/17726317-Grocery-Delivery-App-UI-Design)               | product-card density, price/MRP pairing                  |
| `dribbble-02-grocery-delivery-ui.jpg`  | [shot 11949255](https://dribbble.com/shots/11949255-Grocery-Delivery-App-UI)                      | category grid rhythm                                     |
| `dribbble-03-food-delivery-ui.jpg`     | [shot 5310802](https://dribbble.com/shots/5310802-Food-Delivery-App-UI-UX-Design)                 | cart summary layout                                      |
| `dribbble-04-grocery-app-tag.png`      | [grocery tag](https://dribbble.com/tags/grocery_app_ui)                                           | hero banner proportion                                   |
| `dribbble-05-quick-commerce-app.webp`  | [quick-commerce tag](https://dribbble.com/tags/quick-commerce)                                    | tight 2-col grid, minimal chrome                         |
| `dribbble-08-product-details-cart.jpg` | [shot 7643736](https://dribbble.com/shots/7643736-Grocery-App-Product-Details-and-Cart-Screen-UI) | PDP → cart continuity                                    |
| `ref-06-quick-commerce-ui-kit.jpg`     | DeliGroc kit (GraphicRiver)                                                                       | 3-app consistency across roles                           |
| `ref-07-grocery-app-ux.png`            | cieden.com case study                                                                             | onboarding/discovery flow shapes                         |
| `ref-09-grocery-store-ui-kit.jpg`      | UI kit (Pinterest)                                                                                | tile proportions at 3 columns                            |
| `ref-10-free-shipping-bar.jpg`         | free-shipping bar, cart page                                                                      | **the meter, unlocked state**                            |
| `ref-11-cart-drawer-tiers.jpg`         | cart drawer, tiered rewards                                                                       | **two-tier thresholds (₹199/₹299)**                      |
| `ref-12-free-shipping-mobile.jpg`      | mobile shipping bar                                                                               | compact one-line variant                                 |
| `ref-13-cart-progress-bar.jpg`         | CartProgress                                                                                      | progress track proportions                               |
| `ref-14-free-shipping-styles.jpg`      | six bar styles                                                                                    | which styles _not_ to use (stripes, emoji)               |
| `ref-15-food-delivery-app-icoderz.jpg` | [shot 20281230](https://dribbble.com/shots/20281230-Food-Delivery-App)                            | same studio's palette discipline on a dark ground        |
| `ref-16-food-delivery-dashboard.png`   | [shot 25251322](https://dribbble.com/shots/25251322-Food-Delivery-Dashboard-Design)               | merchant/admin density — useful for our merchant screens |
| `ref-17-icoderz-profile-page.webp`     | [iCoderz profile](https://dribbble.com/icoderzsolutions?page=4)                                   | index into the sibling shots worth pulling next          |

## Item 1 — shipped this turn: the free-delivery meter

Built from `ref-10`…`ref-14`, and from our own two-tier rule.

- `packages/shared/src/pricing/deliveryGoal.ts` — a value object: fee now, next
  threshold, amount left, savings, progress, tier. Thresholds come from
  `DELIVERY_RULE`, never from a literal.
- `apps/mobile/src/features/cart/components/FreeDeliveryMeter.tsx` — the card.
  The amount left is the loudest element; the bar is a fill; the unlocked state
  is a different colour, not just a full bar. It animates with `scaleX` on the
  UI thread (a `width` animation would drop frames) and uses the `goal` recipe —
  it never bounces until it is full.
- Wired into `CartCheckoutScreen` in place of the old `FreeDeliveryProgressBar`,
  whose threshold was `subtotal + deliveryFee` — a goal that moved whenever the
  fee did. The old component stays exported for any other caller; nothing else
  was removed.
- `apps/mobile/__tests__/delivery-goal.test.ts` — 6 checks, both sides of ₹199
  and ₹299, empty cart, nonsense input, and **progress monotonicity**.

That last test found a real bug in the first version: measuring progress against
the _next_ threshold made the bar snap from 99% back to 67% the moment a
customer crossed ₹199. The bar now measures against the final threshold and only
grows.

## Item 2 — shipped: one meter everywhere

Item 1 measured the cart. This one removes the second, contradicting copy on the
home basket sheet.

`CustomerHomeScreen` computed

```
zone.freeDeliveryThresholdPaise - totals.subtotalPaise
```

while the bill was charged from `DELIVERY_RULE`. Those are allowed to differ —
the zone threshold is configurable — so the sheet could promise "₹120 more for
free delivery" at a number the cart would never honour. Exactly the class of
disagreement that ends in a doorstep argument.

- Home now reads `deliveryGoal(totals.subtotalPaise).remainingPaise`.
- `CartPreviewSheet` gains the **compact** variant from `ref-12`: a 4 px track
  under the subtitle, static width (the sheet already slides in; a second
  animation inside a moving surface reads as lag).
- Two source ratchets in `delivery-goal.test.ts`: no screen may subtract a zone
  threshold to promise free delivery, and both nagging surfaces must read the
  same value object.

## Item 3 — shipped: the dock's motion, and its surface

The bottom dock was already the right _shape_ (floating, notched, 12dp gutters,
62dp raised disc) but three things about it were wrong when measured against the
reference set and against our own motion contract.

**What the references do that ours did not.** Every quick-commerce dock in the
folder animates the _selection_, not the _tab_: the highlighted pill arrives with
a small overshoot and, when it moves, it moves _along_ the row. Ours cross-faded
a second pill in place, so a tab switch read as two unrelated states blinking —
the cheapest possible transition, and it showed.

- `apps/mobile/src/core/navigation/components/TabBarItem.tsx` — the capsule now
  enters on `MOTION.springSnappy` (scale 0.86 → 1, ~200ms, visible overshoot) and
  slides 10dp in from the side the selection came from (`enterFrom`, computed in
  `CustomerDock` from the previous route index). Leaving is a 120ms fade on the
  `fast` rung, so the old pill is gone before the new one lands and the two read
  as one moving selection.
- Press feedback deepened from 0.96 on a 120ms ramp to 0.94 on a spring: the
  shallower scale was imperceptible under a thumb, which is why tabs were being
  double-tapped.
- Glyphs 20 → 22dp (compact 19 → 20). The label stays at 11pt — that is
  `TYPE_FLOOR`, so the icon carries the weight instead of the type.

**Two layout bugs the mock found.** The selection dot reserved 10dp at the bottom
of every item, which pushed the block up 5dp and left the active capsule 4dp from
the bar's top edge while inactive glyphs had air above them; the dot is now
absolute and costs no vertical budget. And `PEARL_TOP`/`PEARL_BOTTOM` were _both_
white, so the "pearlescent" gradient was a no-op — a flat white slab with a sand
hairline, i.e. exactly the white layer the founder rejected twice. The fall is
back to `#FFFDF8 → #FAF3E6`.

**Where this is enforced.** `apps/mobile/__tests__/dock-motion.test.ts` — seven
source assertions (spring in / fade out, the direction prop, the 0.94 press, a
reduce-motion branch per animated value, the absolute dot, 22dp glyphs, and two
_different_ pearl stops). A screenshot counter is in
`docs/design/shots/round15/dock-360.png`; it is a token-accurate HTML mock, not
the app, because the sandbox cannot sign in to render the real dock.

## Backlog — the next items, in the order they pay off

1. ~~Empty cart that sells~~ — already exists (`EmptyCartPremium` +
   `ReorderRail`); it needs polish, not invention. Moved to the polish list.
2. **Category tiles with count badges** (`dribbble-05`, `ref-09`).
3. **PDP → cart continuity** (`dribbble-08`): the photo travels, the sheet does
   not slide over the whole screen.
4. **Hero promo with one message** (`dribbble-04`, Ziply): our hero currently
   carries three.
5. **Compact meter variant** (`ref-12`) for the sticky basket bar.

Every one of these ships with the same rule as above: numbers from the fee
table, colours from the palette registry, motion from the contract, and a test
for the arithmetic that touches money.

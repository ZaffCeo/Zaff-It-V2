# Motion — a contract, not a garnish

Reference: [60fps.design](https://60fps.design) (the founder's pointer). Its
vocabulary is the one this file uses, because it is the vocabulary designers
already agree on:

- **gestures** — `tap · hold · swipe · pull · drag · scroll · flip`
- **patterns** — `shared-element · success-state · error-state · empty · loading · goal · reward · card-stack · quick-actions · timer · streak`
- **effects** — `bounce · blur · colour`

Their grocery / quick-commerce shots are the same moves our flows need:
The instant-grocery rival's *curve-swipe* tab bar, *"order placed → welcome"*, a bottom
sheet whose logo flips variant, a Cash App card locking under a hold, a Plasma
button whose colour — not motion — carries the error.

Code: `packages/shared/src/motion.ts`, exported through `@zaff-it/shared/tokens`.
Tests: `apps/mobile/__tests__/motion-contract.test.ts` (9 checks).

---

## 1. The two laws

1. **60 fps is a budget, not a compliment.** A frame is **16.7 ms** (8.3 ms on a
   120 Hz phone). Only `opacity` and `transform` can run on the UI thread;
   width, height, `top` and padding are JavaScript and *will* drop frames on a
   ₹8,000 Android — which is the phone most of our customers hold.
2. **Motion explains; it does not perform.** A transition earns its time only if
   it answers *what changed, and where did it come from*. A 900 ms entrance on a
   grocery list answers nothing and costs a second of the customer's life thirty
   times a day.

`FRAME.safeProperties = ['opacity', 'transform']`. Everything else is a
celebration of our own cleverness at the customer's expense.

---

## 2. The ladder

| token | ms | for |
|---|---|---|
| `tap` | 90 | press feedback — must land before the finger lifts |
| `micro` | 140 | a value changed: quantity, chip, toggle |
| `base` | 200 | a small surface appeared: toast, inline error, badge |
| `sheet` | 260 | a sheet or modal moved |
| `page` | 300 | one screen replaced another |
| `ceiling` | **400** | past this a transition is a *wait*, not an explanation |
| `celebrate` | 420 | order placed, Z-Coins — allowed past the ceiling, must be skippable |

Curves (`EASING`): `standard` `[0.2, 0, 0, 1]`, `decelerate` `[0.05, 0.7, 0.1, 1]`
for entering, `accelerate` for leaving only, `sheet` `[0.32, 0.72, 0, 1]` (near
linear at the start so the surface looks attached to the finger).

Springs (`SPRING`): `press`, `settle`, `sheet`, `pop`, `fly`. **Anything a finger
touches uses a spring** — a duration animation cannot be interrupted gracefully,
and a sheet that cannot be caught mid-dismiss feels broken the first time a thumb
changes its mind.

---

## 3. The fourteen interactions

| recipe | gesture | feel | ms | where it is used |
|---|---|---|---|---|
| `add-to-cart` | tap | `pop` spring → thumbnail flies to the basket | 140 | product tile, PDP |
| `quantity` | tap | `press`; digits never animate | 140 | stepper |
| `sheet` | drag | `sheet` spring, follows the finger | 260 | PDP, cart preview, filters |
| `page` | swipe | decelerate, direction tells the story | 300 | navigation |
| `success` | tap | staged `pop`, skippable | 420 | order placed (004) |
| `error` | tap | fades beside the thing that failed, **never shakes** | 200 | payment fail (028/051), 049 |
| `empty` | tap | one fade, then waits | 200 | cart, orders, search (to build) |
| `loading` | scroll | skeleton shimmer, 1200 ms, stops on data | 1200 | rails, lists |
| `goal` | tap | meter fills; celebrates only when full | 200 | free-delivery ₹199/₹299 meter |
| `reward` | tap | `pop` — coins landing | 420 | Z-Coins (072/078) |
| `shared-element` | tap | photo travels tile → detail | 200 | grid → PDP |
| `pull-refresh` | pull | tracks the finger, springs on release | 140 | home, orders |
| `swipe-delete` | swipe | row collapses in place + undo toast | 200 | cart line |
| `toast` | tap | receipt, 200 ms in, leaves early | 200 | every write |

Every recipe carries a `because` sentence in the code — if a reviewer disagrees
with the reason, the recipe changes; that is the point of writing it down.

---

## 4. Reduce motion

The OS setting is not a preference to out-vote. `underReducedMotion(pattern)`:

- **fade** — keep the meaning, drop the travel (opacity only, ≤ `micro`).
  Applies to: sheets, pages, add-to-cart, empty, error, goal, shared-element, pull, toast.
- **none** — the state changes instantly. Applies to: quantity, swipe-delete.
- **instant** — show the end state, skip the show. Applies to: `success`, `reward`.

---

## 5. What the app does today (measured)

| check | result |
|---|---|
| `useNativeDriver: false` anywhere in `apps/mobile/src` | **0** |
| `Animated.timing` calls without a driver | **0** |
| animations > 400 ms outside a celebration or loading loop | **9** (frozen as a baseline) |
| `LayoutAnimation` (JS layout animation) | 0 |
| files using `react-native-reanimated` (4.7.1 is installed) | 2 |

So the app is *technically* clean — it already animates on the UI thread. What it
lacks is **vocabulary**: 48 native-driver animations and 15 different literal
durations mean ten people each invented their own feel. The contract above is the
fix, and the test keeps the frame budget from regressing.

---

## 6. Next three moves

1. **Sheet spring migration.** Any sheet still opened with a 260 ms timing gets
   `SPRING.sheet`. This is the single most-felt change: drag-to-dismiss starts
   tracking instead of restarting.
2. **Free-delivery meter (`goal`).** ₹30 / ₹15 / free at ₹199 / ₹299 is already
   correct in `deliveryFee`; the *message* that the customer is ₹40 away is worth
   more than the fee itself. It fills, never bounces until full.
3. **Error states stop shaking.** Our payment-failure copy is good; the motion
   around it should be a 200 ms fade beside the CTA, colour carrying the state —
   the Plasma-button lesson.

Screenshot rule still applies: motion is the one thing a still frame cannot
prove, so a PR that changes a recipe ships a 3-second screen recording at 360 dp,
not a screenshot.

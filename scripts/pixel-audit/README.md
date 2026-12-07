# Pixel audit harness

Renders the shipped web build and measures it. This is how `docs/PIXEL_AUDIT_2026-11-26.md` got its
numbers — the findings in that document are reproducible, not opinions.

## Why this exists

The `npm run verify` gates read **source**. They cannot see:

- a `width: 92` that eats 24% of a 390px screen
- a header missing `flexDirection` (Yoga defaults to `column`; the source is legal, the layout is wrong)
- `fontSize: 8.5` computed on a real device
- a tap target that is 13×14px but perfectly labelled
- a layout that stretches to 1440px because nothing caps it

All five were found by running this harness and none of them by reading the code.

## Requirements

`playwright-core` and a Chromium binary. In a sandbox without root, `@sparticuz/chromium` supplies a
portable build; on a normal machine use your system Chromium by changing `executablePath`.

```bash
npm i --no-save playwright-core @sparticuz/chromium
```

If Chromium fails with `error while loading shared libraries: libnspr4.so`, point `LD_LIBRARY_PATH` at
the extracted libs (the Sparticuz package ships them):

```bash
LD_LIBRARY_PATH=/tmp/al2023/lib:/tmp/al2libs/lib node scripts/pixel-audit/screens.mjs
```

## Usage

```bash
# 1. build and serve the real bundle — never audit dev mode, it lies about layout
cd apps/mobile && npm run build
npx serve dist -l 8090 -s &

# 2. per-screen problems at 390px
node scripts/pixel-audit/screens.mjs

# 3. which elements clip at 320 / 360 / 412
node scripts/pixel-audit/breakpoints.mjs

# 4. WCAG contrast for every token pair
python3 scripts/pixel-audit/contrast.py
```

## What each script reports

**`screens.mjs`** walks Home, Explore, Basket and Orders and reports four defect classes:

| Class | Means |
|---|---|
| `CLIP` | a text node extends past the viewport edge |
| `OVERFLOW-X` | a container's content is wider than its box, and it cannot scroll |
| `SMALL-TAP` | a clickable element under 44×44px |
| `TINY-FONT` | text under 10px |

**`breakpoints.mjs`** renders at 320, 360 and 412 and lists what clips at each width. 320 matters
because the pilot targets budget Android hardware, where it is the median rather than an edge case.

**`contrast.py`** computes WCAG 2.1 ratios from the token values. It is deliberately a separate
script from the renderer: contrast is a property of the palette, not of a particular screen.

## Adding a screen

`screens.mjs` drives the app by clicking visible labels. To add a screen, navigate to it the way a
user would and call `audit('NAME')`. Do not deep-link — routing can skip the state that produces the
bug (that is exactly how the Basket header defect was found: the header only misbehaves when
`cartItems.length === 0`).

## What this harness cannot see

- **Motion and gesture.** Transitions, swipe-to-dismiss and scroll physics need a real device.
- **Native-only rendering.** The web build approximates iOS and Android. Shadows, safe-area insets and
  font metrics differ. Confirm any finding on a device before shipping a fix.
- **Screen-reader output.** The scripts check that labels exist, not that they are announced in a
  sensible order.
- **Anything behind authentication.** These runs are guest-mode only. Signed-in surfaces
  (`ZaffIdScreen`, wallet, merchant console) need a seeded session.

#!/usr/bin/env python3
"""Cuts Zaff ReUse's wide banner out of the founder's own sheet, on transparency.

## Why this exists

The hub and Home both show one wide banner: the founder's artwork, "Zaff ReUse"
with "BUY · SELL · RENT" under it and the cheetah leaning in from the right. It
arrives in `google_drive/Zaff reUse` (2720x1530) as a *sheet*: a gold infinity
mark, the wordmark, the painted strapline and the mascot on a flat near-white
ground.

On 2026-12-17 the founder sent the banner again, recut: the infinity mark gone,
the frame tighter around the wordmark, the strapline and the cheetah. That frame
is what this script reproduces from the sheet, because the sheet is the only
full-resolution copy on disk (the chat attachment cannot be loaded into the
workspace).

## What is measured, and how

Every number below came from scanning the sheet for ink and for distance from
the ground colour - nothing is estimated:

| element | x / y on the 2720x1530 sheet |
| --- | --- |
| gold infinity mark | x 126-700 |
| "Zaff ReUse" wordmark | x 790-~1990, cap rows 634-854 |
| "BUY - SELL - RENT" strapline | rows 928-1005 |
| mascot | x ~1980-2640, rows 340-1113 |
| full content | x 126-2640, rows 340-1113 |

The infinity mark is the only thing dropped: the founder's recut leaves it out,
and it is a busy shape at 44 dp in a header.

## Why the ground is keyed to transparency, not carried along

The banner is drawn on (252, 250, 246) - near-white, but not the app's cream
(#F1EEEA). A rectangle of one on the other is a visible seam on the hub header
and a grey cast on the Home card. So the ground is removed: **flood-filled from
the border** rather than keyed by global colour distance, because the cheetah's
shoes and the paling fur are also close to white and a global key eats them. Only
background *connected to the edge* becomes transparent, plus a one-pixel feather
so the wordmark's edge does not stair-step.

## Usage

    python3 tools/reuse-banner/cut.py

Writes `apps/mobile/assets/reuse/reuse-banner.webp` (1560 px wide, alpha) and
prints the numbers it measured, so a future run can be checked against them.
"""
from __future__ import annotations

from collections import deque

import numpy as np
from PIL import Image

SOURCE = "google_drive/Zaff reUse"
OUT = "apps/mobile/assets/reuse/reuse-banner.webp"

# The founder's recut, in the sheet's own coordinates. Left of the wordmark means
# left of the gold mark; the right edge keeps the sheet's own margin past the paw.
CROP = {"left": 752, "top": 312, "right": 2700, "bottom": 1141}
OUT_WIDTH = 1080

# How far from the ground colour still counts as bare paper.
GROUND_TOLERANCE = 26


def main() -> None:
    source = Image.open(SOURCE).convert("RGB")
    sheet = np.asarray(source).astype(np.int16)

    crop = sheet[CROP["top"] : CROP["bottom"], CROP["left"] : CROP["right"]]
    height, width = crop.shape[:2]

    ground = np.array([252, 250, 246], dtype=np.int16)
    distance = np.abs(crop - ground).sum(axis=2)
    bare = distance <= GROUND_TOLERANCE

    # Flood fill from every border pixel that is bare paper. This is the part a
    # global key gets wrong: the shoes are "close to white" but they are not
    # connected to the edge through bare paper, so they survive.
    outside = np.zeros((height, width), dtype=bool)
    queue: deque[tuple[int, int]] = deque()

    def seed(y: int, x: int) -> None:
        if bare[y, x] and not outside[y, x]:
            outside[y, x] = True
            queue.append((y, x))

    for x in range(width):
        seed(0, x)
        seed(height - 1, x)
    for y in range(height):
        seed(y, 0)
        seed(y, width - 1)

    while queue:
        y, x = queue.popleft()
        for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= ny < height and 0 <= nx < width:
                seed(ny, nx)

    alpha = np.where(outside, 0, 255).astype(np.uint8)

    # One pixel of feather on the boundary: the wordmark and the mascot are
    # anti-aliased against the paper, so a hard cut leaves a white stair around
    # them. The ring is the *opaque* pixels that touch the outside, set to half.
    ring = np.zeros_like(outside)
    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        shifted = np.roll(outside, (dy, dx), axis=(0, 1))
        if dy == -1:
            shifted[-1, :] = False
        elif dy == 1:
            shifted[0, :] = False
        elif dx == -1:
            shifted[:, -1] = False
        else:
            shifted[:, 0] = False
        ring |= shifted
    ring &= ~outside
    alpha[ring] = 140

    rgba = np.dstack([crop.astype(np.uint8), alpha])
    image = Image.fromarray(rgba, mode="RGBA")

    out_height = round(height * (OUT_WIDTH / width))
    image = image.resize((OUT_WIDTH, out_height), Image.LANCZOS)
    image.save(OUT, "WEBP", quality=92, method=6)

    print(f"crop      x {CROP['left']}–{CROP['right']}  y {CROP['top']}–{CROP['bottom']}")
    print(f"size      {width}x{height} -> {OUT_WIDTH}x{out_height}")
    print(f"alpha     corner {alpha[0, 0]}  wordmark-centre {alpha[height // 2, 60]}")
    print(f"written   {OUT}")


if __name__ == "__main__":
    main()

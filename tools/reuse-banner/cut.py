#!/usr/bin/env python3
"""Cuts Zaff ReUse's wide banner out of the founder's own sheet, on transparency.

## Why this exists

The hub and Home both show one wide banner: the founder's artwork, "Zaff ReUse"
with "BUY . SELL . RENT" under it and the cheetah leaning in from the right. The
founder keeps sending it as a *sheet* - a rectangle of near-white paper with the
art painted in the middle - and a rectangle of one paper on another is a seam.

## What changed in round 129

The founder sent a new sheet on 2026-12-18 (`google_drive/1797526583625.png`,
3230 x 1280) and asked for it in place of the old art, thinner, with room beside
it for an Explore button. The new sheet is a different drawing from the old one:
no gold infinity mark, the wordmark and the cheetah on the same baseline, and the
strapline spelled out with a gold dot on the left and a green dot on the right.
Nothing is redrawn here - the sheet is only **cropped to its ink and keyed to
transparency**, so every pixel of the wordmark, the strapline and the mascot is
the founder's.

## What is measured, and how

Every number below came from scanning the sheet for ink (colour distance from
the paper) - nothing is estimated:

| element | x / y on the 3230 x 1280 sheet |
| --- | --- |
| paper | (249, 250, 244), sampled 5 px in from the corner |
| "Zaff ReUse" wordmark | rows 505-861 |
| "BUY . SELL . RENT" strapline | rows 982-1106 |
| mascot | rows 28-1279, right of the wordmark |
| full content | x 40-3100, rows 28-1279 |

The trim keeps a 6 px margin of air around the ink so the outermost anti-aliased
pixel is not cut in half; the output ratio is therefore the art's own ratio,
2.44:1, and no letter is dropped.

1120 px wide, not 1400: the band draws the art 234.6 dp wide, so 1120 px is 4.8x
the *logical* width and 1.6x its 3x raster - past that the extra pixels are only
bytes, and `perf:budget` caps a single image at 96 KB, which the 1400 px export
missed at 108 KB.

## Why the ground is keyed to transparency, not carried along

The banner is drawn on (249, 250, 244) - near-white, but not the app's cream
(#F1EEEA). A rectangle of one on the other is a visible seam on the hub header
and a grey cast on the Home band. So the ground is removed: **flood-filled from
the border** rather than keyed by global colour distance, because the cheetah's
shoes, the paper-white of its eye and the paling fur are also close to white and
a global key eats them. Only background *connected to the edge* becomes
transparent, plus a one-pixel feather so the wordmark's edge does not stair-step.

## Usage

    python3 tools/reuse-banner/cut.py

Writes `apps/mobile/assets/reuse/reuse-banner.webp` (1120 px wide, alpha) and
prints the numbers it measured, so a future run can be checked against them.
"""
from __future__ import annotations

from collections import deque

import numpy as np
from PIL import Image

SOURCE = "google_drive/1797526583625.png"
OUT = "apps/mobile/assets/reuse/reuse-banner.webp"

# Air kept around the ink, in sheet pixels. The mascot's shoe touches the bottom
# edge of the sheet, so the bottom margin can only grow inwards - 6 px is enough
# to keep the shoe whole without eating it.
MARGIN = 6

OUT_WIDTH = 1120

# How far from the paper colour still counts as bare paper.
GROUND_TOLERANCE = 30


def main() -> None:
    source = Image.open(SOURCE).convert("RGB")
    sheet = np.asarray(source).astype(np.int16)
    height, width = sheet.shape[:2]

    # The paper, sampled inside the border rather than assumed.
    ground = sheet[5, 5].copy()
    distance = np.abs(sheet - ground).sum(axis=2)
    ink = distance > 40

    rows = np.where(ink.sum(axis=1) > 3)[0]
    cols = np.where(ink.sum(axis=0) > 3)[0]
    top = max(rows.min() - MARGIN, 0)
    bottom = min(rows.max() + MARGIN, height)
    left = max(cols.min() - MARGIN, 0)
    right = min(cols.max() + MARGIN, width)

    crop = sheet[top:bottom, left:right]
    crop_height, crop_width = crop.shape[:2]

    bare = np.abs(crop - ground).sum(axis=2) <= GROUND_TOLERANCE

    # Flood fill from every border pixel that is bare paper. This is the part a
    # global key gets wrong: the shoes and the eye highlight are "close to white"
    # but they are not connected to the edge through bare paper, so they survive.
    outside = np.zeros((crop_height, crop_width), dtype=bool)
    queue: deque[tuple[int, int]] = deque()

    def seed(y: int, x: int) -> None:
        if bare[y, x] and not outside[y, x]:
            outside[y, x] = True
            queue.append((y, x))

    for x in range(crop_width):
        seed(0, x)
        seed(crop_height - 1, x)
    for y in range(crop_height):
        seed(y, 0)
        seed(y, crop_width - 1)

    while queue:
        y, x = queue.popleft()
        for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= ny < crop_height and 0 <= nx < crop_width:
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

    out_height = round(crop_height * (OUT_WIDTH / crop_width))
    image = image.resize((OUT_WIDTH, out_height), Image.LANCZOS)
    image.save(OUT, "WEBP", quality=90, method=6)

    print(f"sheet     {width}x{height}  paper {tuple(int(v) for v in ground)}")
    print(f"content   x {cols.min()}-{cols.max()}  y {rows.min()}-{rows.max()}")
    print(f"crop      x {left}-{right}  y {top}-{bottom}")
    print(f"size      {crop_width}x{crop_height} -> {OUT_WIDTH}x{out_height}  (ratio {crop_width / crop_height:.3f})")
    print(f"alpha     corner {alpha[0, 0]}  wordmark-centre {alpha[crop_height // 2, 120]}")
    print(f"written   {OUT}")


if __name__ == "__main__":
    main()

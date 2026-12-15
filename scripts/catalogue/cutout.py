#!/usr/bin/env python3
"""
Cut the studio backdrop out of a catalogue photograph.

Every picture in `assets/fresh` and `assets/loose` was shot (or cut from a
supplier sheet) on a flat backdrop: pure white for most of them, a warm ivory
(249,241,230) for a few. On a cream page that backdrop is a visible rectangle —
the product sits in a box instead of on the page. This script removes it once,
at build time, so the app never has to.

It is a *connected* removal, not a colour key:

  1. the backdrop colour is measured from the border ring;
  2. every pixel within `--tolerance` of it is a candidate;
  3. only the candidates touching the border are removed.

Step 3 is the one that matters. A white label on a packet, a milk-white bottle,
the highlight on an apple — all of them are "white", none of them is background.
A plain colour key punches holes through them; a flood fill from the edge does
not, because the label is not connected to the frame.

Two more passes exist because a colour rule alone cannot see a shadow. A contact
shadow is neutral (equal RGB) but *far* darker than the page, so it is not a
backdrop candidate; and the shadow directly under a fruit is walled off from the
frame by the fruit itself, so the flood never reaches it. The first extra pass
floods through neutral pixels from the already-transparent region; the second
removes neutral pixels within ~10 px of the silhouette, which is where a shadow
lives and where a packet label never is.

Then the matte is feathered over a pixel and the colour is de-fringed (the
backdrop bleeds into the edge pixel's RGB, which shows as a pale halo once the
alpha is removed), the result is trimmed to its subject, padded square, and
written as WebP with alpha.

    python3 scripts/catalogue/cutout.py --in apps/mobile/assets/fresh \
        --out apps/mobile/assets/cutouts

The originals stay in the tree: they are the source of truth, and re-running this
with a different tolerance must be possible without the founder re-uploading.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

# How close to the backdrop is "backdrop shaped".
#
# `SOFT` is the colour distance from the measured border colour. It is generous
# (110/441) because it has to swallow the contact shadow a studio shot leaves
# under a fruit — a grey that is ~60 away from white and that otherwise survives
# as a smudge on a cream page.
#
# On its own that number is wrong in one direction: a cut guava's pale flesh is
# ~55 away from white, i.e. *closer* than the shadow. Colour distance cannot tell
# them apart. Saturation can — the shadow and the backdrop are neutral (spread
# between channels 0–10), the flesh is not (spread 47–86). So a pixel is only a
# backdrop candidate when it is both near the border colour AND nearly grey.
SOFT = 110
NEUTRAL = 26
# The backdrop colour is the median of a 6 px border ring.
RING = 6
# Padding around the subject, as a fraction of the trimmed size.
MARGIN = 0.06
OUT_SIZE = 512
# The page the app draws these on (WARM.canvas). A cutout is only judged on the
# surface it will actually sit on.
PREVIEW_PLATE = (241, 238, 234)


def backdrop_colour(rgb: np.ndarray) -> np.ndarray:
    h, w, _ = rgb.shape
    ring = np.concatenate(
        [
            rgb[:RING].reshape(-1, 3),
            rgb[-RING:].reshape(-1, 3),
            rgb[:, :RING].reshape(-1, 3),
            rgb[:, -RING:].reshape(-1, 3),
        ]
    )
    return np.median(ring, axis=0)


def flood_from(seed: np.ndarray, start: np.ndarray) -> np.ndarray:
    """Grow `start` through `seed` (the same dilate-and-mask as below)."""
    grown = (start & seed).copy()
    while True:
        prev = grown.copy()
        grown[1:, :] |= grown[:-1, :]
        grown[:-1, :] |= grown[1:, :]
        grown[:, 1:] |= grown[:, :-1]
        grown[:, :-1] |= grown[:, 1:]
        grown &= seed
        if np.array_equal(grown, prev):
            return grown


def connected_to_border(seed: np.ndarray) -> np.ndarray:
    """
    Grow the border-touching part of `seed` until it stops growing.

    Dilate-and-mask is ~O(diameter) passes of cheap numpy work, which beats a
    per-pixel BFS in pure Python and needs no scipy — the sandbox has numpy and
    Pillow, and a build step that requires OpenCV would not run in CI.
    """
    grown = np.zeros_like(seed)
    grown[0, :] = seed[0, :]
    grown[-1, :] = seed[-1, :]
    grown[:, 0] = seed[:, 0]
    grown[:, -1] = seed[:, -1]
    while True:
        prev = grown.copy()
        grown[1:, :] |= grown[:-1, :]
        grown[:-1, :] |= grown[1:, :]
        grown[:, 1:] |= grown[:, :-1]
        grown[:, :-1] |= grown[:, 1:]
        grown &= seed
        if np.array_equal(grown, prev):
            return grown


def cut(path: Path, tolerance: int) -> Image.Image:
    source = Image.open(path).convert('RGB')
    # float32, not int16: (255-0)**2 * 3 overflows a signed 16-bit integer, and
    # the wrapped negative distances made pale interiors read as backdrop. That
    # bug ate the inside of a cut guava.
    rgb = np.asarray(source).astype(np.float32)
    ref = backdrop_colour(rgb)

    distance = np.sqrt(((rgb - ref) ** 2).sum(axis=2))
    spread = rgb.max(axis=2) - rgb.min(axis=2)
    candidate = (distance < tolerance) & (spread < NEUTRAL)
    backdrop = connected_to_border(candidate)

    # Second pass — the contact shadow that survived the colour window because it
    # is dark (a shadow right under an apple is 150 grey, ~180 from white). It is
    # neutral and it only ever *touches* the transparent region, so it can be
    # lifted without touching a grey label on a packet: that label is enclosed by
    # the packet's own colour, not by background.
    neutral = (spread < 22) & (rgb.mean(axis=2) < 244)
    shadow = flood_from(neutral | backdrop, backdrop)

    empty = backdrop | shadow

    # A 0/255 edge on a photographed object reads as a paper cut, so the matte is
    # blurred — but only in the band around the silhouette: deep background is
    # forced to 0 and deep foreground to 255, which keeps the fade from bleeding a
    # halo back around the subject.
    #
    # The morphology is 9, not 5, because the shadow mask has a staircase edge of
    # its own (it follows a colour flood, not a vector); a narrower core let those
    # steps land inside the fade and showed as a grey saw-tooth under the fruit.
    hard = Image.fromarray(np.where(empty, 0, 255).astype(np.uint8), mode='L')
    blurred = np.asarray(hard.filter(ImageFilter.GaussianBlur(1.4)))
    bg_core = np.asarray(hard.filter(ImageFilter.MinFilter(9))) == 0
    fg_core = np.asarray(hard.filter(ImageFilter.MaxFilter(9))) == 255
    alpha = np.where(bg_core, 0, np.where(fg_core, 255, blurred)).astype(np.uint8)

    # Third pass — what the flood could not reach: the *faint* part of the
    # contact shadow that sits inside the subject's own silhouette band. It is
    # neutral and semi-transparent; leaving it in drew a grey slab under the fruit
    # on a white card. Only partial alpha is touched, so the subject's own pixels
    # (alpha 255) are never in scope.
    faint = (alpha < 250) & (spread < 18) & (rgb.mean(axis=2) < 240)
    alpha = np.where(faint, 0, alpha).astype(np.uint8)

    # Fourth pass — the shadow *enclosed* by the subject. A fruit standing on its
    # own shadow walls the flood off: the grey never touches the frame, so it is
    # never classified as background, and it survives as a grey blob welded to the
    # product. Shadows are always within a few pixels of the silhouette, so the
    # rule is one of proximity, not position: a neutral pixel near the transparent
    # region is shadow. A packet's grey/brown label is enclosed by its own colour
    # and is far from the edge, which is why this cannot eat one.
    edge_band = np.asarray(
        Image.fromarray(np.where(empty, 255, 0).astype(np.uint8), mode='L').filter(
            ImageFilter.MaxFilter(21)
        )
    ) > 0
    near_neutral = edge_band & (spread < 26) & (rgb.mean(axis=2) < 247)
    alpha = np.where(near_neutral, 0, alpha).astype(np.uint8)

    matte = Image.fromarray(alpha, mode='L')

    # De-fringe: erode the *colour* by one pixel so a pixel that was half backdrop
    # keeps no white in its RGB — otherwise every edge carries a pale halo that
    # only shows once the alpha is applied.
    dilated = matte.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.5))
    out = source.convert('RGBA')
    out.putalpha(dilated)

    # Trim to the subject, then pad square so every card shows the product at a
    # comparable scale instead of one apple filling the frame and one lemon lost.
    box = matte.getbbox()
    if box:
        out = out.crop(box)
    side = int(max(out.size) * (1 + MARGIN * 2))
    canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    canvas.paste(out, ((side - out.width) // 2, (side - out.height) // 2), out)
    return canvas.resize((OUT_SIZE, OUT_SIZE), Image.LANCZOS)


def plate_on_white(path: Path, size: int = OUT_SIZE) -> Image.Image:
    """The alternative to cutting: give the photograph a seamless white page.

    Loose staples are photographed in white ceramic bowls on a near-white sweep
    (246,244,240). Cutting them is the wrong operation — the bowl *is* white, so a
    backdrop flood erodes its own body and no colour rule can tell the ceramic
    from the page. What is wrong is not the bowl, it is the 9-level gap between
    its backdrop and a white card, which shows as a warm square on the card.

    So the backdrop is normalised instead of removed: every channel is scaled by
    the measured backdrop colour, which maps the sweep to pure white and lifts the
    rest by the same ~3%. The result is opaque and sits invisibly on a white card.
    """
    source = Image.open(path).convert('RGB')
    rgb = np.asarray(source).astype(np.float32)
    height, width, _ = rgb.shape

    # The sweep is not flat: most of these bowls sit on a soft studio vignette, so
    # a single backdrop colour leaves a visibly darker square at the corners. A
    # plane fitted through the border ring absorbs that falloff (and most real
    # gradients), which is what makes the plate merge with the card.
    ring = np.zeros((height, width), dtype=bool)
    ring[:RING, :] = ring[-RING:, :] = True
    ring[:, :RING] = ring[:, -RING:] = True
    ys, xs = np.mgrid[0:height, 0:width]
    design = np.stack([np.ones(ys.size), xs.ravel() / width, ys.ravel() / height], axis=1)
    surface = np.empty_like(rgb)
    for channel in range(3):
        coefficients, *_ = np.linalg.lstsq(design[ring.ravel()], rgb[:, :, channel].ravel()[ring.ravel()], rcond=None)
        surface[:, :, channel] = (design @ coefficients).reshape(height, width)

    # 255 + (pixel - local backdrop): the page becomes pure white, and the subject
    # keeps its own colour relative to the page it was shot on.
    scaled = np.clip(255.0 + (rgb - surface), 0, 255)

    # ...and then anything that is *nearly* the page is the page. A studio sweep
    # photographs at 246–252, not 255, and a plane fit leaves that few-level gap
    # behind as a grey square on a white card. The subject never sits in that
    # range: even a cauliflower's florets carry shading below 242.
    pale = scaled.min(axis=2) >= 242
    scaled[pale] = 255.0

    image = Image.fromarray(scaled.astype(np.uint8), mode='RGB')
    grey = np.asarray(image.convert('L'))
    box = Image.fromarray(np.where(grey < 250, 255, 0).astype(np.uint8), mode='L').getbbox()
    if box:
        image = image.crop(box)
    side = int(max(image.size) * (1 + MARGIN * 2))
    canvas = Image.new('RGB', (side, side), (255, 255, 255))
    canvas.paste(image, ((side - image.width) // 2, (side - image.height) // 2))
    canvas = canvas.resize((size, size), Image.LANCZOS)

    # Whatever gradient survives the plane fit, the last eight pixels nearest the
    # frame can be faded into white for free: the subject never reaches there —
    # the padding above guarantees it. Without the fade the plate's own square
    # edge shows on a card, which is the exact artefact this mode exists to avoid.
    axis = np.minimum(np.arange(size), np.arange(size)[::-1])
    fade = np.minimum.outer(axis, axis).astype(np.float32)
    ramp = np.clip(fade / (size * 0.05), 0, 1)[:, :, None]
    flat = np.asarray(canvas).astype(np.float32)
    faded = flat * ramp + 255.0 * (1.0 - ramp)
    return Image.fromarray(faded.astype(np.uint8), mode='RGB')


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--in', dest='src', required=True)
    parser.add_argument('--out', dest='dst', required=True)
    parser.add_argument('--tolerance', type=int, default=SOFT)
    parser.add_argument(
        '--mode',
        choices=('cut', 'plate'),
        default='cut',
        help='cut: transparent matte (produce); plate: white-normalised photo (white ceramic)',
    )
    parser.add_argument('--size', type=int, default=OUT_SIZE)
    parser.add_argument('--preview', help='composite one file on the cream page')
    args = parser.parse_args()

    src, dst = Path(args.src), Path(args.dst)
    dst.mkdir(parents=True, exist_ok=True)
    files = sorted(p for p in src.iterdir() if p.suffix.lower() in {'.webp', '.png', '.jpg'})
    total_in = total_out = 0
    for path in files:
        image = cut(path, args.tolerance) if args.mode == 'cut' else plate_on_white(path, args.size)
        target = dst / f'{path.stem}.webp'
        image.save(target, 'WEBP', quality=88, method=6)
        total_in += path.stat().st_size
        total_out += target.stat().st_size
    print(f'{len(files)} {args.mode} files → {dst} · {total_out / 1024:.0f} KB (from {total_in / 1024:.0f} KB)')

    if args.preview:
        preview = Image.open(args.preview).convert('RGBA')
        plate = Image.new('RGB', preview.size, PREVIEW_PLATE)
        plate.paste(preview, (0, 0), preview)
        target = Path(args.preview).parent / f'{Path(args.preview).stem}.preview.png'
        plate.save(target)
        print(f'preview → {target}')
    return 0


if __name__ == '__main__':
    sys.exit(main())

#!/usr/bin/env python3
"""Measure the colour language of the reference screens.

Input : the 99 concept screens copied from Drive `Ui screens` into
        `google_drive/final/` (git-ignored, downloaded by the agent).
Output: a table of the colours that actually carry the design, with their
        share of pixels, so a spec can quote numbers instead of adjectives.

Why measure instead of eyeballing: "premium" is not a colour, it is a
*distribution*. These screens spend most of their area on two neutrals and
reserve the accent for a small slice. If our app spends 30% of the screen on
brand gold, it stops reading as the same product family.

Usage: python3 scripts/audit-reference-palette.py [--dir DIR] [--top N]
"""
from __future__ import annotations

import argparse
import glob
import os
import sys

import numpy as np
from PIL import Image


def srgb_to_oklab(rgb: np.ndarray) -> np.ndarray:
    """rgb: (..., 3) in 0..1 -> oklab (..., 3)."""
    def lin(c: np.ndarray) -> np.ndarray:
        return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)

    r, g, b = (lin(rgb[..., i]) for i in range(3))
    l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b
    m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b
    s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b
    l_, m_, s_ = np.cbrt(l), np.cbrt(m), np.cbrt(s)
    return np.stack(
        [
            0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
            1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
            0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
        ],
        axis=-1,
    )


def oklab_to_hex(lab: np.ndarray) -> str:
    l_, a_, b_ = lab[..., 0], lab[..., 1], lab[..., 2]
    l = (l_ + 0.3963377774 * a_ + 0.2158037573 * b_) ** 3
    m = (l_ - 0.1055613458 * a_ - 0.0638541728 * b_) ** 3
    s = (l_ - 0.0894841775 * a_ - 1.2914855480 * b_) ** 3
    r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
    g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
    b = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
    out = []
    for c in (r, g, b):
        c = np.clip(c, 0, 1)
        c = np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
        out.append(np.clip(np.round(c * 255), 0, 255).astype(np.uint8))
    return f"#{out[0]:02X}{out[1]:02X}{out[2]:02X}"


def relative_luminance(rgb: np.ndarray) -> float:
    def lin(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    r, g, b = (lin(float(x)) for x in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default="google_drive/final")
    ap.add_argument("--top", type=int, default=12)
    ap.add_argument("--bins", type=int, default=48)
    args = ap.parse_args()

    files = sorted(glob.glob(os.path.join(args.dir, "*.png")))
    if not files:
        print(f"no PNGs in {args.dir}", file=sys.stderr)
        return 1

    # Histogram in sRGB, 16 levels per channel -> 4096 buckets. Fine enough to
    # separate cream from white, coarse enough to be stable across screens.
    hist = np.zeros((16, 16, 16), dtype=np.int64)
    channel_totals = np.zeros((16, 16, 16), dtype=np.int64)
    total_px = 0
    accent_px = 0
    pure_black_px = 0
    measured = 0

    for f in files:
        try:
            im = Image.open(f).convert("RGB")
        except Exception:
            continue
        im.thumbnail((420, 420))
        arr = np.asarray(im, dtype=np.float32) / 255.0
        q = np.clip((arr * 15.999).astype(np.int16), 0, 15)
        flat = q.reshape(-1, 3)
        for r, g, b in flat:
            hist[r, g, b] += 1
        total_px += flat.shape[0]
        rgb = arr.reshape(-1, 3)
        lab = srgb_to_oklab(rgb)
        chroma = np.sqrt(lab[:, 1] ** 2 + lab[:, 2] ** 2)
        hue = np.degrees(np.arctan2(lab[:, 2], lab[:, 1]))
        # brand-ish: warm yellow, saturated, mid-to-high lightness
        accent = (chroma > 0.10) & (hue > 60) & (hue < 110) & (lab[:, 0] > 0.75)
        accent_px += int(accent.sum())
        pure_black_px += int(((rgb < 0.02).all(axis=1)).sum())
        channel_totals += 0  # placeholder to keep shape use explicit
        measured += 1

    print(f"# Reference palette measurement\n")
    print(f"- screens measured: **{measured}** of {len(files)} PNGs")
    print(f"- pixels sampled: **{total_px:,}** (thumbnailed to 420px, so area-weighted)\n")

    idx = np.dstack(np.unravel_index(np.argsort(hist.ravel())[::-1], hist.shape))[0]
    print("| rank | colour | share |")
    print("|---|---|---|")
    covered = 0.0
    for rank, (r, g, b) in enumerate(idx[: args.top], start=1):
        n = hist[r, g, b]
        if n == 0:
            continue
        # bucket centre in 0..1
        rgb = np.array([(r + 0.5) / 16, (g + 0.5) / 16, (b + 0.5) / 16])
        hexv = oklab_to_hex(srgb_to_oklab(rgb))
        share = 100.0 * n / total_px
        covered += share
        print(f"| {rank} | `{hexv}` | {share:.2f}% |")
    print(f"\n- top {args.top} cover **{covered:.1f}%** of all pixels.")
    print(f"- brand-accent pixels (warm saturated): **{100.0 * accent_px / total_px:.2f}%**")
    print(f"- near-pure-black pixels (<2% each channel): **{100.0 * pure_black_px / total_px:.2f}%**")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

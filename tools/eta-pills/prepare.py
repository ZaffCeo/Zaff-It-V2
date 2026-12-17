#!/usr/bin/env python3
"""Turn the founder's four ETA-pill PNGs into shipped assets, and regenerate the map.

Why this is a script and not four manual exports: the same three things have to happen
identically to every file, and two of them are easy to get subtly wrong by hand.

  1. **Background removal.** The source PNGs sit on solid black. A blanket "black becomes
     transparent" also punches holes in the cheetah's t-shirt and the shadow under the pill,
     which is exactly the part that makes the art look pasted on. So this floods the black
     *from the border* and only removes what is connected to the edge, then feathers the seam
     by one pixel so the cut does not show as a staircase on a cream card.
  2. **Cropping.** The canvas is mostly empty black. The pill is cropped to its own bounds so
     a 68 pt tall image actually fills its 68 pt, instead of rendering at a third of it.
  3. **Weight.** Four PNGs of this size are megabytes. WebP with alpha is tens of kilobytes
     and the difference is invisible at the size this renders.

Usage (from the repository root):

    python3 tools/eta-pills/prepare.py --source google_drive/eta

The source directory must contain exactly these names:

    eta-en.png  eta-hi.png  eta-hinglish.png  eta-marwari.png

Outputs `apps/mobile/assets/eta/eta-*.webp` and rewrites
`apps/mobile/src/features/checkout/components/etaPills.ts`.

Requires Pillow (`pip install pillow`); it is a local tool, not part of any build.
"""

from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path

from PIL import Image, ImageFilter

LANGS = ("en", "hi", "hinglish", "marwari")
ROOT = Path(__file__).resolve().parents[2]
OUT_ASSETS = ROOT / "apps/mobile/assets/eta"
OUT_MAP = ROOT / "apps/mobile/src/features/checkout/components/etaPills.ts"
TARGET_WIDTH = 1080
BLACK_FLOOR = 46  # a pixel this dark can be background; the t-shirt is near it, hence the flood


def cut_background(img: Image.Image) -> Image.Image:
    """Remove only the black that is connected to the border."""
    img = img.convert("RGBA")
    w, h = img.size
    px = img.load()

    def is_bg(x: int, y: int) -> bool:
        r, g, b, a = px[x, y]
        return a > 0 and r <= BLACK_FLOOR and g <= BLACK_FLOOR and b <= BLACK_FLOOR

    seen = bytearray(w * h)
    queue: deque[tuple[int, int]] = deque()

    for x in range(w):
        for y in (0, h - 1):
            if not seen[y * w + x] and is_bg(x, y):
                seen[y * w + x] = 1
                queue.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if not seen[y * w + x] and is_bg(x, y):
                seen[y * w + x] = 1
                queue.append((x, y))

    while queue:
        x, y = queue.popleft()
        px[x, y] = (0, 0, 0, 0)
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and not seen[ny * w + nx] and is_bg(nx, ny):
                seen[ny * w + nx] = 1
                queue.append((nx, ny))

    # Feather: the cut edge is one pixel of hard alpha; a tiny blur on alpha alone softens it
    # without touching colour, so the pill does not get a grey halo.
    alpha = img.getchannel("A").filter(ImageFilter.GaussianBlur(1))
    img.putalpha(alpha)
    return img


def crop_to_content(img: Image.Image, pad: int = 4) -> Image.Image:
    alpha = img.getchannel("A").point(lambda p: 255 if p > 24 else 0)
    box = alpha.getbbox()
    if not box:
        return img
    x0, y0, x1, y1 = box
    x0, y0 = max(0, x0 - pad), max(0, y0 - pad)
    x1, y1 = min(img.size[0], x1 + pad), min(img.size[1], y1 + pad)
    return img.crop((x0, y0, x1, y1))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", required=True, help="folder holding eta-<lang>.png")
    args = parser.parse_args()

    source = Path(args.source)
    OUT_ASSETS.mkdir(parents=True, exist_ok=True)

    written: dict[str, Path] = {}
    for lang in LANGS:
        src = source / f"eta-{lang}.png"
        if not src.exists():
            raise SystemExit(f"missing {src}")
        img = crop_to_content(cut_background(Image.open(src)))
        ratio = TARGET_WIDTH / img.size[0]
        img = img.resize((TARGET_WIDTH, max(1, round(img.size[1] * ratio))), Image.LANCZOS)
        dst = OUT_ASSETS / f"eta-{lang}.webp"
        img.save(dst, "WEBP", quality=92, method=6)
        written[lang] = dst
        print(f"{lang}: {src.name} -> {dst.name} {img.size[0]}x{img.size[1]}")

    entries = "\n".join(
        f"  {lang}: require('../../../../assets/eta/eta-{lang}.webp')," for lang in LANGS
    )
    map_block = (
        "export const ETA_PILL_BY_LANG: Partial<Record<EtaLanguage, ImageSourcePropType>> = {\n"
        f"{entries}\n"
        "};\n"
    )

    doc = OUT_MAP.read_text()
    start = doc.index("export const ETA_PILL_BY_LANG")
    end = doc.index("};", start) + 3
    OUT_MAP.write_text(doc[:start] + map_block + doc[end:])
    print(f"rewrote {OUT_MAP.relative_to(ROOT)} with {len(written)} entries")


if __name__ == "__main__":
    main()

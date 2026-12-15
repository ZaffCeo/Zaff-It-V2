from __future__ import annotations

import argparse
import io
import sys
from pathlib import Path
from PIL import Image, ImageOps

DEFAULT_CAPS_KB: dict[int, int] = {
    300: 35,
    600: 90,
    1200: 220,
}

SUPPORTED_RAW_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff"}


def fit_square_canvas(
    img: Image.Image,
    size: int,
    fill_ratio: float = 0.82,
    bg_color: str = "#FFFFFF",
) -> Image.Image:
    oriented = ImageOps.exif_transpose(img)

    if oriented.mode in ("RGBA", "LA") or (oriented.mode == "P" and "transparency" in oriented.info):
        rgba = oriented.convert("RGBA")
        background = Image.new("RGBA", rgba.size, bg_color)
        rgb = Image.alpha_composite(background, rgba).convert("RGB")
    else:
        rgb = oriented.convert("RGB")

    inner_max = max(1, int(size * fill_ratio))
    w, h = rgb.size
    scale = min(inner_max / w, inner_max / h)
    new_w = max(1, round(w * scale))
    new_h = max(1, round(h * scale))
    resized = rgb.resize((new_w, new_h), Image.Resampling.LANCZOS)

    canvas = Image.new("RGB", (size, size), bg_color)
    canvas.paste(resized, ((size - new_w) // 2, (size - new_h) // 2))
    return canvas


def encode_webp_within_budget(
    img: Image.Image,
    max_bytes: int,
    min_q: int = 45,
    max_q: int = 88,
) -> tuple[bytes, int]:
    best_data: bytes | None = None
    best_q = min_q

    low, high = min_q, max_q
    while low <= high:
        mid = (low + high) // 2
        buf = io.BytesIO()
        img.save(buf, format="WEBP", quality=mid, method=6)
        data = buf.getvalue()

        if len(data) <= max_bytes:
            best_data = data
            best_q = mid
            low = mid + 1
        else:
            high = mid - 1

    if best_data is not None:
        return best_data, best_q

    buf = io.BytesIO()
    img.save(buf, format="WEBP", quality=min_q, method=6)
    return buf.getvalue(), min_q


def validate_webp_file(
    file_path: Path,
    expected_side: int,
    max_bytes: int,
    aspect_tolerance: float = 0.02,
) -> list[str]:
    errors: list[str] = []

    if not file_path.exists() or not file_path.is_file():
        return ["Missing output file"]

    actual_bytes = file_path.stat().st_size
    if actual_bytes > max_bytes:
        errors.append(
            f"Size {actual_bytes / 1024:.1f} KB exceeds cap {max_bytes / 1024:.0f} KB"
        )

    try:
        with Image.open(file_path) as img:
            fmt = img.format
            oriented = ImageOps.exif_transpose(img)
            if fmt != "WEBP":
                errors.append(f"Format {fmt} != WEBP")

            w, h = oriented.size
            if w != expected_side or h != expected_side:
                errors.append(f"Dimensions {w}x{h} != {expected_side}x{expected_side}")

            ratio = w / h if h else 0.0
            if abs(ratio - 1.0) > aspect_tolerance:
                errors.append(f"Aspect ratio {ratio:.2f} outside 1.0 +/- {aspect_tolerance}")
    except Exception as exc:
        errors.append(f"Unreadable image: {exc}")

    return errors


def run_pipeline(
    input_dir: Path,
    output_dir: Path,
    caps_kb: dict[int, int],
    fill_ratio: float,
    bg_color: str,
) -> tuple[list[Path], dict[Path, list[str]]]:
    if not input_dir.exists() or not input_dir.is_dir():
        raise FileNotFoundError(f"Input directory not found: {input_dir}")

    output_dir.mkdir(parents=True, exist_ok=True)
    passed: list[Path] = []
    failed: dict[Path, list[str]] = {}

    raw_files = [
        p for p in sorted(input_dir.iterdir())
        if p.is_file() and p.suffix.lower() in SUPPORTED_RAW_EXTS
    ]

    for src_path in raw_files:
        try:
            with Image.open(src_path) as raw_img:
                for side, cap_kb in sorted(caps_kb.items()):
                    max_bytes = cap_kb * 1024
                    out_file = output_dir / f"{src_path.stem}_{side}.webp"

                    square_img = fit_square_canvas(
                        raw_img,
                        size=side,
                        fill_ratio=fill_ratio,
                        bg_color=bg_color,
                    )
                    webp_bytes, q_used = encode_webp_within_budget(
                        square_img,
                        max_bytes=max_bytes,
                    )
                    out_file.write_bytes(webp_bytes)

                    issues = validate_webp_file(
                        out_file,
                        expected_side=side,
                        max_bytes=max_bytes,
                    )
                    if issues:
                        failed[out_file] = issues
                    else:
                        passed.append(out_file)
                        print(
                            f"[PASS] {out_file.name} | "
                            f"{len(webp_bytes) / 1024:.1f} KB / {cap_kb} KB | q={q_used}"
                        )
        except Exception as exc:
            err_key = output_dir / f"{src_path.stem}_pipeline.webp"
            failed[err_key] = [f"Source processing error: {exc}"]

    for out_file, reasons in failed.items():
        print(f"[FAIL] {out_file.name}: {'; '.join(reasons)}", file=sys.stderr)

    return passed, failed


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate and QA-validate square WebP SKU image variants before upload."
    )
    parser.add_argument("--input", required=True, type=Path, help="Raw SKU images folder")
    parser.add_argument("--output", required=True, type=Path, help="Validated WebP output folder")
    parser.add_argument("--cap-300", type=int, default=DEFAULT_CAPS_KB[300], help="300px cap in KB")
    parser.add_argument("--cap-600", type=int, default=DEFAULT_CAPS_KB[600], help="600px cap in KB")
    parser.add_argument("--cap-1200", type=int, default=DEFAULT_CAPS_KB[1200], help="1200px cap in KB")
    parser.add_argument("--fill-ratio", type=float, default=0.82, help="Subject fill ratio (0.1-1.0)")
    parser.add_argument("--bg-color", type=str, default="#FFFFFF", help="Square canvas background hex")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    caps_kb = {300: args.cap_300, 600: args.cap_600, 1200: args.cap_1200}
    passed, failed = run_pipeline(
        input_dir=args.input,
        output_dir=args.output,
        caps_kb=caps_kb,
        fill_ratio=args.fill_ratio,
        bg_color=args.bg_color,
    )
    print(f"\nSummary: {len(passed)} passed, {len(failed)} failed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

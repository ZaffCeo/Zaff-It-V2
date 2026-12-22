from __future__ import annotations

import io
import json
import mimetypes
import time
import urllib.error
import urllib.request
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Sequence
from urllib.parse import urlparse
from PIL import Image

from sku_feed_matcher import DownloadTask


@dataclass
class DownloadResult:
    sku_id: str
    image_url: str
    status: str  # DOWNLOADED | FAILED
    saved_path: str | None = None
    content_type: str = ""
    bytes_downloaded: int = 0
    attempts: int = 0
    error: str = ""
    warnings: list[str] = field(default_factory=list)


ALLOWED_IMAGE_TYPES: set[str] = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/bmp",
    "image/tiff",
}

FORMAT_TO_EXT: dict[str, str] = {
    "JPEG": ".jpg",
    "PNG": ".png",
    "WEBP": ".webp",
    "GIF": ".gif",
    "BMP": ".bmp",
    "TIFF": ".tiff",
}


def _ext_from_content_type(content_type: str, image_url: str, pil_format: str | None) -> str:
    if pil_format and pil_format.upper() in FORMAT_TO_EXT:
        return FORMAT_TO_EXT[pil_format.upper()]
    clean_ct = content_type.split(";", 1)[0].strip().lower()
    if clean_ct == "image/jpg":
        return ".jpg"
    guessed = mimetypes.guess_extension(clean_ct) if clean_ct else None
    if guessed:
        return ".jpg" if guessed == ".jpe" else guessed
    url_ext = Path(urlparse(image_url).path).suffix.lower()
    if url_ext in {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".tif", ".tiff"}:
        return ".jpg" if url_ext == ".jpeg" else url_ext
    return ".img"


def _validate_url(url: str) -> str | None:
    parsed = urlparse((url or "").strip())
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return f"Invalid or unsupported URL scheme: '{url}'"
    return None


def download_single_task(
    task: DownloadTask,
    output_dir: Path,
    timeout_sec: float = 15.0,
    max_retries: int = 3,
    backoff_base_sec: float = 1.0,
    max_bytes: int = 15 * 1024 * 1024,
    user_agent: str = "ZAFF-IT-CatalogBot/1.0 (https://github.com/ZaffCeo/Zaff-It-V2)",
) -> DownloadResult:
    url_error = _validate_url(task.image_url)
    if url_error:
        return DownloadResult(
            sku_id=task.sku_id,
            image_url=task.image_url,
            status="FAILED",
            error=url_error,
        )

    output_dir.mkdir(parents=True, exist_ok=True)
    base_name = task.target_filename.strip() or f"{task.sku_id}_v{task.image_version}"

    last_error = ""
    last_content_type = ""
    attempts_used = 0

    for attempt in range(1, max_retries + 1):
        attempts_used = attempt
        warnings: list[str] = []

        try:
            req = urllib.request.Request(
                task.image_url,
                headers={
                    "User-Agent": user_agent,
                    "Accept": "image/*,*/*;q=0.8",
                },
            )
            with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
                status_code = getattr(resp, "status", 200)
                if status_code < 200 or status_code >= 300:
                    raise urllib.error.HTTPError(
                        task.image_url, status_code, f"HTTP {status_code}", resp.headers, None
                    )

                raw_ct = resp.headers.get("Content-Type", "")
                clean_ct = raw_ct.split(";", 1)[0].strip().lower()
                last_content_type = clean_ct

                if not clean_ct.startswith("image/"):
                    raise ValueError(f"Non-image Content-Type '{raw_ct or 'missing'}'")
                if clean_ct not in ALLOWED_IMAGE_TYPES:
                    warnings.append(f"Unlisted image subtype '{clean_ct}'")

                payload = resp.read(max_bytes + 1)
                if len(payload) > max_bytes:
                    raise ValueError(f"Remote payload exceeds {max_bytes / (1024 * 1024):.0f} MB guard")
                if not payload:
                    raise ValueError("Empty response body")

                with Image.open(io.BytesIO(payload)) as img:
                    pil_fmt = img.format
                    img.verify()

                ext = _ext_from_content_type(clean_ct, task.image_url, pil_fmt)
                dest_path = output_dir / f"{base_name}{ext}"
                dest_path.write_bytes(payload)

                return DownloadResult(
                    sku_id=task.sku_id,
                    image_url=task.image_url,
                    status="DOWNLOADED",
                    saved_path=str(dest_path),
                    content_type=clean_ct,
                    bytes_downloaded=len(payload),
                    attempts=attempt,
                    warnings=warnings,
                )

        except urllib.error.HTTPError as exc:
            last_error = f"HTTP {exc.code}: {exc.reason}"
            retryable = exc.code in {408, 429} or exc.code >= 500
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
            last_error = str(exc) or exc.__class__.__name__
            retryable = True

        if attempt < max_retries and retryable:
            time.sleep(backoff_base_sec * (2 ** (attempt - 1)))
        elif not retryable:
            break

    return DownloadResult(
        sku_id=task.sku_id,
        image_url=task.image_url,
        status="FAILED",
        content_type=last_content_type,
        attempts=attempts_used,
        error=last_error,
    )


def download_tasks(
    tasks: Sequence[DownloadTask],
    output_dir: str | Path = "./raw_skus",
    timeout_sec: float = 15.0,
    max_retries: int = 3,
    backoff_base_sec: float = 1.0,
    max_bytes: int = 15 * 1024 * 1024,
) -> list[DownloadResult]:
    out_path = Path(output_dir)
    return [
        download_single_task(
            task=task,
            output_dir=out_path,
            timeout_sec=timeout_sec,
            max_retries=max_retries,
            backoff_base_sec=backoff_base_sec,
            max_bytes=max_bytes,
        )
        for task in tasks
    ]


if __name__ == "__main__":
    sample_tasks = [
        DownloadTask(
            sku_id="ZFF-1002",
            image_url="https://cdn.example.com/feeds/britannia_goodday_200g.jpg",
            image_version=1,
            is_fresh_produce=False,
            target_filename="ZFF-1002_v1",
        ),
    ]
    print(json.dumps([asdict(r) for r in download_tasks(sample_tasks)], indent=2))

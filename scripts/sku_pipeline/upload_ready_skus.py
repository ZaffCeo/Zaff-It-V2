from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any
from PIL import Image


@dataclass
class UploadRecord:
    sku_id: str
    local_path: str
    object_key: str
    provider: str
    status: str  # UPLOADED | DRY_RUN | FAILED | SKIPPED
    remote_url: str = ""
    attempts: int = 0
    error: str = ""


def _parse_variant_side_and_version(file_path: Path) -> tuple[int, int]:
    stem = file_path.stem
    version = 1
    ver_match = re.search(r"_v(\d+)(?:_(\d+))?$", stem)
    if ver_match:
        version = int(ver_match.group(1))
        if ver_match.group(2):
            return int(ver_match.group(2)), version

    side_match = re.search(r"_(\d+)(?:_v(\d+))?$", stem)
    if side_match:
        side = int(side_match.group(1))
        if side_match.group(2):
            version = int(side_match.group(2))
        return side, version

    return 0, version


def build_object_key(prefix: str, sku_id: str, file_path: Path) -> str:
    clean_prefix = prefix.strip("/")
    clean_sku = re.sub(r"[^A-Za-z0-9_-]+", "_", sku_id).strip("_") or "sku"
    side, version = _parse_variant_side_and_version(file_path)
    filename = f"{clean_sku}_{side}_v{version}.webp" if side > 0 else f"{clean_sku}_v{version}.webp"
    return f"{clean_prefix}/{clean_sku}/{filename}" if clean_prefix else f"{clean_sku}/{filename}"


def _verify_local_webp(file_path: Path) -> str | None:
    if not file_path.exists() or not file_path.is_file():
        return "Local file missing"
    if file_path.suffix.lower() != ".webp":
        return f"Expected .webp file, got {file_path.suffix}"
    try:
        with Image.open(file_path) as img:
            if img.format != "WEBP":
                return f"Invalid image format: {img.format}"
            img.verify()
    except Exception as exc:
        return f"Corrupt WebP file: {exc}"
    return None


def _upload_s3_compatible(
    local_path: Path,
    object_key: str,
    bucket: str,
    cache_control: str,
    endpoint_url: str | None,
    region_name: str,
    max_retries: int,
    backoff_sec: float,
) -> tuple[bool, str, int]:
    try:
        import boto3
        from botocore.exceptions import BotoCoreError, ClientError
    except ImportError as exc:
        raise RuntimeError("Install boto3 for S3/Tigris uploads: pip install boto3") from exc

    client_kwargs: dict[str, Any] = {"region_name": region_name}
    if endpoint_url:
        client_kwargs["endpoint_url"] = endpoint_url

    s3 = boto3.client("s3", **client_kwargs)
    body_bytes = local_path.read_bytes()
    last_err = ""

    for attempt in range(1, max_retries + 1):
        try:
            s3.put_object(
                Bucket=bucket,
                Key=object_key,
                Body=body_bytes,
                ContentType="image/webp",
                CacheControl=cache_control,
            )
            if endpoint_url:
                url = f"{endpoint_url.rstrip('/')}/{bucket}/{object_key}"
            else:
                url = f"https://{bucket}.s3.{region_name}.amazonaws.com/{object_key}"
            return True, url, attempt
        except (ClientError, BotoCoreError, OSError) as exc:
            last_err = str(exc)
            if attempt < max_retries:
                time.sleep(backoff_sec * (2 ** (attempt - 1)))

    raise RuntimeError(f"S3 upload failed after {max_retries} attempts: {last_err}")


def _upload_supabase(
    local_path: Path,
    object_key: str,
    bucket: str,
    cache_control: str,
    max_age_sec: str,
    upsert: bool,
    max_retries: int,
    backoff_sec: float,
) -> tuple[bool, str, int]:
    supabase_url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    supabase_key = (
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
        or os.environ.get("SUPABASE_KEY", "").strip()
    )
    if not supabase_url or not supabase_key:
        raise RuntimeError("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_KEY)")

    try:
        from supabase import create_client

        client = create_client(supabase_url, supabase_key)
        last_err = ""
        for attempt in range(1, max_retries + 1):
            try:
                with local_path.open("rb") as fh:
                    client.storage.from_(bucket).upload(
                        file=fh,
                        path=object_key,
                        file_options={
                            "content-type": "image/webp",
                            "cache-control": max_age_sec,
                            "upsert": "true" if upsert else "false",
                        },
                    )
                public_url = f"{supabase_url}/storage/v1/object/public/{bucket}/{object_key}"
                return True, public_url, attempt
            except Exception as exc:
                last_err = str(exc)
                if attempt < max_retries:
                    time.sleep(backoff_sec * (2 ** (attempt - 1)))
        raise RuntimeError(f"Supabase upload failed after {max_retries} attempts: {last_err}")
    except ImportError:
        endpoint = f"{supabase_url}/storage/v1/object/{bucket}/{object_key}"
        payload = local_path.read_bytes()
        last_err = ""
        for attempt in range(1, max_retries + 1):
            try:
                req = urllib.request.Request(
                    endpoint,
                    data=payload,
                    method="POST",
                    headers={
                        "Authorization": f"Bearer {supabase_key}",
                        "apikey": supabase_key,
                        "Content-Type": "image/webp",
                        "Cache-Control": cache_control,
                        "x-upsert": "true" if upsert else "false",
                    },
                )
                with urllib.request.urlopen(req, timeout=20.0) as resp:
                    if 200 <= getattr(resp, "status", 200) < 300:
                        public_url = f"{supabase_url}/storage/v1/object/public/{bucket}/{object_key}"
                        return True, public_url, attempt
            except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, OSError) as exc:
                last_err = str(exc)
                if attempt < max_retries:
                    time.sleep(backoff_sec * (2 ** (attempt - 1)))
        raise RuntimeError(f"Supabase REST upload failed after {max_retries} attempts: {last_err}")


def upload_from_report(
    report_json_path: Path,
    provider: str,
    bucket: str,
    prefix: str = "skus",
    cache_control: str = "public, max-age=31536000, immutable",
    supabase_max_age: str = "31536000",
    s3_endpoint: str | None = None,
    s3_region: str = "auto",
    upsert: bool = True,
    dry_run: bool = False,
    max_retries: int = 3,
    backoff_sec: float = 1.0,
) -> tuple[list[UploadRecord], bool]:
    data = json.loads(report_json_path.read_text(encoding="utf-8"))
    items: list[dict[str, Any]] = data.get("items", [])

    records: list[UploadRecord] = []
    has_failures = False

    for item in items:
        if item.get("final_status") != "READY_UPLOAD":
            continue

        sku_id = str(item.get("sku_id", "UNKNOWN"))
        variants: list[str] = item.get("passed_variants", [])

        for var_path_str in variants:
            local_path = Path(var_path_str)
            object_key = build_object_key(prefix=prefix, sku_id=sku_id, file_path=local_path)

            verify_err = _verify_local_webp(local_path)
            if verify_err:
                records.append(
                    UploadRecord(
                        sku_id=sku_id,
                        local_path=str(local_path),
                        object_key=object_key,
                        provider=provider,
                        status="FAILED",
                        error=verify_err,
                    )
                )
                has_failures = True
                continue

            if dry_run:
                records.append(
                    UploadRecord(
                        sku_id=sku_id,
                        local_path=str(local_path),
                        object_key=object_key,
                        provider=provider,
                        status="DRY_RUN",
                        attempts=0,
                    )
                )
                continue

            try:
                if provider == "s3":
                    _, url, attempts = _upload_s3_compatible(
                        local_path=local_path,
                        object_key=object_key,
                        bucket=bucket,
                        cache_control=cache_control,
                        endpoint_url=s3_endpoint,
                        region_name=s3_region,
                        max_retries=max_retries,
                        backoff_sec=backoff_sec,
                    )
                elif provider == "supabase":
                    _, url, attempts = _upload_supabase(
                        local_path=local_path,
                        object_key=object_key,
                        bucket=bucket,
                        cache_control=cache_control,
                        max_age_sec=supabase_max_age,
                        upsert=upsert,
                        max_retries=max_retries,
                        backoff_sec=backoff_sec,
                    )
                else:
                    raise ValueError(f"Unsupported provider: {provider}")

                records.append(
                    UploadRecord(
                        sku_id=sku_id,
                        local_path=str(local_path),
                        object_key=object_key,
                        provider=provider,
                        status="UPLOADED",
                        remote_url=url,
                        attempts=attempts,
                    )
                )
            except Exception as exc:
                records.append(
                    UploadRecord(
                        sku_id=sku_id,
                        local_path=str(local_path),
                        object_key=object_key,
                        provider=provider,
                        status="FAILED",
                        attempts=max_retries,
                        error=str(exc),
                    )
                )
                has_failures = True

    return records, has_failures


def build_catalogue_sql(
    records: list[UploadRecord],
    base_url: str = "",
    table: str = "public.catalogue_master",
) -> str:
    """Turn the upload result into the SQL that points the catalogue at our CDN.

    Uploading a WebP is only half the job: until `catalogue_master.image_url`
    changes, the app keeps rendering the source URL — an Open Food Facts CDN link
    that we neither control nor may hold forever, when our own bucket is already
    serving the same picture in three sizes.

    The 600 px variant is the card size, so it is the one written into the row;
    the other two stay addressable by the object key convention. `coalesce` on
    `image_url` is deliberately *not* used: the whole point is to replace it.

    A dry run produces the same file, so the SQL can be reviewed before a single
    byte is uploaded.
    """
    rows: dict[str, str] = {}
    for record in records:
        if record.status not in {"UPLOADED", "DRY_RUN"}:
            continue
        side, _ = _parse_variant_side_and_version(Path(record.local_path))
        if side != 600:
            continue
        if record.remote_url:
            url = record.remote_url
        elif base_url:
            url = f"{base_url.rstrip('/')}/{record.object_key}"
        else:
            url = f"<bucket>/{record.object_key}"
        rows[record.sku_id] = url

    lines = [
        "-- Generated by upload_ready_skus.py --sql-out",
        "-- Points catalogue_master at the WebP we uploaded, 600 px variant (the card size).",
        f"-- {len(rows)} SKUs. Review, then run against the project.",
        "",
    ]
    for sku_id in sorted(rows):
        safe_sku = sku_id.replace("'", "''")
        safe_url = rows[sku_id].replace("'", "''")
        lines.append(
            f"update {table} set image_url = '{safe_url}', art_source = 'photo', updated_at = now() "
            f"where sku = '{safe_sku}';"
        )
    return "\n".join(lines) + "\n"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Upload only READY_UPLOAD WebP SKU variants from sku_report.json to S3/Tigris or Supabase."
    )
    parser.add_argument("--report", required=True, type=Path, help="Path to sku_report.json")
    parser.add_argument("--provider", required=True, choices=["s3", "supabase"], help="Storage target")
    parser.add_argument("--bucket", required=True, help="Target bucket name")
    parser.add_argument("--prefix", default="skus", help="Key folder prefix (default: skus)")
    parser.add_argument(
        "--cache-control",
        default="public, max-age=31536000, immutable",
        help="Cache-Control header value",
    )
    parser.add_argument("--s3-endpoint", default=None, help="Optional S3-compatible endpoint (e.g. Tigris URL)")
    parser.add_argument("--s3-region", default="auto", help="AWS/S3 region (default: auto)")
    parser.add_argument("--no-upsert", action="store_true", help="Fail instead of overwriting existing object")
    parser.add_argument("--dry-run", action="store_true", help="Print planned uploads without sending files")
    parser.add_argument("--retries", type=int, default=3, help="Max retry attempts per file")
    parser.add_argument("--backoff", type=float, default=1.0, help="Base retry backoff in seconds")
    parser.add_argument("--out-json", type=Path, default=Path("./reports/upload_report.json"))
    parser.add_argument(
        "--sql-out",
        type=Path,
        default=None,
        help="Write the catalogue_master UPDATE statements for the uploaded 600 px variants.",
    )
    parser.add_argument(
        "--base-url",
        default="",
        help="Public base URL of the bucket, used for dry-run SQL (e.g. https://cdn.zaff-it.in).",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    records, has_failures = upload_from_report(
        report_json_path=args.report,
        provider=args.provider,
        bucket=args.bucket,
        prefix=args.prefix,
        cache_control=args.cache_control,
        s3_endpoint=args.s3_endpoint,
        s3_region=args.s3_region,
        upsert=not args.no_upsert,
        dry_run=args.dry_run,
        max_retries=args.retries,
        backoff_sec=args.backoff,
    )

    args.out_json.parent.mkdir(parents=True, exist_ok=True)
    summary = {
        "provider": args.provider,
        "bucket": args.bucket,
        "total_attempted": len(records),
        "uploaded": sum(1 for r in records if r.status == "UPLOADED"),
        "dry_run": sum(1 for r in records if r.status == "DRY_RUN"),
        "failed": sum(1 for r in records if r.status == "FAILED"),
        "records": [asdict(r) for r in records],
    }
    args.out_json.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"Wrote upload report: {args.out_json}")

    if args.sql_out:
        args.sql_out.parent.mkdir(parents=True, exist_ok=True)
        args.sql_out.write_text(
            build_catalogue_sql(records, base_url=args.base_url),
            encoding="utf-8",
        )
        print(f"Wrote catalogue SQL: {args.sql_out}")
    print(f"Summary: {json.dumps({k: v for k, v in summary.items() if k != 'records'})}")
    return 1 if has_failures else 0


if __name__ == "__main__":
    sys.exit(main())

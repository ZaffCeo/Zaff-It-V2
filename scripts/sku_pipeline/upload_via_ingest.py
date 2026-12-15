"""Upload the built WebP to the `sku-images` bucket through the ingest function.

Why not `upload_ready_skus.py --provider supabase`: that path needs
`SUPABASE_SERVICE_ROLE_KEY` in the workflow, and the pipeline's own automation has
no rights to install a repository secret. This path needs nothing secret at all —
GitHub mints a short-lived OIDC token for the job (`permissions: id-token: write`),
the `sku-image-ingest` edge function verifies it against GitHub's published keys,
and does the write from inside its own environment.

Object keys, cache headers and the catalogue SQL are identical to the direct
uploader: `skus/{sku}/{sku}_{size}_v{version}.webp`, and the SQL points at
`{base}/skus/...`. A dry run prints what would go where without calling anything.
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

import upload_ready_skus


def _annotation(text: str, limit: int = 500) -> str:
    """Escape a message for a GitHub workflow command (`::error title=..::msg`)."""
    return text.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")[:limit]


def plan_uploads(report_json_path: Path, prefix: str = "skus") -> list[dict[str, str]]:
    """Every READY_UPLOAD variant, in report order, with its object key."""
    data = json.loads(report_json_path.read_text(encoding="utf-8"))
    planned: list[dict[str, str]] = []
    for item in data.get("items", []):
        if item.get("final_status") != "READY_UPLOAD":
            continue
        sku_id = str(item.get("sku_id", "UNKNOWN"))
        for variant in item.get("passed_variants", []):
            path = Path(variant)
            if not path.exists() or path.suffix.lower() != ".webp":
                continue
            planned.append(
                {
                    "sku_id": sku_id,
                    "local_path": str(path),
                    "key": upload_ready_skus.build_object_key(prefix, sku_id, path),
                }
            )
    return planned


def batches(items: list[dict[str, str]], size: int) -> list[list[dict[str, str]]]:
    return [items[i : i + size] for i in range(0, len(items), size)]


def post_batch(url: str, token: str, objects: list[dict[str, str]], timeout: int = 120) -> dict[str, Any]:
    body = {
        "objects": [
            {
                "key": item["key"],
                "webpBase64": base64.b64encode(Path(item["local_path"]).read_bytes()).decode("ascii"),
            }
            for item in objects
        ]
    }
    request = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={
            "authorization": f"Bearer {token}",
            "content-type": "application/json",
            # The function sits behind the project's gateway, which wants a key to
            # route the call even when the function itself verifies its own caller.
            **({"apikey": os.environ["SUPABASE_ANON_KEY"]} if os.environ.get("SUPABASE_ANON_KEY") else {}),
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:600]
        raise RuntimeError(f"HTTP {exc.code}: {detail}") from exc


def _post_with_retry(args: argparse.Namespace, group: list[dict[str, str]]) -> dict[str, Any]:
    """Post one batch, retrying the transient failures that a long run collects.

    A twenty-batch ingest over a slow image set will lose one batch to a timeout
    sooner or later, and losing one batch used to mean losing the SQL for every
    SKU in it — the run reports failure and the catalogue stays pointing at
    somebody else's CDN. Three attempts with backoff costs seconds.
    """
    last_error: Exception | None = None
    for attempt in range(args.attempts):
        try:
            return post_batch(args.function_url, args.token, group, timeout=args.timeout)
        except Exception as exc:  # noqa: BLE001 - retried, then re-raised
            last_error = exc
            if attempt + 1 < args.attempts:
                time.sleep(1.5 * (attempt + 1))
    assert last_error is not None
    raise last_error


def write_records(
    planned: list[dict[str, str]], stored: set[str], failed: dict[str, str], base_url: str, out_json: Path
) -> list[upload_ready_skus.UploadRecord]:
    records = []
    for item in planned:
        key = item["key"]
        ok = key in stored
        records.append(
            {
                "sku_id": item["sku_id"],
                "local_path": item["local_path"],
                "object_key": key,
                "provider": "supabase-ingest",
                "status": "UPLOADED" if ok else "FAILED",
                "remote_url": f"{base_url}/{key}" if ok else "",
                "attempts": 1,
                "error": failed.get(key, ""),
            }
        )
    payload = {
        "uploaded": sum(1 for r in records if r["status"] == "UPLOADED"),
        "failed": sum(1 for r in records if r["status"] == "FAILED"),
        "records": records,
    }
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return [
        upload_ready_skus.UploadRecord(
            sku_id=record["sku_id"],
            local_path=record["local_path"],
            object_key=record["object_key"],
            provider=record["provider"],
            status=record["status"],
            remote_url=record["remote_url"],
            attempts=record["attempts"],
            error=record["error"],
        )
        for record in records
    ]


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--function-url", required=True, help="https://<ref>.supabase.co/functions/v1/sku-image-ingest")
    parser.add_argument("--token", default=os.environ.get("GITHUB_OIDC_TOKEN", ""))
    parser.add_argument("--prefix", default="skus")
    parser.add_argument(
        "--existing-keys",
        type=Path,
        default=None,
        help="File of object keys already in the bucket (one per line); they are not sent again",
    )
    parser.add_argument("--batch-size", type=int, default=25)
    parser.add_argument("--attempts", type=int, default=3)
    parser.add_argument("--timeout", type=int, default=120)
    parser.add_argument("--base-url", default="")
    parser.add_argument("--out-json", type=Path, default=Path("sku-work/reports/upload_report.json"))
    parser.add_argument("--sql-out", type=Path, default=None)
    parser.add_argument("--dry-run", action="store_true")
    return parser.parse_args(argv)


def main(argv: list[str]) -> int:
    args = parse_args(argv)
    planned = plan_uploads(args.report, prefix=args.prefix)
    if not planned:
        # Write the (empty) SQL anyway: the next step distinguishes "there was
        # nothing to point at" from "the previous step died", and should read that
        # from a file rather than guess it from an absence.
        print("nothing READY_UPLOAD — no images to ingest")
        if args.sql_out:
            args.sql_out.parent.mkdir(parents=True, exist_ok=True)
            args.sql_out.write_text("-- nothing READY_UPLOAD: catalogue untouched\n", encoding="utf-8")
        return 0

    if args.dry_run:
        for item in planned:
            print(f"DRY_RUN {item['key']}")
        print(f"dry run: {len(planned)} objects would be ingested")
        return 0

    if not args.token:
        print("no OIDC token available (permissions: id-token: write missing?)", file=sys.stderr)
        return 2

    existing: set[str] = set()
    if args.existing_keys and args.existing_keys.exists():
        existing = {
            line.strip() for line in args.existing_keys.read_text(encoding="utf-8").splitlines() if line.strip()
        }
    already = [item for item in planned if item["key"] in existing]
    todo = [item for item in planned if item["key"] not in existing]
    print(f"{len(already)} objects already in the bucket, {len(todo)} to send")

    stored: set[str] = {item["key"] for item in already}
    failed: dict[str, str] = {}
    for index, group in enumerate(batches(todo, args.batch_size), start=1):
        try:
            result = _post_with_retry(args, group)
        except Exception as exc:  # noqa: BLE001 - the reason has to leave this process
            # A workflow log is not always readable from where a failure is
            # diagnosed; a workflow command always is.
            print(f"::error title=ingest-batch-{index}::{_annotation(str(exc))}")
            raise
        stored.update(result.get("stored", []))
        for failure in result.get("failed", []):
            failed[str(failure.get("key", ""))] = str(failure.get("error", ""))
        print(f"batch {index}: stored {result.get('storedCount', 0)}, failed {result.get('failedCount', 0)}")
        for failure in result.get("failed", []):
            print(f"  FAILED {failure.get('key')}: {failure.get('error')}")
        if result.get("failed"):
            first = result["failed"][0]
            detail = _annotation(f"{first.get('key')}: {first.get('error')}")
            print(f"::warning title=ingest-partial::{detail}")

    base_url = (args.base_url or "").rstrip("/")
    records = write_records(planned, stored, failed, base_url, args.out_json)
    print(f"ingested {len(stored)} of {len(planned)} objects")

    if args.sql_out:
        sql = upload_ready_skus.build_catalogue_sql(records, base_url=base_url)
        args.sql_out.parent.mkdir(parents=True, exist_ok=True)
        args.sql_out.write_text(sql, encoding="utf-8")
        print(f"catalogue SQL: {args.sql_out} ({sql.count('update ')} updates)")

    if not failed:
        return 0
    if stored:
        # Something landed: let the workflow apply the SQL for what it has and
        # report the rest. Losing two hundred pictures over one is not a trade.
        return 2
    return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

"""Find the pack or barcode source for SKUs that have no image yet.

The master catalogue feed has 276 rows; 102 were completed in the first pass and
174 stayed PENDING_ASSET. Those 174 are mostly rows without a barcode in the
seed migrations. This script runs the same legal lookups as the main pipeline
for one slice of them and writes what it found (barcode, image URL, licence,
attribution) to a JSON file, so a slow run can be split into chunks and resumed.

Two modes:

  resolve (default)  look up the next `--limit` pending rows, starting at
                     `--offset`, and merge the results into `--resolutions`.
  --apply            build `master-feed-resolved.csv` (barcode + image_url from
                     the resolutions) and `pending-rows.csv` (the 174 rows the
                     downloader should run on).

Only the public, open-licence sources already used by the pipeline are called:
Open Food / Beauty / Products Facts and Wikimedia Commons. No scraper, no
marketplace image.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import time
from dataclasses import asdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import legal_image_lookup as lil  # noqa: E402
import public_image_search as pis  # noqa: E402


def _truthy(value: str | None) -> bool:
    return (value or "").strip().lower() in {"1", "true", "yes", "y"}


def resolve_row(row: dict[str, str], timeout_sec: float) -> lil.LegalLookupResult:
    """Same routing as `legal_image_lookup.enrich_csv_with_legal_sources`."""
    sku_id = (row.get("sku_id") or "").strip() or "UNKNOWN"
    title = (row.get("title") or "").strip()
    brand = (row.get("brand") or "").strip()
    net_weight = (row.get("net_weight") or "").strip()
    barcode = (row.get("barcode_ean") or "").strip()

    if _truthy(row.get("is_fresh_produce")):
        res = lil.lookup_stock_produce_image(sku_id=sku_id, query=title, timeout_sec=timeout_sec)
        if not res.found:
            res = pis.lookup_commons_for_item(
                sku_id=sku_id, title=title, brand=brand, timeout_sec=timeout_sec
            )
        return res

    if barcode:
        res = lil.lookup_open_facts_by_barcode(
            sku_id=sku_id,
            barcode_ean=barcode,
            expected_net_weight=net_weight,
            timeout_sec=timeout_sec,
        )
        if not res.found and "REVIEW_PACK_MISMATCH" not in res.error:
            by_name = pis.lookup_open_facts_by_name(
                sku_id=sku_id,
                title=title,
                brand=brand,
                expected_net_weight=net_weight,
                timeout_sec=timeout_sec,
            )
            if by_name.found:
                res = by_name
        return res

    if pis.is_generic_brand(brand):
        return pis.lookup_commons_for_item(
            sku_id=sku_id, title=title, brand=brand, timeout_sec=timeout_sec
        )

    return pis.lookup_open_facts_by_name(
        sku_id=sku_id,
        title=title,
        brand=brand,
        expected_net_weight=net_weight,
        timeout_sec=timeout_sec,
    )


def _load_json(path: Path, default: object) -> object:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return default


def _read_csv(path: Path) -> tuple[list[str], list[dict[str, str]]]:
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        return list(reader.fieldnames or []), [dict(r) for r in reader]


def _write_csv(path: Path, fieldnames: list[str], rows: list[dict[str, str]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def resolve_slice(args: argparse.Namespace) -> int:
    fieldnames, feed_rows = _read_csv(args.feed)
    _, ready_rows = _read_csv(args.ready)
    done_ids = {r.get("sku_id", "") for r in ready_rows}
    resolutions: dict[str, dict[str, object]] = _load_json(args.resolutions, {})  # type: ignore[assignment]

    pending = [r for r in feed_rows if (r.get("sku_id") or "") not in done_ids]
    already_found = {k for k, v in resolutions.items() if v.get("found")}
    if args.retry_misses:
        todo = [r for r in pending if (r.get("sku_id") or "") not in already_found][
            args.offset : args.offset + args.limit
        ]
    else:
        # Skip every row that already has an entry, found or missed, so slice
        # offsets stay stable as more rows get resolved.
        todo = [r for r in pending if (r.get("sku_id") or "") not in resolutions][: args.limit]
    print(f"Pending: {len(pending)}; already resolved: {len(already_found)}; this slice: {len(todo)}")

    found_now = 0
    for index, row in enumerate(todo, 1):
        sku_id = (row.get("sku_id") or "").strip()
        started = time.time()
        try:
            res = resolve_row(row, timeout_sec=args.timeout)
        except Exception as exc:  # noqa: BLE001 - one row must not kill the slice
            res = lil.LegalLookupResult(sku_id=sku_id, found=False, error=f"resolver error: {exc}")
        item = asdict(res)
        resolutions[sku_id] = item
        if res.found:
            found_now += 1
        mark = "FOUND" if res.found else "miss "
        print(
            f"[{index}/{len(todo)}] {mark} {sku_id} | {row.get('title', '')[:40]} | "
            f"bc={res.barcode or '-'} | {res.source or res.error[:70]} | {time.time() - started:.1f}s",
            flush=True,
        )
        if args.rate_limit > 0 and index < len(todo):
            time.sleep(args.rate_limit)
        # Save after every row so an interrupted slice keeps its progress.
        args.resolutions.parent.mkdir(parents=True, exist_ok=True)
        args.resolutions.write_text(json.dumps(resolutions, indent=1), encoding="utf-8")

    print(f"Slice done: {found_now}/{len(todo)} found; total resolved in file: "
          f"{sum(1 for v in resolutions.values() if v.get('found'))}/{len(pending)}")
    return 0


def apply_resolutions(args: argparse.Namespace) -> int:
    fieldnames, feed_rows = _read_csv(args.feed)
    _, ready_rows = _read_csv(args.ready)
    done_ids = {r.get("sku_id", "") for r in ready_rows}
    resolutions: dict[str, dict[str, object]] = _load_json(args.resolutions, {})  # type: ignore[assignment]

    resolved_feed: list[dict[str, str]] = []
    pending_rows: list[dict[str, str]] = []
    found = 0
    for row in feed_rows:
        out = dict(row)
        sku_id = (out.get("sku_id") or "").strip()
        res = resolutions.get(sku_id)
        if res and res.get("found"):
            found += 1
            if not (out.get("barcode_ean") or "").strip() and res.get("barcode"):
                out["barcode_ean"] = str(res["barcode"])
            if not (out.get("image_url") or "").strip() and res.get("image_url"):
                out["image_url"] = str(res["image_url"])
        resolved_feed.append(out)
        if sku_id not in done_ids:
            pending_rows.append(out)

    _write_csv(args.resolved_feed, fieldnames, resolved_feed)
    _write_csv(args.pending_rows, fieldnames, pending_rows)
    print(f"Resolved rows: {found}; pending rows: {len(pending_rows)}; "
          f"with image_url: {sum(1 for r in pending_rows if (r.get('image_url') or '').strip())}")
    print(f"Wrote {args.resolved_feed}")
    print(f"Wrote {args.pending_rows}")
    return 0


def parse_args() -> argparse.Namespace:
    base = Path("out/master-catalogue")
    parser = argparse.ArgumentParser(description="Resolve barcode/pack sources for pending master-catalogue SKUs.")
    parser.add_argument("--feed", type=Path, default=base / "master-feed.csv")
    parser.add_argument("--ready", type=Path, default=base / "ready-images.csv")
    parser.add_argument("--resolutions", type=Path, default=base / "reports/pending-resolutions.json")
    parser.add_argument("--resolved-feed", type=Path, default=base / "master-feed-resolved.csv")
    parser.add_argument("--pending-rows", type=Path, default=base / "pending-rows.csv")
    parser.add_argument("--timeout", type=float, default=15.0)
    parser.add_argument("--rate-limit", type=float, default=0.6)
    parser.add_argument("--offset", type=int, default=0)
    parser.add_argument("--limit", type=int, default=30)
    parser.add_argument("--retry-misses", action="store_true")
    parser.add_argument("--apply", action="store_true")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    if args.apply:
        return apply_resolutions(args)
    return resolve_slice(args)


if __name__ == "__main__":
    sys.exit(main())

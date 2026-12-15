from __future__ import annotations

import argparse
import csv
import json
import sys
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

from legal_image_lookup import enrich_csv_with_legal_sources
from sku_feed_matcher import (
    DownloadTask,
    MasterSkuRecord,
    MatchResult,
    process_csv_feed,
)
from sku_image_downloader import (
    DownloadResult,
    download_tasks,
)
from sku_image_pipeline import (
    DEFAULT_CAPS_KB,
    run_pipeline,
)


@dataclass
class SkuReportRow:
    row_number: int
    sku_id: str
    matched_master_sku_id: str | None
    match_status: str
    download_status: str
    saved_raw_path: str = ""
    passed_variants: list[str] = field(default_factory=list)
    failed_variants: dict[str, list[str]] = field(default_factory=dict)
    final_status: str = ""
    notes: list[str] = field(default_factory=list)
    # Where the picture came from and what it is licensed under. CC BY-SA is an
    # *attribution* licence: the credit has to be able to reach the screen, not
    # only a JSON log nobody opens. These two columns carry it into the CSV the
    # uploader reads.
    attribution: str = ""
    license_info: str = ""


def _load_attribution(path: Path) -> dict[str, dict[str, Any]]:
    """`source_attribution.json` → `{sku_id: {attribution, license, source}}`.

    Missing or unreadable is an empty map, not a crash: the pipeline's job is
    pictures, and a report without a credit line is a smaller failure than a run
    that refuses to start.
    """
    if not path.exists():
        return {}
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return {}
    if not isinstance(raw, list):
        return {}
    out: dict[str, dict[str, Any]] = {}
    for item in raw:
        if isinstance(item, dict) and item.get("sku_id"):
            out[str(item["sku_id"])] = item
    return out


def _load_master_catalog(master_json: Path | None) -> list[MasterSkuRecord]:
    if not master_json:
        return []
    raw_items = json.loads(master_json.read_text(encoding="utf-8"))
    return [
        MasterSkuRecord(
            sku_id=str(item.get("sku_id", "")),
            barcode_ean=str(item.get("barcode_ean", "")),
            title=str(item.get("title", "")),
            brand=str(item.get("brand", "")),
            net_weight=str(item.get("net_weight", "")),
            image_version=int(item.get("image_version", 1) or 1),
            image_url=str(item.get("image_url", "")),
            has_verified_asset=bool(item.get("has_verified_asset", False)),
        )
        for item in raw_items
    ]


def _master_from_feed_rows(csv_feed: Path) -> list[MasterSkuRecord]:
    """Read the feed as the master catalogue it was exported from.

    The production feed is generated *from* `catalogue_master`, so without this
    the matcher had no catalogue to compare against and every row came back as
    "new SKU candidate" — Tier 1 could never fire, and the pack-size gate never
    had a reference weight. Passing the feed as its own master is honest for that
    export and keeps the sample feed working too.
    """
    if not csv_feed.exists():
        return []
    with csv_feed.open(encoding="utf-8", newline="") as handle:
        return [
            MasterSkuRecord(
                sku_id=str(row.get("sku_id", "")),
                barcode_ean=str(row.get("barcode_ean", "") or ""),
                title=str(row.get("title", "") or ""),
                brand=str(row.get("brand", "") or ""),
                net_weight=str(row.get("net_weight", "") or ""),
                image_version=int(row.get("image_version") or 1),
                image_url=str(row.get("image_url", "") or ""),
                has_verified_asset=False,
            )
            for row in csv.DictReader(handle)
        ]


def _write_json_report(out_path: Path, payload: dict[str, Any]) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")


def _write_csv_report(out_path: Path, rows: list[SkuReportRow]) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "row_number",
        "sku_id",
        "matched_master_sku_id",
        "match_status",
        "download_status",
        "saved_raw_path",
        "passed_variants",
        "failed_variants",
        "final_status",
        "attribution",
        "license_info",
        "notes",
    ]
    with out_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        for r in rows:
            writer.writerow(
                {
                    "row_number": r.row_number,
                    "sku_id": r.sku_id,
                    "matched_master_sku_id": r.matched_master_sku_id or "",
                    "match_status": r.match_status,
                    "download_status": r.download_status,
                    "saved_raw_path": r.saved_raw_path,
                    "passed_variants": "|".join(r.passed_variants),
                    "failed_variants": json.dumps(r.failed_variants, ensure_ascii=True),
                    "final_status": r.final_status,
                    "attribution": r.attribution,
                    "license_info": r.license_info,
                    "notes": " ; ".join(r.notes),
                }
            )


def orchestrate(
    csv_feed: Path,
    master_json: Path | None,
    raw_dir: Path,
    webp_dir: Path,
    caps_kb: dict[int, int],
    fill_ratio: float,
    bg_color: str,
    timeout_sec: float,
    max_retries: int,
    auto_lookup: bool = False,
    attribution_out: Path | None = None,
    master_from_feed: bool = False,
) -> tuple[list[SkuReportRow], bool]:
    effective_csv = csv_feed
    if auto_lookup:
        enriched_csv = raw_dir / "_enriched_sku_feed.csv"
        attr_path = attribution_out or Path("./reports/source_attribution.json")
        enrich_csv_with_legal_sources(
            input_csv=csv_feed,
            output_csv=enriched_csv,
            attribution_json=attr_path,
            timeout_sec=timeout_sec,
        )
        effective_csv = enriched_csv

    attribution_by_sku = (
        _load_attribution(attribution_out or Path("./reports/source_attribution.json"))
        if auto_lookup
        else {}
    )

    master_catalog = _load_master_catalog(master_json)
    if master_from_feed and not master_catalog:
        master_catalog = _master_from_feed_rows(effective_csv)
    matches: list[MatchResult]
    tasks: list[DownloadTask]
    matches, tasks = process_csv_feed(effective_csv, master_catalog=master_catalog)

    download_by_sku: dict[str, DownloadResult] = {}
    if tasks:
        dl_outcomes = download_tasks(
            tasks=tasks,
            output_dir=raw_dir,
            timeout_sec=timeout_sec,
            max_retries=max_retries,
        )
        for dl in dl_outcomes:
            download_by_sku[dl.sku_id] = dl

    pipeline_input_dir = raw_dir / "_orchestrator_batch"
    pipeline_input_dir.mkdir(parents=True, exist_ok=True)
    for stale in pipeline_input_dir.iterdir():
        if stale.is_file():
            stale.unlink()

    staged_sku_by_stem: dict[str, str] = {}
    for sku_id, dl in download_by_sku.items():
        if dl.status == "DOWNLOADED" and dl.saved_path:
            src = Path(dl.saved_path)
            if src.exists():
                target = pipeline_input_dir / src.name
                target.write_bytes(src.read_bytes())
                staged_sku_by_stem[src.stem] = sku_id

    passed_paths: list[Path] = []
    failed_map: dict[Path, list[str]] = {}
    if staged_sku_by_stem:
        passed_paths, failed_map = run_pipeline(
            input_dir=pipeline_input_dir,
            output_dir=webp_dir,
            caps_kb=caps_kb,
            fill_ratio=fill_ratio,
            bg_color=bg_color,
        )

    passed_by_sku: dict[str, list[str]] = {}
    for p in passed_paths:
        stem_parts = p.stem.rsplit("_", 1)
        source_stem = stem_parts[0] if len(stem_parts) == 2 else p.stem
        sku_id = staged_sku_by_stem.get(source_stem, source_stem)
        passed_by_sku.setdefault(sku_id, []).append(str(p))

    failed_by_sku: dict[str, dict[str, list[str]]] = {}
    for fp, reasons in failed_map.items():
        stem_parts = fp.stem.rsplit("_", 1)
        source_stem = stem_parts[0] if len(stem_parts) == 2 else fp.stem
        sku_id = staged_sku_by_stem.get(source_stem, source_stem)
        failed_by_sku.setdefault(sku_id, {})[fp.name] = reasons

    expected_variant_count = len(caps_kb)
    report_rows: list[SkuReportRow] = []
    has_hard_failure = False

    for m in matches:
        dl = download_by_sku.get(m.sku_id)
        dl_status = dl.status if dl else "SKIPPED"
        saved_raw = dl.saved_path or "" if dl else ""
        p_vars = sorted(passed_by_sku.get(m.sku_id, []))
        f_vars = failed_by_sku.get(m.sku_id, {})
        notes: list[str] = [m.reason, *m.warnings]

        if dl and dl.warnings:
            notes.extend(dl.warnings)

        if m.status == "MATCHED_REUSED":
            final_status = "READY_REUSED"
        elif m.status == "REVIEW_PACK_MISMATCH":
            final_status = "REVIEW_PACK_MISMATCH"
            has_hard_failure = True
        elif m.status == "PENDING_ASSET":
            final_status = "PENDING_ASSET"
        elif dl and dl.status == "FAILED":
            final_status = "FAILED_DOWNLOAD"
            notes.append(f"Download error: {dl.error}")
            has_hard_failure = True
        elif f_vars:
            final_status = "QA_FAILED"
            has_hard_failure = True
        elif len(p_vars) == expected_variant_count and expected_variant_count > 0:
            final_status = "READY_UPLOAD"
        else:
            final_status = "INCOMPLETE_VARIANTS"
            has_hard_failure = True

        attr = attribution_by_sku.get(m.sku_id, {})
        report_rows.append(
            SkuReportRow(
                row_number=m.row_number,
                sku_id=m.sku_id,
                matched_master_sku_id=m.matched_master_sku_id,
                match_status=m.status,
                download_status=dl_status,
                saved_raw_path=saved_raw,
                passed_variants=p_vars,
                failed_variants=f_vars,
                final_status=final_status,
                notes=notes,
                attribution=str(attr.get("attribution") or ""),
                license_info=str(attr.get("license_info") or ""),
            )
        )

    return report_rows, has_hard_failure


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Run optional legal API lookup, SKU feed matching, image download, and WebP QA pipeline with JSON/CSV reporting."
    )
    parser.add_argument("--csv", required=True, type=Path, help="Input SKU feed CSV path")
    parser.add_argument("--master-json", type=Path, default=None, help="Optional master catalog JSON")
    parser.add_argument(
        "--master-from-feed",
        action="store_true",
        help="Treat the feed rows as the master catalogue (for feeds exported from catalogue_master)",
    )
    parser.add_argument("--raw-dir", type=Path, default=Path("./raw_skus"), help="Raw download folder")
    parser.add_argument("--webp-dir", type=Path, default=Path("./ready_webp"), help="WebP output folder")
    parser.add_argument("--json-out", type=Path, default=Path("./reports/sku_report.json"))
    parser.add_argument("--csv-out", type=Path, default=Path("./reports/sku_report.csv"))
    parser.add_argument(
        "--auto-lookup",
        action="store_true",
        help="Enrich missing image_url rows using legal public APIs (Open Food/Beauty/Products Facts & stock produce APIs)",
    )
    parser.add_argument(
        "--attribution-out",
        type=Path,
        default=Path("./reports/source_attribution.json"),
        help="Attribution audit log path when --auto-lookup is enabled",
    )
    parser.add_argument("--cap-300", type=int, default=DEFAULT_CAPS_KB[300])
    parser.add_argument("--cap-600", type=int, default=DEFAULT_CAPS_KB[600])
    parser.add_argument("--cap-1200", type=int, default=DEFAULT_CAPS_KB[1200])
    parser.add_argument("--fill-ratio", type=float, default=0.82)
    parser.add_argument("--bg-color", type=str, default="#FFFFFF")
    parser.add_argument("--timeout", type=float, default=15.0)
    parser.add_argument("--retries", type=int, default=3)
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    caps_kb = {300: args.cap_300, 600: args.cap_600, 1200: args.cap_1200}

    rows, has_failures = orchestrate(
        csv_feed=args.csv,
        master_json=args.master_json,
        master_from_feed=getattr(args, "master_from_feed", False),
        raw_dir=args.raw_dir,
        webp_dir=args.webp_dir,
        caps_kb=caps_kb,
        fill_ratio=args.fill_ratio,
        bg_color=args.bg_color,
        timeout_sec=args.timeout,
        max_retries=args.retries,
        auto_lookup=args.auto_lookup,
        attribution_out=args.attribution_out,
    )

    counts: dict[str, int] = {}
    for r in rows:
        counts[r.final_status] = counts.get(r.final_status, 0) + 1

    json_payload = {
        "total_rows": len(rows),
        "status_counts": counts,
        "has_failures": has_failures,
        "items": [asdict(r) for r in rows],
    }

    _write_json_report(args.json_out, json_payload)
    _write_csv_report(args.csv_out, rows)

    print(f"Wrote JSON report: {args.json_out}")
    print(f"Wrote CSV report:  {args.csv_out}")
    print(f"Status breakdown:  {json.dumps(counts)}")
    return 1 if has_failures else 0


if __name__ == "__main__":
    sys.exit(main())

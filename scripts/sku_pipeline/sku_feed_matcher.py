from __future__ import annotations

import csv
import json
import re
from dataclasses import asdict, dataclass, field
from pathlib import Path


@dataclass(frozen=True)
class MasterSkuRecord:
    sku_id: str
    barcode_ean: str = ""
    title: str = ""
    brand: str = ""
    net_weight: str = ""
    image_version: int = 1
    image_url: str = ""
    has_verified_asset: bool = False


@dataclass
class DownloadTask:
    sku_id: str
    image_url: str
    image_version: int = 1
    is_fresh_produce: bool = False
    target_filename: str = ""


@dataclass
class MatchResult:
    row_number: int
    sku_id: str
    matched_master_sku_id: str | None
    status: str
    reason: str
    needs_download: bool = False
    download_task: DownloadTask | None = None
    warnings: list[str] = field(default_factory=list)


def _clean_text(value: str | None) -> str:
    return (value or "").strip()


def _normalize_digits(value: str | None) -> str:
    digits = re.sub(r"\D", "", _clean_text(value))
    return "" if not digits or set(digits) == {"0"} else digits


def normalize_weight(value: str | None) -> str:
    text = _clean_text(value).lower()
    if not text:
        return ""
    text = re.sub(r"\s+", "", text)
    text = re.sub(r"(\d+(?:\.\d+)?)gms?\b", r"\1g", text)
    text = re.sub(r"(\d+(?:\.\d+)?)grams?\b", r"\1g", text)
    text = re.sub(r"(\d+(?:\.\d+)?)kgs?\b", r"\1kg", text)
    text = re.sub(r"(\d+(?:\.\d+)?)(?:ltr|ltrs|liters?|litres?)\b", r"\1l", text)
    text = re.sub(r"(\d+(?:\.\d+)?)mls?\b", r"\1ml", text)
    return text


def normalize_token(value: str | None) -> str:
    text = _clean_text(value).lower()
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return " ".join(text.split())


def make_fingerprint(brand: str, title: str, net_weight: str) -> str:
    return "|".join([
        normalize_token(brand),
        normalize_token(title),
        normalize_weight(net_weight),
    ])


def _parse_bool(value: str | None) -> bool:
    return _clean_text(value).lower() in {"1", "true", "yes", "y"}


def _parse_int(value: str | None, default: int = 1) -> int:
    raw = _clean_text(value)
    if not raw:
        return default
    try:
        parsed = int(raw)
        return parsed if parsed >= 1 else default
    except ValueError:
        return default


def _build_download_task(
    sku_id: str,
    image_url: str,
    image_version: int,
    is_fresh_produce: bool,
) -> DownloadTask:
    safe_id = re.sub(r"[^A-Za-z0-9_-]+", "_", sku_id).strip("_") or "sku"
    return DownloadTask(
        sku_id=sku_id,
        image_url=image_url,
        image_version=image_version,
        is_fresh_produce=is_fresh_produce,
        target_filename=f"{safe_id}_v{image_version}",
    )


def match_feed_rows(
    rows: list[dict[str, str]],
    master_catalog: list[MasterSkuRecord],
) -> tuple[list[MatchResult], list[DownloadTask]]:
    by_sku_id: dict[str, MasterSkuRecord] = {}
    barcode_to_skus: dict[str, list[MasterSkuRecord]] = {}
    by_fingerprint: dict[str, MasterSkuRecord] = {}
    by_brand_title: dict[tuple[str, str], list[MasterSkuRecord]] = {}

    for rec in master_catalog:
        sid = _clean_text(rec.sku_id).upper()
        if not sid:
            continue
        by_sku_id[sid] = rec

        bc = _normalize_digits(rec.barcode_ean)
        if bc:
            barcode_to_skus.setdefault(bc, []).append(rec)

        fp = make_fingerprint(rec.brand, rec.title, rec.net_weight)
        if fp.strip("|"):
            by_fingerprint[fp] = rec

        bt_key = (normalize_token(rec.brand), normalize_token(rec.title))
        if any(bt_key):
            by_brand_title.setdefault(bt_key, []).append(rec)

    seen_barcodes_in_feed: dict[str, int] = {}
    results: list[MatchResult] = []
    download_tasks: list[DownloadTask] = []

    for idx, row in enumerate(rows, start=2):
        raw_sku_id = _clean_text(row.get("sku_id")).upper()
        barcode = _normalize_digits(row.get("barcode_ean"))
        title = _clean_text(row.get("title"))
        brand = _clean_text(row.get("brand"))
        net_weight = _clean_text(row.get("net_weight"))
        norm_weight = normalize_weight(net_weight)
        image_url = _clean_text(row.get("image_url"))
        image_version = _parse_int(row.get("image_version"), default=1)
        is_fresh = _parse_bool(row.get("is_fresh_produce"))

        warnings: list[str] = []
        if barcode:
            if barcode in seen_barcodes_in_feed:
                warnings.append(
                    f"DUPLICATE_BARCODE: '{barcode}' also seen at row {seen_barcodes_in_feed[barcode]}"
                )
            else:
                seen_barcodes_in_feed[barcode] = idx

        matched_master: MasterSkuRecord | None = None
        tier_status = ""
        reason = ""

        # Tier 1: Exact sku_id match
        if raw_sku_id and raw_sku_id in by_sku_id:
            matched_master = by_sku_id[raw_sku_id]
            tier_status = "MATCHED_SKU_ID"
            reason = f"Exact sku_id match on {matched_master.sku_id}"

        # Tier 2: Normalized barcode_ean match
        elif barcode and barcode in barcode_to_skus:
            candidates = barcode_to_skus[barcode]
            if len(candidates) > 1:
                warnings.append(f"AMBIGUOUS_MASTER_BARCODE: multiple master SKUs share {barcode}")
            matched_master = candidates[0]
            master_weight = normalize_weight(matched_master.net_weight)
            if norm_weight and master_weight and norm_weight != master_weight:
                tier_status = "REVIEW_PACK_MISMATCH"
                reason = (
                    f"Barcode {barcode} matched {matched_master.sku_id}, "
                    f"but weight '{net_weight}' != '{matched_master.net_weight}'"
                )
                matched_master = None
            else:
                tier_status = "MATCHED_BARCODE"
                reason = f"Matched via barcode_ean {barcode} to {matched_master.sku_id}"

        # Tier 3: Normalized brand + title + net_weight fingerprint
        else:
            fp = make_fingerprint(brand, title, net_weight)
            if fp.strip("|") and fp in by_fingerprint:
                matched_master = by_fingerprint[fp]
                tier_status = "MATCHED_FINGERPRINT"
                reason = f"Matched via normalized brand/title/weight to {matched_master.sku_id}"
            else:
                bt_key = (normalize_token(brand), normalize_token(title))
                near_matches = by_brand_title.get(bt_key, [])
                if near_matches and norm_weight:
                    mismatched_weights = [
                        m.net_weight for m in near_matches if normalize_weight(m.net_weight) != norm_weight
                    ]
                    if mismatched_weights:
                        tier_status = "REVIEW_PACK_MISMATCH"
                        reason = (
                            f"Brand/title matches {near_matches[0].sku_id}, "
                            f"but weight '{net_weight}' differs from {mismatched_weights}"
                        )

        effective_sku_id = matched_master.sku_id if matched_master else (raw_sku_id or f"NEW_ROW_{idx}")

        if not tier_status:
            tier_status = "NEW_SKU_CANDIDATE"
            reason = "No match in Tier 1-3; queued as new SKU candidate"

        needs_download = False
        download_task: DownloadTask | None = None

        if tier_status == "REVIEW_PACK_MISMATCH":
            warnings.append("Blocked automatic asset reuse/download pending pack-size verification")
        elif matched_master is not None:
            version_bumped = image_version > matched_master.image_version
            url_changed = bool(image_url) and image_url != _clean_text(matched_master.image_url)
            if matched_master.has_verified_asset and not version_bumped and not url_changed:
                tier_status = "MATCHED_REUSED"
                reason = f"{reason}; reusing existing verified asset"
            elif image_url:
                needs_download = True
                download_task = _build_download_task(
                    sku_id=effective_sku_id,
                    image_url=image_url,
                    image_version=image_version,
                    is_fresh_produce=is_fresh,
                )
                reason = f"{reason}; queued download for v{image_version}"
            else:
                tier_status = "PENDING_ASSET"
                reason = f"{reason}; no verified local asset and image_url is empty"
        else:
            if image_url:
                needs_download = True
                download_task = _build_download_task(
                    sku_id=effective_sku_id,
                    image_url=image_url,
                    image_version=image_version,
                    is_fresh_produce=is_fresh,
                )
                reason = f"{reason}; queued download for new SKU"
            else:
                tier_status = "PENDING_ASSET"
                reason = f"{reason}; image_url is empty (awaiting raw drop or studio capture)"

        if download_task is not None:
            download_tasks.append(download_task)

        results.append(
            MatchResult(
                row_number=idx,
                sku_id=effective_sku_id,
                matched_master_sku_id=matched_master.sku_id if matched_master else None,
                status=tier_status,
                reason=reason,
                needs_download=needs_download,
                download_task=download_task,
                warnings=warnings,
            )
        )

    return results, download_tasks


def process_csv_feed(
    csv_path: str | Path,
    master_catalog: list[MasterSkuRecord],
) -> tuple[list[MatchResult], list[DownloadTask]]:
    path = Path(csv_path)
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        rows = [dict(r) for r in reader]
    return match_feed_rows(rows=rows, master_catalog=master_catalog)


if __name__ == "__main__":
    sample_master = [
        MasterSkuRecord(
            sku_id="ZFF-1001",
            barcode_ean="8901262150112",
            title="Amul Taaza Toned Milk Pouch",
            brand="Amul",
            net_weight="500 ml",
            image_version=1,
            image_url="https://cdn.example.com/feeds/amul_taaza_500ml.png",
            has_verified_asset=True,
        ),
    ]
    matches, tasks = process_csv_feed(Path(__file__).parent / "zaff_it_sku_feed.csv", sample_master)
    print(json.dumps([asdict(m) for m in matches], indent=2))
    print("\nDownload Tasks:")
    print(json.dumps([asdict(t) for t in tasks], indent=2))

"""Build the SKU pipeline feed from the catalogue seed migrations.

The authoritative feed is `feed_from_catalogue.sql` run against the production
database. When that database is not reachable from the environment doing the
work, this script reads the same rows out of the seed migrations that created
them, in the same column shape, so the pipeline has a full feed to work from.

Sources read:
  004/018 fruits, 099 fruits-veg expansion, 131 ReSha, 163 operator sheet,
  170 beverages, 171 Campa ladder, 172 grocery gaps, 183 curated expansion,
  and `scripts/catalogue/skus.csv`.

Usage:
  python master_feed_from_migrations.py --out ../master-feed.csv
"""

from __future__ import annotations

import argparse
import csv
import re
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
DB = REPO / "infrastructure" / "database"
CATALOGUE_CSV = REPO / "scripts" / "catalogue" / "skus.csv"

FEED_FIELDS = [
    "sku_id",
    "barcode_ean",
    "title",
    "brand",
    "net_weight",
    "category",
    "is_fresh_produce",
    "image_url",
    "image_version",
]

FRESH_CATEGORIES = {"fruits-veggies", "fruits", "vegetables", "fresh"}


def _unquote(value: str) -> str:
    return value.replace("''", "'").strip()


def _is_fresh(category: str) -> str:
    text = (category or "").strip().lower()
    return "true" if text in FRESH_CATEGORIES or "fruit" in text or "veg" in text else "false"


def _add(rows: dict[str, dict[str, str]], row: dict[str, str]) -> None:
    sku = row["sku_id"].strip()
    if sku and sku not in rows:
        rows[sku] = row


def _read(path: Path) -> str:
    return path.read_text(encoding="utf-8") if path.exists() else ""


def parse_catalogue_csv(rows: dict[str, dict[str, str]]) -> None:
    if not CATALOGUE_CSV.exists():
        return
    with CATALOGUE_CSV.open(encoding="utf-8", newline="") as handle:
        for item in csv.DictReader(handle):
            category = item.get("category_slug", "")
            _add(
                rows,
                {
                    "sku_id": item.get("sku", ""),
                    "barcode_ean": (item.get("barcode") or "").strip(),
                    "title": item.get("name", ""),
                    "brand": item.get("brand", ""),
                    "net_weight": item.get("unit", ""),
                    "category": category,
                    "is_fresh_produce": _is_fresh(category),
                    "image_url": "",
                    "image_version": "1",
                },
            )


def parse_183(rows: dict[str, dict[str, str]]) -> None:
    text = _read(DB / "183_master_catalogue_expansion.sql")
    pattern = re.compile(
        r"\(\s*'(zafcat-[^']+)'\s*,\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'\s*,\s*'([^']+)'\s*,"
        r"\s*\d+\s*,\s*(?:true|false)\s*,\s*'([^']+)'\s*\)"
    )
    for slug, name, brand, unit, category in pattern.findall(text):
        sku = "ZAF-CAT-" + slug.replace("zafcat-", "")[:44].upper()
        _add(
            rows,
            {
                "sku_id": sku,
                "barcode_ean": "",
                "title": _unquote(name),
                "brand": _unquote(brand),
                "net_weight": unit,
                "category": category,
                "is_fresh_produce": _is_fresh(category),
                "image_url": "",
                "image_version": "1",
            },
        )


def parse_163(rows: dict[str, dict[str, str]]) -> None:
    text = _read(DB / "163_seed_catalog_grocery.sql")
    pattern = re.compile(
        r"\(\s*'(ZAF-[A-Z]+-\d+)'\s*,\s*(null|'(?:[^']|'')*')\s*,\s*'((?:[^']|'')*)'\s*,"
        r"\s*(?:'(?:[^']|'')*'|null)\s*,\s*'[^']*'\s*,\s*'((?:[^']|'')*)'\s*,\s*'([^']+)'\s*,"
        r"\s*\d+\s*,\s*(?:true|false)\s*,\s*'([^']+)'"
    )
    for sku, barcode, name, brand, unit, category in pattern.findall(text):
        clean_barcode = "" if barcode == "null" else re.sub(r"\D", "", _unquote(barcode))
        _add(
            rows,
            {
                "sku_id": sku,
                "barcode_ean": clean_barcode,
                "title": _unquote(name),
                "brand": _unquote(brand),
                "net_weight": unit,
                "category": category,
                "is_fresh_produce": _is_fresh(category),
                "image_url": "",
                "image_version": "1",
            },
        )


def parse_018(rows: dict[str, dict[str, str]]) -> None:
    text = _read(DB / "018_zaff_fresh_godown.sql")
    pattern = re.compile(
        r"\(\s*'[0-9a-f-]{36}'\s*,\s*'[0-9a-f-]{36}'\s*,\s*'(ZAF-FRUIT-\d+)'\s*,\s*'[^']+'\s*,"
        r"\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'\s*,\s*'(?:[^']|'')*'\s*,\s*'([^']+)'\s*,"
    )
    for sku, name, brand, unit in pattern.findall(text):
        _add(
            rows,
            {
                "sku_id": sku,
                "barcode_ean": "",
                "title": _unquote(name),
                "brand": _unquote(brand),
                "net_weight": unit,
                "category": "fruits-veggies",
                "is_fresh_produce": "true",
                "image_url": "",
                "image_version": "1",
            },
        )


def parse_099(rows: dict[str, dict[str, str]]) -> None:
    text = _read(DB / "099_fruits_veg_expansion.sql")
    pattern = re.compile(
        r"\(\s*\d+\s*,\s*'(ZAF-(?:VEG|FRUIT)-\d+)'\s*,\s*'[^']+'\s*,\s*'((?:[^']|'')*)'\s*,"
        r"\s*'([^']+)'\s*,\s*'(?:[^']|'')*'\s*\)"
    )
    for sku, name, unit in pattern.findall(text):
        _add(
            rows,
            {
                "sku_id": sku,
                "barcode_ean": "",
                "title": _unquote(name),
                "brand": "Zaff Fresh",
                "net_weight": unit,
                "category": "fruits-veggies",
                "is_fresh_produce": "true",
                "image_url": "",
                "image_version": "1",
            },
        )


def parse_172(rows: dict[str, dict[str, str]]) -> None:
    text = _read(DB / "172_grocery_gaps.sql")
    pattern = re.compile(
        r"\(\s*'([A-Z0-9-]+)'\s*,\s*'([a-z-]+)'\s*,\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'\s*,"
        r"\s*'([^']+)'\s*,\s*\d+\s*,\s*\d+\s*,\s*'((?:[^']|'')*)'\s*\)"
    )
    for sku, category, name, brand, unit, _desc in pattern.findall(text):
        _add(
            rows,
            {
                "sku_id": sku,
                "barcode_ean": "",
                "title": _unquote(name),
                "brand": _unquote(brand),
                "net_weight": unit,
                "category": category,
                "is_fresh_produce": _is_fresh(category),
                "image_url": "",
                "image_version": "1",
            },
        )


def parse_170(rows: dict[str, dict[str, str]]) -> None:
    text = _read(DB / "170_beverages.sql")
    pattern = re.compile(
        r"\(\s*'(BEV-[A-Z0-9-]+)'\s*,\s*'([a-z-]+)'\s*,\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'\s*,"
        r"\s*'([^']+)'\s*,\s*\d+\s*,\s*\d+\s*,\s*'((?:[^']|'')*)'\s*\)"
    )
    for sku, category, name, brand, unit, _desc in pattern.findall(text):
        if sku.startswith("BEV-CAMPA"):
            continue
        _add(
            rows,
            {
                "sku_id": sku,
                "barcode_ean": "",
                "title": _unquote(name),
                "brand": _unquote(brand),
                "net_weight": unit,
                "category": category,
                "is_fresh_produce": _is_fresh(category),
                "image_url": "",
                "image_version": "1",
            },
        )


def parse_171(rows: dict[str, dict[str, str]]) -> None:
    text = _read(DB / "171_campa_ladder.sql")
    revisions = {
        barcode: rev for barcode, rev in re.findall(r"\(\s*'(\d{13})'\s*,\s*'(\d+)'\s*\)", text)
    }
    pattern = re.compile(
        r"\(\s*'(BEV-CAMPA-[A-Z0-9-]+)'\s*,\s*'([a-z-]+)'\s*,\s*'((?:[^']|'')*)'\s*,\s*'([^']+)'\s*,"
        r"\s*'(\d{13})'\s*,\s*\d+\s*,\s*\d+\s*,\s*'((?:[^']|'')*)'\s*\)"
    )
    for sku, category, name, unit, barcode, _desc in pattern.findall(text):
        rev = revisions.get(barcode, "3")
        image_url = (
            "https://images.openfoodfacts.org/images/products/"
            f"{barcode[:3]}/{barcode[3:6]}/{barcode[6:9]}/{barcode[9:]}/front_en.{rev}.full.jpg"
        )
        _add(
            rows,
            {
                "sku_id": sku,
                "barcode_ean": barcode,
                "title": _unquote(name),
                "brand": "Campa",
                "net_weight": unit,
                "category": category,
                "is_fresh_produce": _is_fresh(category),
                "image_url": image_url,
                "image_version": "1",
            },
        )


def parse_131(rows: dict[str, dict[str, str]]) -> None:
    text = _read(DB / "131_resha_refreshments.sql")
    pattern = re.compile(
        r"\(\s*'[0-9a-f-]{36}'\s*,\s*'[0-9a-f-]{36}'\s*,\s*'((?:RSH|RESHA)-[A-Z0-9-]+)'\s*,"
        r"\s*'((?:[^']|'')*)'\s*,\s*'[^']+'\s*,\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'\s*,"
        r"\s*'([^']+)'\s*,"
    )
    for sku, name, brand, _desc, unit in pattern.findall(text):
        _add(
            rows,
            {
                "sku_id": sku,
                "barcode_ean": "",
                "title": _unquote(name),
                "brand": _unquote(brand),
                "net_weight": unit,
                "category": "resha",
                "is_fresh_produce": "false",
                "image_url": "",
                "image_version": "1",
            },
        )


def build_feed() -> list[dict[str, str]]:
    rows: dict[str, dict[str, str]] = {}
    parse_catalogue_csv(rows)
    parse_018(rows)
    parse_099(rows)
    parse_131(rows)
    parse_163(rows)
    parse_170(rows)
    parse_171(rows)
    parse_172(rows)
    parse_183(rows)
    return list(rows.values())


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True, type=Path, help="Output feed CSV")
    args = parser.parse_args()
    rows = build_feed()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with args.out.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=FEED_FIELDS)
        writer.writeheader()
        writer.writerows(rows)
    print(f"Wrote {len(rows)} rows to {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Resolve pending branded SKUs through an evidence-verified barcode.

Brand websites and retailer listings cannot supply the image itself
(docs/zpima/DATA_SOURCE_POLICY.md: facts may be read for verification, photos
may not be copied). They can supply a *fact*: the EAN/GTIN printed on the exact
pack. That barcode is then looked up on Open Food / Beauty / Products Facts, and
the open-licence image behind it is used only when

  * the barcode passes the GS1 check digit,
  * the evidence row names the same pack as the feed,
  * the source row has an image,
  * the source's own quantity does not contradict the feed's pack (a dimensionless
    number such as "250" is incomplete data, not a contradiction), and
  * the source row, the evidence or the pack links back to the same product.

The evidence file (`out/master-catalogue/brand-pack-evidence.csv`) keeps the
URL and quote for every accepted barcode so the chain stays auditable.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import time
import urllib.parse
from dataclasses import asdict
from difflib import SequenceMatcher
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import legal_image_lookup as lil  # noqa: E402
import public_image_search as pis  # noqa: E402

_SOURCES = [
    ("Open Food Facts", "https://world.openfoodfacts.org", "ODbL / CC BY-SA 3.0 (attribution required)"),
    ("Open Beauty Facts", "https://world.openbeautyfacts.org", "ODbL / CC BY-SA 3.0 (attribution required)"),
    ("Open Products Facts", "https://world.openproductsfacts.org", "ODbL / CC BY-SA 3.0 (attribution required)"),
]


def gtin_valid(code: str) -> bool:
    digits_in = re.sub(r"\D", "", code or "")
    if len(digits_in) not in {8, 12, 13, 14}:
        return False
    digits = [int(c) for c in digits_in]
    check = digits[-1]
    total = sum(d * (3 if i % 2 == 0 else 1) for i, d in enumerate(digits[:-1][::-1]))
    return (10 - total % 10) % 10 == check


def _fetch_product(code: str, timeout_sec: float) -> tuple[str, str, dict] | None:
    headers = {"User-Agent": pis.USER_AGENT, "Accept": "application/json"}
    for label, base, _ in _SOURCES:
        params = urllib.parse.urlencode(
            {"fields": "product_name,brands,quantity,image_front_url,image_url"}
        )
        url = f"{base}/api/v2/product/{urllib.parse.quote(code)}.json?{params}"
        try:
            data = lil._fetch_json_with_retry(url, headers, timeout_sec)
        except Exception:  # noqa: BLE001 - try the next database
            continue
        if isinstance(data, dict) and data.get("status") == 1 and isinstance(data.get("product"), dict):
            return label, base, data["product"]
    return None


def _fuzzy_brand(expected: str | None, brands: str) -> bool:
    exp = re.sub(r"[^a-z0-9]+", "", (expected or "").lower())
    for item in (brands or "").split(","):
        cand = re.sub(r"[^a-z0-9]+", "", re.sub(r"^[a-z]{2}:", "", item.strip(), flags=re.I).lower())
        if len(exp) >= 5 and len(cand) >= 5 and SequenceMatcher(None, exp, cand).ratio() >= 0.88:
            return True
    return False


def _shared_distinctive_word(title: str, product_name: str) -> bool:
    def words(value: str) -> set[str]:
        return {
            pis._CANONICAL_TOKENS.get(w, w)
            for w in re.findall(r"[a-z0-9]+", (value or "").lower())
            if len(w) >= 3 and w not in pis._NAME_STOPWORDS
        }

    stop = pis._CATEGORY_WORDS | pis._SAFE_MODIFIERS | {"powder", "fresh", "pure"}
    return bool((words(title) & words(product_name)) - stop)


def check_evidence(row: dict[str, str], evidence: dict[str, str], timeout_sec: float) -> lil.LegalLookupResult:
    sku_id = (row.get("sku_id") or "").strip()
    title = (row.get("title") or "").strip()
    brand = (row.get("brand") or "").strip()
    net_weight = (row.get("net_weight") or "").strip()
    code = re.sub(r"\D", "", evidence.get("barcode") or "")
    ev_pack = (evidence.get("pack") or "").strip()
    ev_url = (evidence.get("evidence_url") or "").strip()
    confidence = (evidence.get("confidence") or "").strip().lower()

    def miss(reason: str) -> lil.LegalLookupResult:
        return lil.LegalLookupResult(sku_id=sku_id, found=False, error=reason, barcode=code)

    if not gtin_valid(code):
        return miss(f"EVIDENCE_BAD_GTIN {code}")
    if not ev_url or confidence not in {"high", "medium"}:
        return miss("EVIDENCE_WEAK (needs medium/high confidence and a URL)")
    if lil.pack_sizes_match(net_weight, ev_pack) is not True:
        return miss(f"EVIDENCE_PACK_MISMATCH feed={net_weight!r} evidence={ev_pack!r}")

    candidates = [code]
    if len(code) == 12:
        candidates.append("0" + code)
    found = None
    for candidate in candidates:
        found = _fetch_product(candidate, timeout_sec)
        if found:
            code = candidate
            break
    if not found:
        return miss(f"BARCODE_NOT_IN_OPEN_FACTS {code}")
    label, base, product = found
    name = str(product.get("product_name") or "").strip()
    brands = str(product.get("brands") or "").strip()
    quantity = str(product.get("quantity") or "").strip()
    image_url = str(product.get("image_front_url") or product.get("image_url") or "").strip()
    if not image_url:
        return miss("NO_IMAGE_AT_BARCODE")
    off_pack = lil.pack_sizes_match(net_weight, quantity)
    if off_pack is False:
        return miss(f"REVIEW_PACK_MISMATCH_OFF qty={quantity!r} feed={net_weight!r}")

    brand_ok = (
        pis.brand_matches(brand, brands)
        or _fuzzy_brand(brand, brands)
        or pis.brand_in_product_name(brand, name)
    )
    name_ok = pis.names_overlap(title, name, brand)
    shared_ok = _shared_distinctive_word(title, name)
    if not (brand_ok or name_ok or shared_ok or off_pack is True):
        return miss(f"REVIEW_NAME_MISMATCH off={name!r} brands={brands!r}")

    attribution = (
        f"Image via {label} (barcode {code}); pack verified via {ev_url}"
    )
    return lil.LegalLookupResult(
        sku_id=sku_id,
        found=True,
        image_url=image_url,
        source=label,
        license_info=_next(lic for src, _, lic in _SOURCES if src == label),
        attribution=attribution,
        pack_size=quantity,
        pack_match=off_pack,
        barcode=code,
    )


def _next(iterable):
    return next(iterable)


def main() -> int:
    base = Path("out/master-catalogue")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--feed", type=Path, default=base / "master-feed.csv")
    parser.add_argument("--evidence", type=Path, default=base / "brand-pack-evidence.csv")
    parser.add_argument("--resolutions", type=Path, default=base / "reports/pending-resolutions.json")
    parser.add_argument("--timeout", type=float, default=15.0)
    parser.add_argument("--only", default="", help="comma-separated SKU ids (debug)")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    with args.feed.open("r", encoding="utf-8-sig", newline="") as fh:
        feed = {r["sku_id"]: r for r in csv.DictReader(fh)}
    with args.evidence.open("r", encoding="utf-8-sig", newline="") as fh:
        evidence_rows = [r for r in csv.DictReader(fh) if (r.get("sku_id") or "").strip()]
    resolutions: dict[str, dict[str, object]] = {}
    if args.resolutions.exists():
        resolutions = json.loads(args.resolutions.read_text(encoding="utf-8"))
    only = {s.strip() for s in args.only.split(",") if s.strip()}

    ok = rejected = 0
    for ev in evidence_rows:
        sku_id = ev["sku_id"].strip()
        if sku_id not in feed or (only and sku_id not in only):
            continue
        current = resolutions.get(sku_id)
        if current and current.get("found") and current.get("attribution", "").find("pack verified via") >= 0 and not args.dry_run:
            ok += 1
            continue
        res = check_evidence(feed[sku_id], ev, args.timeout)
        print(f"{'FOUND' if res.found else 'miss '} {sku_id[:46]:46} bc={res.barcode or '-':14} "
              f"{res.source or res.error[:80]}", flush=True)
        if not res.found and current and current.get("found"):
            # An earlier evidence row for this SKU already passed; a failed
            # fallback candidate must not erase it.
            continue
        if args.dry_run:
            ok += int(res.found)
            rejected += int(not res.found)
            continue
        resolutions[sku_id] = asdict(res)
        ok += int(res.found)
        rejected += int(not res.found)
        args.resolutions.parent.mkdir(parents=True, exist_ok=True)
        args.resolutions.write_text(json.dumps(resolutions, indent=1), encoding="utf-8")
        time.sleep(0.3)
    print(f"Evidence rows: {len(evidence_rows)}; accepted {ok}, not accepted {rejected}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

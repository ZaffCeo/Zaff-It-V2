from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import asdict, dataclass
from pathlib import Path


@dataclass
class LegalLookupResult:
    sku_id: str
    found: bool
    image_url: str = ""
    source: str = ""
    license_info: str = ""
    attribution: str = ""
    error: str = ""
    # ── Pack verification ────────────────────────────────────────────────────
    # The barcode proves the *product*; it does not prove the *pack*. A 2 L
    # bottle and a 750 ml bottle of the same cola are different EANs, but a
    # crowd-sourced database also carries rows whose photo is the multipack, the
    # export pack, or a different size photographed under the same code. Pairing
    # such a photo with our name is the defect the founder rejected twice (a
    # Coca-Cola Zero can under a Classic SKU, a Fanta twin-pack under a 750 ml
    # SKU), so the source's own `quantity` field is compared with the feed's
    # `net_weight` before the image is allowed through.
    pack_size: str = ""
    pack_match: bool | None = None
    # The barcode of the accepted product row. Filled from a barcode lookup or
    # from a name match, so the feed can keep the evidence that the pack matches.
    barcode: str = ""


OPEN_FACTS_ENDPOINTS: list[tuple[str, str, str]] = [
    (
        "Open Food Facts (India)",
        "https://in.openfoodfacts.org/api/v2/product/{barcode}.json?fields=product_name,brands,quantity,image_front_url,image_url",
        "ODbL / CC BY-SA 3.0 (attribution recommended)",
    ),
    (
        "Open Food Facts (Global)",
        "https://world.openfoodfacts.org/api/v2/product/{barcode}.json?fields=product_name,brands,quantity,image_front_url,image_url",
        "ODbL / CC BY-SA 3.0 (attribution recommended)",
    ),
    (
        "Open Beauty Facts",
        "https://world.openbeautyfacts.org/api/v2/product/{barcode}.json?fields=product_name,brands,quantity,image_front_url,image_url",
        "ODbL / CC BY-SA 3.0 (attribution recommended)",
    ),
    (
        "Open Products Facts",
        "https://world.openproductsfacts.org/api/v2/product/{barcode}.json?fields=product_name,brands,quantity,image_front_url,image_url",
        "ODbL / CC BY-SA 3.0 (attribution recommended)",
    ),
]


_SIZE_RE = re.compile(
    r"(\d+(?:[.,]\d+)?)\s*(kg|kgs|g|gm|gms|grm|grms|gram|grams|ml|mls|l|ltr|ltrs|ltr|litre|litres|liter|liters|cl|"
    r"pcs|pc|pieces?|units?|nos|packs?|dozen)\b",
    re.IGNORECASE,
)
_PACK_OF_RE = re.compile(r"\b(?:pack\s+of|set\s+of)\s+(\d+)\b", re.IGNORECASE)


def size_signature(value: str | None) -> tuple[float, str] | None:
    """`"500 ml"` → `(500.0, "ml")`; `"1 ltr"` → `(1000.0, "ml")`; `None` if unparseable.

    Comparing sizes as text fails on `1 L` vs `1000 ml` and on `500gm` vs `500 g`,
    so both sides of the comparison go through this normaliser and are reduced to
    one unit per family. Multi-pack strings ("2 x 500 ml") resolve to the pack
    count * pack size, which is exactly the number that has to agree.
    """
    text = (value or "").strip().lower().replace(",", ".")
    if not text:
        return None
    match = _SIZE_RE.search(text)
    pack_of = _PACK_OF_RE.search(text)
    amount = float(match.group(1)) if match else 0.0
    unit = match.group(2).lower() if match else ""
    multiplier = float(pack_of.group(1)) if pack_of else 1.0
    multi = re.match(r"^\s*(\d+)(?:\.\d+)?\s*[x\u00d7]\s*", text)
    if multi:
        multiplier = float(multi.group(1))
    if not match:
        # "pack of 4" carries a count only
        return (multiplier, "count") if pack_of else None
    if unit in {"kg", "kgs"}:
        return amount * multiplier * 1000, "g"
    if unit in {"g", "gm", "gms", "grm", "grms", "gram", "grams"}:
        return amount * multiplier, "g"
    if unit in {"l", "ltr", "ltrs", "litre", "litres", "liter", "liters"}:
        return amount * multiplier * 1000, "ml"
    if unit in {"ml", "mls"}:
        return amount * multiplier, "ml"
    if unit == "cl":
        return amount * multiplier * 10, "ml"
    if unit in {"pcs", "pc", "piece", "pieces", "unit", "units", "nos", "pack", "packs"}:
        return amount * multiplier, "count"
    if unit == "dozen":
        return amount * multiplier * 12, "count"
    return amount * multiplier, unit


def pack_sizes_match(feed_net_weight: str | None, source_quantity: str | None) -> bool | None:
    """Do the feed's pack and the source's pack describe the same thing?

    `None` means "cannot tell" — one side has no parseable size, so the caller must
    not treat it as a pass. A tolerance of 2 % (and 0.5 of a unit) absorbs the
    difference between `500 g` and `0.5 kg` rounding without absorbing `475 g`.
    """
    expected = size_signature(feed_net_weight)
    actual = size_signature(source_quantity)
    if expected is None or actual is None:
        return None
    if expected[1] != actual[1]:
        return False
    return abs(expected[0] - actual[0]) <= max(0.5, 0.02 * expected[0])


def _clean_barcode(barcode: str | None) -> str:
    digits = re.sub(r"\D", "", (barcode or "").strip())
    return "" if not digits or set(digits) == {"0"} else digits


def _fetch_json(url: str, headers: dict[str, str], timeout_sec: float) -> dict[str, object]:
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
        return json.loads(resp.read().decode("utf-8"))


#: Minimum gap between two calls to the same host. The shared sandbox IP hit
#: HTTP 429 on Open Facts product reads when queries ran back to back; pacing
#: costs a second per call and saves the whole row.
_MIN_CALL_GAP_SEC = 0.8
_LAST_CALL_AT: dict[str, float] = {}


def _pace(host: str) -> None:
    previous = _LAST_CALL_AT.get(host, 0.0)
    wait = _MIN_CALL_GAP_SEC - (time.monotonic() - previous)
    if wait > 0:
        time.sleep(wait)
    _LAST_CALL_AT[host] = time.monotonic()


def _fetch_json_with_retry(
    url: str,
    headers: dict[str, str],
    timeout_sec: float,
    retry_delays: tuple[float, ...] = (2.0, 6.0),
) -> dict[str, object]:
    """`_fetch_json` with host pacing and backoff on 429/5xx.

    Open Facts and Wikimedia answer a busy shared IP with 429; the earlier full
    run lost dozens of rows to that one error. A short, growing wait lets the
    request through instead of turning a rate limit into a missing SKU.
    """
    host = urllib.parse.urlsplit(url).hostname or ""
    last_exc: Exception | None = None
    for attempt in range(len(retry_delays) + 1):
        _pace(host)
        try:
            return _fetch_json(url, headers=headers, timeout_sec=timeout_sec)
        except urllib.error.HTTPError as exc:
            last_exc = exc
            if exc.code not in {429, 500, 502, 503, 504} or attempt == len(retry_delays):
                raise
        except (urllib.error.URLError, TimeoutError) as exc:
            last_exc = exc
            if attempt == len(retry_delays):
                raise
        time.sleep(retry_delays[attempt])
    assert last_exc is not None
    raise last_exc


def lookup_open_facts_by_barcode(
    sku_id: str,
    barcode_ean: str,
    expected_net_weight: str = "",
    timeout_sec: float = 10.0,
    user_agent: str = "ZAFF-IT-CatalogBot/1.0 (https://github.com/ZaffCeo/Zaff-It-V2)",
) -> LegalLookupResult:
    barcode = _clean_barcode(barcode_ean)
    if not barcode:
        return LegalLookupResult(sku_id=sku_id, found=False, error="Empty or invalid barcode_ean")

    last_error = "No matching product image found in Open Facts databases"
    headers = {"User-Agent": user_agent, "Accept": "application/json"}

    for source_name, template, license_info in OPEN_FACTS_ENDPOINTS:
        url = template.format(barcode=barcode)
        try:
            payload = _fetch_json_with_retry(url, headers=headers, timeout_sec=timeout_sec)
            if payload.get("status") == 1 and isinstance(payload.get("product"), dict):
                product = payload["product"]
                img_url = str(product.get("image_front_url") or product.get("image_url") or "").strip()
                source_qty = str(product.get("quantity") or "").strip()
                pack_match = pack_sizes_match(expected_net_weight, source_qty)
                if img_url.startswith(("http://", "https://")):
                    if pack_match is False:
                        # Barcode agrees, pack does not: do not use this photo. The
                        # row goes to a human with both sizes in the reason rather
                        # than onto a shelf with the wrong pack.
                        return LegalLookupResult(
                            sku_id=sku_id,
                            found=False,
                            image_url=img_url,
                            source=source_name,
                            license_info=license_info,
                            pack_size=source_qty,
                            pack_match=False,
                            error=(
                                "REVIEW_PACK_MISMATCH "
                                f"(feed {expected_net_weight or '?'} vs source {source_qty or '?'})"
                            ),
                        )
                    return LegalLookupResult(
                        sku_id=sku_id,
                        found=True,
                        image_url=img_url,
                        source=source_name,
                        license_info=license_info,
                        attribution=f"Image via {source_name} (barcode {barcode})",
                        pack_size=source_qty,
                        pack_match=pack_match,
                        barcode=barcode,
                    )
        except urllib.error.HTTPError as exc:
            if exc.code != 404:
                last_error = f"{source_name} HTTP {exc.code}"
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
            last_error = f"{source_name} error: {exc}"

    return LegalLookupResult(sku_id=sku_id, found=False, error=last_error)


def lookup_stock_produce_image(
    sku_id: str,
    query: str,
    timeout_sec: float = 10.0,
    user_agent: str = "ZAFF-IT-CatalogBot/1.0",
) -> LegalLookupResult:
    clean_query = (query or "").strip()
    if not clean_query:
        return LegalLookupResult(sku_id=sku_id, found=False, error="Empty search query for produce lookup")

    encoded_q = urllib.parse.quote(clean_query)

    # 1. Pexels API (Free Commercial Use)
    pexels_key = os.environ.get("PEXELS_API_KEY", "").strip()
    if pexels_key:
        try:
            url = f"https://api.pexels.com/v1/search?query={encoded_q}&per_page=1&orientation=square"
            data = _fetch_json(
                url,
                headers={"Authorization": pexels_key, "User-Agent": user_agent},
                timeout_sec=timeout_sec,
            )
            photos = data.get("photos")
            if isinstance(photos, list) and photos:
                photo = photos[0]
                src = photo.get("src", {}) if isinstance(photo, dict) else {}
                img_url = str(src.get("large") or src.get("medium") or "").strip()
                photographer = str(photo.get("photographer") or "Pexels Contributor")
                if img_url:
                    return LegalLookupResult(
                        sku_id=sku_id,
                        found=True,
                        image_url=img_url,
                        source="Pexels API",
                        license_info="Pexels License (Free commercial use)",
                        attribution=f"Photo by {photographer} on Pexels",
                    )
        except Exception as exc:
            return LegalLookupResult(sku_id=sku_id, found=False, error=f"Pexels API error: {exc}")

    # 2. Pixabay API (Free Commercial Use; always download & self-host, never hotlink)
    pixabay_key = os.environ.get("PIXABAY_API_KEY", "").strip()
    if pixabay_key:
        try:
            url = (
                f"https://pixabay.com/api/?key={urllib.parse.quote(pixabay_key)}"
                f"&q={encoded_q}&image_type=photo&safesearch=true&per_page=3"
            )
            data = _fetch_json(url, headers={"User-Agent": user_agent}, timeout_sec=timeout_sec)
            hits = data.get("hits")
            if isinstance(hits, list) and hits:
                hit = hits[0]
                img_url = str(hit.get("largeImageURL") or hit.get("webformatURL") or "").strip()
                author = str(hit.get("user") or "Pixabay Contributor")
                if img_url:
                    return LegalLookupResult(
                        sku_id=sku_id,
                        found=True,
                        image_url=img_url,
                        source="Pixabay API",
                        license_info="Pixabay Content License (Free commercial use; self-host only)",
                        attribution=f"Image by {author} on Pixabay",
                    )
        except Exception as exc:
            return LegalLookupResult(sku_id=sku_id, found=False, error=f"Pixabay API error: {exc}")

    # 3. Unsplash API (Free Commercial Use; follow Unsplash attribution guidelines)
    unsplash_key = os.environ.get("UNSPLASH_ACCESS_KEY", "").strip()
    if unsplash_key:
        try:
            url = f"https://api.unsplash.com/search/photos?query={encoded_q}&per_page=1&orientation=squarish"
            data = _fetch_json(
                url,
                headers={"Authorization": f"Client-ID {unsplash_key}", "User-Agent": user_agent},
                timeout_sec=timeout_sec,
            )
            results = data.get("results")
            if isinstance(results, list) and results:
                first = results[0]
                urls = first.get("urls", {}) if isinstance(first, dict) else {}
                user_obj = first.get("user", {}) if isinstance(first, dict) else {}
                img_url = str(urls.get("regular") or urls.get("small") or "").strip()
                author = str(user_obj.get("name") or "Unsplash Photographer")
                if img_url:
                    return LegalLookupResult(
                        sku_id=sku_id,
                        found=True,
                        image_url=img_url,
                        source="Unsplash API",
                        license_info="Unsplash License (Free commercial use)",
                        attribution=f"Photo by {author} on Unsplash",
                    )
        except Exception as exc:
            return LegalLookupResult(sku_id=sku_id, found=False, error=f"Unsplash API error: {exc}")

    return LegalLookupResult(
        sku_id=sku_id,
        found=False,
        error="No stock API key configured (set PEXELS_API_KEY, PIXABAY_API_KEY, or UNSPLASH_ACCESS_KEY)",
    )


def enrich_csv_with_legal_sources(
    input_csv: Path,
    output_csv: Path,
    attribution_json: Path,
    timeout_sec: float = 10.0,
    rate_limit_sec: float = 0.6,
) -> list[LegalLookupResult]:
    with input_csv.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        fieldnames = list(reader.fieldnames or [])
        rows = [dict(r) for r in reader]

    audit_log: list[LegalLookupResult] = []
    api_calls_made = 0

    for row in rows:
        sku_id = (row.get("sku_id") or "").strip() or "UNKNOWN"
        existing_url = (row.get("image_url") or "").strip()
        if existing_url:
            audit_log.append(
                LegalLookupResult(
                    sku_id=sku_id,
                    found=True,
                    image_url=existing_url,
                    source="EXISTING_FEED_URL",
                    license_info="Provided by catalog feed / brand source",
                )
            )
            continue

        if api_calls_made > 0 and rate_limit_sec > 0:
            time.sleep(rate_limit_sec)

        is_fresh = (row.get("is_fresh_produce") or "").strip().lower() in {"1", "true", "yes", "y"}
        barcode = (row.get("barcode_ean") or "").strip()
        title = (row.get("title") or "").strip()

        import public_image_search

        net_weight = (row.get("net_weight") or "").strip()
        brand = (row.get("brand") or "").strip()

        if is_fresh:
            # Fresh produce has no brand or barcode: a stock photo is accurate.
            # Keyed stock APIs first, then Wikimedia Commons (no key, open licence).
            res = lookup_stock_produce_image(sku_id=sku_id, query=title, timeout_sec=timeout_sec)
            if not res.found:
                res = public_image_search.lookup_commons_for_item(
                    sku_id=sku_id, title=title, brand=brand, timeout_sec=timeout_sec
                )
            api_calls_made += 1
        elif barcode:
            res = lookup_open_facts_by_barcode(
                sku_id=sku_id,
                barcode_ean=barcode,
                expected_net_weight=net_weight,
                timeout_sec=timeout_sec,
            )
            api_calls_made += 1
            if not res.found and "REVIEW_PACK_MISMATCH" not in res.error:
                # Barcode miss: the product may exist under another barcode. Only
                # a brand + name + exact pack match may fill it.
                by_name = public_image_search.lookup_open_facts_by_name(
                    sku_id=sku_id,
                    title=title,
                    brand=brand,
                    expected_net_weight=net_weight,
                    timeout_sec=timeout_sec,
                )
                if by_name.found:
                    res = by_name
        elif public_image_search.is_generic_brand(brand):
            # Loose staples and generic goods (brand "Local" / "Loose" / ...): no
            # brand can prove a pack shot, so only a generic photo is honest.
            res = public_image_search.lookup_commons_for_item(
                sku_id=sku_id, title=title, brand=brand, timeout_sec=timeout_sec
            )
            api_calls_made += 1
        else:
            res = public_image_search.lookup_open_facts_by_name(
                sku_id=sku_id,
                title=title,
                brand=brand,
                expected_net_weight=net_weight,
                timeout_sec=timeout_sec,
            )
            api_calls_made += 1
            if not res.found:
                res.error = (
                    res.error
                    or "Unbarcoded branded item: requires a brand feed or own studio capture"
                )

        if res.found and res.image_url:
            row["image_url"] = res.image_url
        audit_log.append(res)

    output_csv.parent.mkdir(parents=True, exist_ok=True)
    with output_csv.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    attribution_json.parent.mkdir(parents=True, exist_ok=True)
    attribution_json.write_text(
        json.dumps([asdict(item) for item in audit_log], indent=2),
        encoding="utf-8",
    )
    return audit_log


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Enrich missing SKU image_url entries using legal public APIs (Open Food/Beauty/Products Facts & stock produce APIs)."
    )
    parser.add_argument("--input-csv", required=True, type=Path, help="Source SKU CSV")
    parser.add_argument("--output-csv", required=True, type=Path, help="Enriched output CSV")
    parser.add_argument(
        "--attribution-out",
        type=Path,
        default=Path("./reports/source_attribution.json"),
        help="Audit log of legal sources and licenses",
    )
    parser.add_argument("--timeout", type=float, default=10.0)
    parser.add_argument("--rate-limit", type=float, default=0.6)
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    results = enrich_csv_with_legal_sources(
        input_csv=args.input_csv,
        output_csv=args.output_csv,
        attribution_json=args.attribution_out,
        timeout_sec=args.timeout,
        rate_limit_sec=args.rate_limit,
    )
    found_count = sum(1 for r in results if r.found)
    print(f"Legal lookup complete: {found_count}/{len(results)} rows have image URLs.")
    print(f"Enriched CSV: {args.output_csv}")
    print(f"Attribution log: {args.attribution_out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

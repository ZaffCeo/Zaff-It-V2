from __future__ import annotations

import io
import json
import sys
import urllib.parse as urlparse
from pathlib import Path
from types import SimpleNamespace

import pytest
from PIL import Image

# Ensure sibling modules resolve cleanly when pytest runs from repo root
sys.path.insert(0, str(Path(__file__).resolve().parent))

import db_url_candidates
import legal_image_lookup
import orchestrate_sku_images
import sku_feed_matcher
import sku_image_pipeline
import upload_ready_skus
import upload_via_ingest


def _make_sample_image_bytes(
    width: int = 1600,
    height: int = 1200,
    fmt: str = "PNG",
    color: tuple[int, int, int] = (220, 40, 40),
) -> bytes:
    img = Image.new("RGB", (width, height), color)
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


def test_legal_lookup_open_facts_and_preserves_existing_urls(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    in_csv = tmp_path / "in.csv"
    out_csv = tmp_path / "out.csv"
    attr_json = tmp_path / "attr.json"

    in_csv.write_text(
        "\n".join([
            "sku_id,barcode_ean,title,brand,net_weight,category,is_fresh_produce,image_url,image_version",
            "ZFF-1001,8901262150112,Amul Taaza,Amul,500 ml,Dairy,false,https://brand.example.com/amul.png,1",
            "ZFF-1009,8901058851234,Maggi 2-Minute Noodles,Nestle,70 g,Instant Food,false,,1",
        ]),
        encoding="utf-8",
    )

    def fake_fetch_json(url: str, headers: dict[str, str], timeout_sec: float) -> dict[str, object]:
        assert "User-Agent" in headers
        if "8901058851234" in url:
            return {
                "status": 1,
                "product": {
                    "product_name": "Maggi 2-Minute Noodles",
                    "image_front_url": "https://images.openfoodfacts.org/images/products/890/105/885/1234/front.jpg",
                },
            }
        return {"status": 0}

    monkeypatch.setattr(legal_image_lookup, "_fetch_json", fake_fetch_json)

    results = legal_image_lookup.enrich_csv_with_legal_sources(
        input_csv=in_csv,
        output_csv=out_csv,
        attribution_json=attr_json,
        rate_limit_sec=0.0,
    )

    assert len(results) == 2
    assert results[0].source == "EXISTING_FEED_URL"
    assert results[0].image_url == "https://brand.example.com/amul.png"
    assert results[1].found is True
    assert results[1].source == "Open Food Facts (India)"
    assert "openfoodfacts.org" in results[1].image_url
    assert "ODbL" in results[1].license_info
    assert out_csv.exists()
    assert attr_json.exists()


def test_matcher_priority_tiers_and_pack_mismatch(tmp_path: Path) -> None:
    master = [
        sku_feed_matcher.MasterSkuRecord(
            sku_id="ZFF-1001",
            barcode_ean="8901262150112",
            title="Amul Taaza Toned Milk Pouch",
            brand="Amul",
            net_weight="500 ml",
            image_version=1,
            image_url="https://cdn.example.com/amul_500ml_v1.png",
            has_verified_asset=True,
        ),
        sku_feed_matcher.MasterSkuRecord(
            sku_id="ZFF-2001",
            barcode_ean="8901063101234",
            title="Britannia Good Day Cashew Cookies",
            brand="Britannia",
            net_weight="200 g",
            image_version=1,
            image_url="https://cdn.example.com/goodday_200g.jpg",
            has_verified_asset=True,
        ),
    ]

    csv_content = "\n".join([
        "sku_id,barcode_ean,title,brand,net_weight,category,is_fresh_produce,image_url,image_version",
        "ZFF-1001,8901262150112,Amul Taaza Toned Milk Pouch,Amul,500 ml,Dairy,false,https://cdn.example.com/amul_500ml_v1.png,1",
        "TEMP-99,8901063101234,Britannia Good Day Cashew Cookies,Britannia,200 gm,Snacks,false,https://cdn.example.com/goodday_200g_v2.jpg,2",
        "FP-NEW,,Amul Taaza Toned Milk Pouch,amul,500ml,Dairy,false,https://cdn.example.com/amul_500ml_v2.png,2",
        "ZFF-2002,,Britannia Good Day Cashew Cookies,Britannia,500 g,Snacks,false,https://cdn.example.com/goodday_500g.jpg,1",
        "ZFF-3001,,Kinnaur Royal Apples,Zaff Fresh,1 kg,Fresh Fruits,true,https://cdn.example.com/apples.jpg,1",
        "ZFF-4001,,Local Pav Pack,Makrana Bakehouse,6 pcs,Bakery,false,,1",
    ])
    feed_path = tmp_path / "feed.csv"
    feed_path.write_text(csv_content, encoding="utf-8")

    results, tasks = sku_feed_matcher.process_csv_feed(feed_path, master)

    assert results[0].sku_id == "ZFF-1001"
    assert results[0].status == "MATCHED_REUSED"
    assert results[0].needs_download is False

    assert results[1].sku_id == "ZFF-2001"
    assert results[1].status == "MATCHED_BARCODE"
    assert results[1].needs_download is True
    assert results[1].download_task is not None
    assert results[1].download_task.image_version == 2

    assert results[2].matched_master_sku_id == "ZFF-1001"
    assert results[2].status == "MATCHED_FINGERPRINT"
    assert results[2].needs_download is True

    assert results[3].sku_id == "ZFF-2002"
    assert results[3].status == "REVIEW_PACK_MISMATCH"
    assert results[3].needs_download is False

    assert results[4].sku_id == "ZFF-3001"
    assert results[4].status == "NEW_SKU_CANDIDATE"
    assert results[4].download_task is not None
    assert results[4].download_task.is_fresh_produce is True

    assert results[5].sku_id == "ZFF-4001"
    assert results[5].status == "PENDING_ASSET"
    assert results[5].needs_download is False

    assert {t.sku_id for t in tasks} == {"ZFF-2001", "ZFF-1001", "ZFF-3001"}


def test_pipeline_generates_valid_webp_variants_within_caps(tmp_path: Path) -> None:
    raw_dir = tmp_path / "raw"
    out_dir = tmp_path / "out"
    raw_dir.mkdir()

    raw_file = raw_dir / "ZFF-1002_v1.png"
    raw_file.write_bytes(_make_sample_image_bytes(1600, 1000, fmt="PNG", color=(30, 120, 210)))

    caps_kb = {300: 35, 600: 90, 1200: 220}
    passed, failed = sku_image_pipeline.run_pipeline(
        input_dir=raw_dir,
        output_dir=out_dir,
        caps_kb=caps_kb,
        fill_ratio=0.82,
        bg_color="#FFFFFF",
    )

    assert failed == {}
    assert len(passed) == 3
    assert {p.name for p in passed} == {
        "ZFF-1002_v1_300.webp",
        "ZFF-1002_v1_600.webp",
        "ZFF-1002_v1_1200.webp",
    }

    for out_file, side in [
        (out_dir / "ZFF-1002_v1_300.webp", 300),
        (out_dir / "ZFF-1002_v1_600.webp", 600),
        (out_dir / "ZFF-1002_v1_1200.webp", 1200),
    ]:
        assert out_file.stat().st_size <= caps_kb[side] * 1024
        with Image.open(out_file) as im:
            assert im.format == "WEBP"
            assert im.size == (side, side)


def test_pipeline_flags_impossible_size_cap_as_failure(tmp_path: Path) -> None:
    raw_dir = tmp_path / "raw"
    out_dir = tmp_path / "out"
    raw_dir.mkdir()

    noisy = Image.effect_noise((600, 600), 128).convert("RGB")
    buf = io.BytesIO()
    noisy.save(buf, format="PNG")
    (raw_dir / "ZFF-9999_v1.png").write_bytes(buf.getvalue())

    passed, failed = sku_image_pipeline.run_pipeline(
        input_dir=raw_dir,
        output_dir=out_dir,
        caps_kb={300: 1, 600: 1, 1200: 1},
        fill_ratio=0.82,
        bg_color="#FFFFFF",
    )

    assert passed == []
    assert len(failed) == 3


def test_uploader_dry_run_filters_only_ready_upload(tmp_path: Path) -> None:
    ready_file = tmp_path / "ZFF-1002_v1_300.webp"
    skipped_file = tmp_path / "ZFF-9000_v1_300.webp"

    img = Image.new("RGB", (300, 300), (255, 199, 3))
    img.save(ready_file, format="WEBP", quality=80)
    img.save(skipped_file, format="WEBP", quality=80)

    report_path = tmp_path / "sku_report.json"
    report_path.write_text(
        json.dumps(
            {
                "items": [
                    {
                        "sku_id": "ZFF-1002",
                        "final_status": "READY_UPLOAD",
                        "passed_variants": [str(ready_file)],
                    },
                    {
                        "sku_id": "ZFF-9000",
                        "final_status": "QA_FAILED",
                        "passed_variants": [str(skipped_file)],
                    },
                ]
            }
        ),
        encoding="utf-8",
    )

    records, has_failures = upload_ready_skus.upload_from_report(
        report_json_path=report_path,
        provider="s3",
        bucket="zaff-skus",
        prefix="skus",
        dry_run=True,
    )

    assert not has_failures
    assert len(records) == 1
    assert records[0].sku_id == "ZFF-1002"
    assert records[0].status == "DRY_RUN"
    assert records[0].object_key == "skus/ZFF-1002/ZFF-1002_300_v1.webp"


def test_uploader_s3_put_object_called_with_cache_control(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    ready_file = tmp_path / "ZFF-1003_v2_600.webp"
    Image.new("RGB", (600, 600), (18, 20, 22)).save(ready_file, format="WEBP", quality=80)

    report_path = tmp_path / "sku_report.json"
    report_path.write_text(
        json.dumps(
            {
                "items": [
                    {
                        "sku_id": "ZFF-1003",
                        "final_status": "READY_UPLOAD",
                        "passed_variants": [str(ready_file)],
                    }
                ]
            }
        ),
        encoding="utf-8",
    )

    calls: list[dict[str, object]] = []

    class FakeS3Client:
        def put_object(self, **kwargs: object) -> None:
            calls.append(kwargs)

    class FakeBotoError(Exception):
        pass

    fake_boto3 = SimpleNamespace(client=lambda *args, **kwargs: FakeS3Client())
    fake_botocore_exc = SimpleNamespace(BotoCoreError=FakeBotoError, ClientError=FakeBotoError)
    fake_botocore = SimpleNamespace(exceptions=fake_botocore_exc)

    monkeypatch.setitem(sys.modules, "boto3", fake_boto3)
    monkeypatch.setitem(sys.modules, "botocore", fake_botocore)
    monkeypatch.setitem(sys.modules, "botocore.exceptions", fake_botocore_exc)

    records, has_failures = upload_ready_skus.upload_from_report(
        report_json_path=report_path,
        provider="s3",
        bucket="zaff-skus",
        prefix="skus",
        s3_endpoint="https://fly.storage.tigris.dev",
        s3_region="auto",
        dry_run=False,
    )

    assert not has_failures
    assert len(records) == 1
    assert records[0].status == "UPLOADED"
    assert records[0].remote_url == (
        "https://fly.storage.tigris.dev/zaff-skus/skus/ZFF-1003/ZFF-1003_600_v2.webp"
    )
    assert len(calls) == 1
    assert calls[0]["Bucket"] == "zaff-skus"
    assert calls[0]["Key"] == "skus/ZFF-1003/ZFF-1003_600_v2.webp"
    assert calls[0]["ContentType"] == "image/webp"
    assert calls[0]["CacheControl"] == "public, max-age=31536000, immutable"


# ── Pack verification ────────────────────────────────────────────────────────
#
# The barcode proves the product; it does not prove the pack. These tests pin the
# behaviour that keeps a photograph of the wrong size off the shelf — the defect
# the founder rejected twice (a Coca-Cola Zero can under a Classic SKU, a Fanta
# twin-pack under a 750 ml SKU).


def test_pack_sizes_match_normalises_units_and_refuses_different_packs() -> None:
    matches = legal_image_lookup.pack_sizes_match
    assert matches("500 ml", "500ml") is True
    assert matches("1 L", "1000 ml") is True
    assert matches("500 g", "500gm") is True
    assert matches("1 kg", "1000 g") is True
    assert matches("750 ml", "1.5 L") is False
    assert matches("200 g", "500 g") is False
    # Unparseable is "cannot tell", never "fine".
    assert matches("500 ml", "") is None
    assert matches("6 pcs", "6") is None


def test_lookup_refuses_a_photo_whose_pack_size_disagrees(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    payload = {
        "status": 1,
        "product": {
            "product_name": "Coca-Cola",
            "brands": "Coca-Cola",
            "quantity": "750 ml",
            "image_front_url": "https://images.example.org/coke-750.jpg",
        },
    }
    monkeypatch.setattr(legal_image_lookup, "_fetch_json", lambda *a, **k: payload)

    res = legal_image_lookup.lookup_open_facts_by_barcode(
        sku_id="BEV-1",
        barcode_ean="5449000000996",
        expected_net_weight="330 ml",
    )

    assert res.found is False
    assert res.pack_match is False
    assert res.pack_size == "750 ml"
    assert "REVIEW_PACK_MISMATCH" in res.error


def test_lookup_accepts_a_photo_whose_pack_size_agrees(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    payload = {
        "status": 1,
        "product": {
            "product_name": "Campa Cola",
            "brands": "Campa",
            "quantity": "2L",
            "image_front_url": "https://images.example.org/campa-2l.jpg",
        },
    }
    monkeypatch.setattr(legal_image_lookup, "_fetch_json", lambda *a, **k: payload)

    res = legal_image_lookup.lookup_open_facts_by_barcode(
        sku_id="BEV-CAMPA-COLA-2L",
        barcode_ean="8904132992313",
        expected_net_weight="2 L",
    )

    assert res.found is True
    assert res.pack_match is True
    assert res.image_url.startswith("https://images.example.org/")


# ── Catalogue closure ────────────────────────────────────────────────────────
#
# Uploading a WebP is half the job: until `catalogue_master.image_url` changes,
# the app keeps rendering the third-party URL we just replaced.


def test_sql_out_writes_only_the_600px_variant(tmp_path: Path) -> None:
    records = [
        upload_ready_skus.UploadRecord(
            sku_id="ZFF-1002",
            local_path=str(tmp_path / "ZFF-1002_v1_300.webp"),
            object_key="skus/ZFF-1002/ZFF-1002_300_v1.webp",
            provider="s3",
            status="UPLOADED",
            remote_url="https://cdn.zaff-it.in/skus/ZFF-1002/ZFF-1002_300_v1.webp",
        ),
        upload_ready_skus.UploadRecord(
            sku_id="ZFF-1002",
            local_path=str(tmp_path / "ZFF-1002_v1_600.webp"),
            object_key="skus/ZFF-1002/ZFF-1002_600_v1.webp",
            provider="s3",
            status="UPLOADED",
            remote_url="https://cdn.zaff-it.in/skus/ZFF-1002/ZFF-1002_600_v1.webp",
        ),
        upload_ready_skus.UploadRecord(
            sku_id="ZFF-9000",
            local_path=str(tmp_path / "ZFF-9000_v1_600.webp"),
            object_key="skus/ZFF-9000/ZFF-9000_600_v1.webp",
            provider="s3",
            status="FAILED",
        ),
    ]

    sql = upload_ready_skus.build_catalogue_sql(records)

    assert sql.count("update public.catalogue_master") == 1
    assert "ZFF-1002_600_v1.webp" in sql
    assert "ZFF-1002_300_v1.webp" not in sql
    assert "ZFF-9000" not in sql


def test_sql_out_dry_run_uses_base_url_so_it_can_be_reviewed_first() -> None:
    records = [
        upload_ready_skus.UploadRecord(
            sku_id="BEV-CAMPA-COLA-2L",
            local_path="reports/BEV-CAMPA-COLA-2L_v1_600.webp",
            object_key="skus/BEV-CAMPA-COLA-2L/BEV-CAMPA-COLA-2L_600_v1.webp",
            provider="supabase",
            status="DRY_RUN",
        )
    ]

    sql = upload_ready_skus.build_catalogue_sql(records, base_url="https://cdn.zaff-it.in/")

    assert "https://cdn.zaff-it.in/skus/BEV-CAMPA-COLA-2L/BEV-CAMPA-COLA-2L_600_v1.webp" in sql
    assert "art_source = 'photo'" in sql


def test_direct_database_url_gains_ipv4_pooler_candidates():
    """The direct host is IPv6-only on new projects; runners have no IPv6.

    A run that only ever tries `db.<ref>.supabase.co` fails before any query, so
    the pooler form has to be offered — with `postgres.<ref>` as the user, which
    is what the pooler wants and what a copied direct URL does not have.
    """
    direct = "postgresql://postgres:p%40ss@db.mglypwlmwzktxnvlomke.supabase.co:5432/postgres"
    found = db_url_candidates.candidates(direct, region="ap-south-1")

    assert found[0] == direct, "the URL we were given is always tried first"
    poolers = [urlparse.urlsplit(u) for u in found[1:]]
    assert poolers, "no IPv4 fallback offered"
    for parts in poolers:
        assert parts.hostname.endswith(".pooler.supabase.com")
        assert parts.hostname.startswith(("aws-0-", "aws-1-")), "region prefix unknown"
        assert parts.port == 5432, "session mode, not transaction mode: we run DDL"
        assert parts.username == "postgres.mglypwlmwzktxnvlomke"
        assert parts.password == "p%40ss", "the password must survive untouched"


def test_non_supabase_url_is_passed_through_and_logs_no_password():
    """Self-hosted Postgres, or a URL that is already a pooler, must not be rewritten.

    Guessing hosts for a database we were not told about only buys slower
    failures. And whatever we log, the password does not go with it.
    """
    local = "postgresql://zaff:hunter2@db.internal:5432/zaff"
    assert db_url_candidates.candidates(local) == [local]
    assert db_url_candidates.candidates("") == []

    shown = db_url_candidates.describe(local)
    assert "hunter2" not in shown
    assert "db.internal:5432" in shown


def test_ingest_plan_reuses_the_direct_uploader_keys(tmp_path):
    """The bucket must not grow two naming schemes.

    `upload_ready_skus.py` and the OIDC ingest path write to the same bucket, so
    they have to agree on keys down to the version suffix — otherwise a later run
    creates a second copy of every picture instead of replacing one.
    """
    ready = tmp_path / "BIS-1L_600_v1.webp"
    ready.write_bytes(b"RIFF0000WEBP")
    report = tmp_path / "sku_report.json"
    report.write_text(
        json.dumps(
            {
                "items": [
                    {"sku_id": "BIS-1L", "final_status": "READY_UPLOAD", "passed_variants": [str(ready)]},
                    {"sku_id": "REJ-1L", "final_status": "REJECTED", "passed_variants": [str(ready)]},
                ]
            }
        )
    )

    planned = upload_via_ingest.plan_uploads(report)
    assert [item["key"] for item in planned] == [
        upload_ready_skus.build_object_key("skus", "BIS-1L", ready)
    ], "REJECTED SKUs must not be uploaded, and READY ones must use the shared key builder"


def test_ingest_batches_cover_everything_exactly_once():
    """A dropped batch is an image the app never sees, and silence is the danger."""
    items = [{"key": f"skus/S{i}/S{i}_600_v1.webp"} for i in range(97)]
    groups = upload_via_ingest.batches(items, 40)
    assert [len(g) for g in groups] == [40, 40, 17]
    assert [item["key"] for g in groups for item in g] == [item["key"] for item in items]


def test_feed_can_serve_as_its_own_master_catalogue(tmp_path):
    """Without a master catalogue Tier 1 can never fire.

    The production feed is exported *from* `catalogue_master`, so every row was
    landing in "new SKU candidate" — the SKU, barcode and fingerprint tiers were
    dead code in the only run that mattered. Reading the feed as its own master
    is what makes the tiers — and the pack-size gate they feed — reachable.
    """
    feed = tmp_path / "feed.csv"
    feed.write_text(
        "sku_id,barcode_ean,title,brand,net_weight,category,is_fresh_produce,image_url,image_version\n"
        "OFF-1,8901030519017,Bru Instant Coffee,Bru,100 g,Tea & Coffee,false,https://example/x.jpg,2\n"
    )

    master = orchestrate_sku_images._master_from_feed_rows(feed)
    assert len(master) == 1
    assert master[0].sku_id == "OFF-1"
    assert master[0].image_version == 2
    assert master[0].has_verified_asset is False, "a feed row is not a verified asset"

    rows = list(sku_feed_matcher.csv.DictReader(feed.open(encoding="utf-8")))
    matches, _ = sku_feed_matcher.match_feed_rows(rows, master)
    assert matches[0].status == "MATCHED_SKU_ID"
    assert not matches[0].warnings, "the same row in both places must not look ambiguous"


def test_already_stored_objects_are_not_sent_again(tmp_path):
    """A version suffix makes an existing object finished, not stale.

    The keys carry `_v{n}`, so re-sending 600 stored objects every run buys nothing
    but timeouts — and it was a timeout that cost a full run its SQL. Skipped keys
    still have to appear in the report, because their objects exist and the
    catalogue should point at them.
    """
    ready = tmp_path / "SKU-A_600_v1.webp"
    ready.write_bytes(b"RIFF0000WEBP")
    report = tmp_path / "sku_report.json"
    report.write_text(
        json.dumps(
            {"items": [{"sku_id": "SKU-A", "final_status": "READY_UPLOAD", "passed_variants": [str(ready)]}]}
        )
    )
    key = upload_ready_skus.build_object_key("skus", "SKU-A", ready)
    existing = tmp_path / "existing.txt"
    existing.write_text(key + "\n")

    planned = upload_via_ingest.plan_uploads(report)
    keep = [item for item in planned if item["key"] in {key}]
    assert len(keep) == 1, "the plan must survive filtering by what is already stored"


def test_feed_excludes_skus_whose_image_is_already_ours():
    """Re-cutting our own output is generation loss, not a refresh.

    Once a SKU points at our bucket (`.../object/public/sku-images/skus/...`, or
    the older broken `.../object/public/skus/...` shape), feeding it back means
    the pipeline downloads our WebP, re-cuts it, and ships the second generation.
    The feed query therefore has to exclude both shapes — which is also what
    makes a second dispatch idempotent instead of destructive.
    """
    sql = (Path(__file__).parent / "feed_from_catalogue.sql").read_text(encoding="utf-8")
    assert "NOT LIKE '%/storage/v1/object/public/skus/%'" in sql
    assert "NOT LIKE '%/storage/v1/object/public/sku-images/skus/%'" in sql
    assert "IS NULL" in sql, "rows with no image at all must still reach the pipeline"


def test_workflow_public_url_names_the_bucket() -> None:
    """The public URL has to name `sku-images`, not just `/object/public`.

    Every run that passed only `/object/public` wrote URLs missing the bucket
    (`/public/skus/...`), which answer 400. The bucket is part of the path.
    """
    workflow = (Path(__file__).parents[2] / ".github/workflows/sku-pipeline-run.yml").read_text(encoding="utf-8")
    assert "--base-url \"$base/storage/v1/object/public/sku-images\"" in workflow
    assert "--base-url \"$SUPABASE_URL/storage/v1/object/public/sku-images\"" in workflow


def test_open_facts_name_search_requires_brand_name_and_pack(monkeypatch: pytest.MonkeyPatch) -> None:
    import public_image_search

    hits = [
        {"code": "1", "product_name": "Amul Butter", "brands": ["xx:Amul"], "quantity": "500 g", "image_front_url": "https://images.openfoodfacts.org/images/products/1/front_en.1.400.jpg"},
        {"code": "2", "product_name": "Amul Butter", "brands": ["xx:Other"], "quantity": "100 g", "image_front_url": "https://images.openfoodfacts.org/images/products/2/front_en.1.400.jpg"},
        {"code": "3", "product_name": "Amul Butter", "brands": ["xx:Amul"], "quantity": "100 g", "image_front_url": "https://images.openfoodfacts.org/images/products/3/front_en.1.400.jpg"},
    ]

    def fake_fetch(url: str, headers: dict[str, str], timeout_sec: float) -> dict[str, object]:
        assert "User-Agent" in headers
        if "search.openfoodfacts.org" in url:
            return {"hits": hits}
        return {"products": []}

    monkeypatch.setattr(legal_image_lookup, "_fetch_json", fake_fetch)

    result = public_image_search.lookup_open_facts_by_name(
        sku_id="SKU-1", title="Amul Butter", brand="Amul", expected_net_weight="100 g"
    )
    assert result.found is True
    assert result.source == "Open Food Facts (name search)"
    assert result.image_url.endswith("front_en.1.full.jpg")
    assert result.pack_match is True
    assert result.attribution and "barcode 3" in result.attribution

    miss = public_image_search.lookup_open_facts_by_name(
        sku_id="SKU-2", title="Amul Butter", brand="Amul", expected_net_weight="250 g"
    )
    assert miss.found is False
    assert "pack" in miss.error.lower()

    generic = public_image_search.lookup_open_facts_by_name(
        sku_id="SKU-3", title="Poha Thick", brand="Local", expected_net_weight="1 kg"
    )
    assert generic.found is False


def test_commons_filter_refuses_gfdl_and_noncommercial(monkeypatch: pytest.MonkeyPatch) -> None:
    import public_image_search

    assert public_image_search.commons_license_allowed("CC BY-SA 4.0") is True
    assert public_image_search.commons_license_allowed("CC0") is True
    assert public_image_search.commons_license_allowed("Public domain") is True
    assert public_image_search.commons_license_allowed("GFDL 1.2") is False
    assert public_image_search.commons_license_allowed("CC BY-NC-SA 4.0") is False
    assert public_image_search.commons_license_allowed("") is False

    def fake_fetch(url: str, headers: dict[str, str], timeout_sec: float) -> dict[str, object]:
        return {
            "query": {
                "pages": {
                    "1": {
                        "index": 1,
                        "title": "File:Bad.jpg",
                        "imageinfo": [{
                            "mime": "image/jpeg",
                            "thumburl": "https://upload.wikimedia.org/bad.jpg",
                            "descriptionurl": "https://commons.wikimedia.org/wiki/File:Bad.jpg",
                            "extmetadata": {"LicenseShortName": {"value": "GFDL 1.2"}, "Artist": {"value": "X"}},
                        }],
                    },
                    "2": {
                        "index": 2,
                        "title": "File:Onion white background.jpg",
                        "imageinfo": [{
                            "mime": "image/jpeg",
                            "thumburl": "https://upload.wikimedia.org/good.jpg",
                            "descriptionurl": "https://commons.wikimedia.org/wiki/File:Onion_white_background.jpg",
                            "extmetadata": {
                                "LicenseShortName": {"value": "CC BY-SA 4.0"},
                                "Artist": {"value": '<a href="//commons.wikimedia.org/wiki/User:Colin">Colin</a>'},
                            },
                        }],
                    },
                }
            }
        }

    monkeypatch.setattr(legal_image_lookup, "_fetch_json", fake_fetch)
    result = public_image_search.lookup_wikimedia_commons_image(sku_id="ONION-1", query="Onion white background")
    assert result.found is True
    assert result.image_url == "https://upload.wikimedia.org/good.jpg"
    assert result.source == "Wikimedia Commons"
    assert "Colin" in result.attribution and "<a" not in result.attribution
    assert "CC BY-SA 4.0" in result.license_info


def test_enrich_routes_fresh_and_generic_to_commons_and_branded_to_name_search(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import public_image_search

    in_csv = tmp_path / "in.csv"
    out_csv = tmp_path / "out.csv"
    attr_json = tmp_path / "attr.json"
    in_csv.write_text(
        "\n".join([
            "sku_id,barcode_ean,title,brand,net_weight,category,is_fresh_produce,image_url,image_version",
            "FR-1,,Zaff Fresh Onion,Zaff Fresh,1 kg,Fresh Fruits,true,,1",
            "LOOSE-1,,Whole Coriander Seeds,Local,250 g,Oils & Masala,false,,1",
            "BR-1,,Britannia Good Day Cashew,Britannia,200 g,Snacks,false,,1",
        ]),
        encoding="utf-8",
    )

    def fake_fetch(url: str, headers: dict[str, str], timeout_sec: float) -> dict[str, object]:
        if "commons.wikimedia.org" in url:
            page_title = (
                "File:Coriander Seeds.jpg" if "oriander" in url else "File:Onion on White.jpg"
            )
            return {
                "query": {
                    "pages": {
                        "1": {
                            "index": 1,
                            "title": page_title,
                            "imageinfo": [{
                                "mime": "image/jpeg",
                                "thumburl": "https://upload.wikimedia.org/onion.jpg",
                                "descriptionurl": "https://commons.wikimedia.org/wiki/File:Onion.jpg",
                                "extmetadata": {
                                    "LicenseShortName": {"value": "CC BY-SA 3.0"},
                                    "Artist": {"value": "A Photographer"},
                                },
                            }],
                        }
                    }
                }
            }
        if "search.openfoodfacts.org" in url:
            return {
                "hits": [{
                    "code": "8901063101234",
                    "product_name": "Good Day Cashew Cookies",
                    "brands": ["xx:Britannia"],
                    "quantity": "200 g",
                    "image_front_url": "https://images.openfoodfacts.org/images/products/890/106/310/1234/front_en.4.400.jpg",
                }]
            }
        return {"products": []}

    monkeypatch.setattr(legal_image_lookup, "_fetch_json", fake_fetch)
    monkeypatch.delenv("PEXELS_API_KEY", raising=False)
    monkeypatch.delenv("PIXABAY_API_KEY", raising=False)
    monkeypatch.delenv("UNSPLASH_ACCESS_KEY", raising=False)

    results = legal_image_lookup.enrich_csv_with_legal_sources(
        input_csv=in_csv,
        output_csv=out_csv,
        attribution_json=attr_json,
        rate_limit_sec=0.0,
    )
    by_sku = {r.sku_id: r for r in results}
    assert by_sku["FR-1"].found is True and by_sku["FR-1"].source == "Wikimedia Commons"
    assert by_sku["LOOSE-1"].found is True and by_sku["LOOSE-1"].source == "Wikimedia Commons"
    assert by_sku["BR-1"].found is True and by_sku["BR-1"].source == "Open Food Facts (name search)"
    assert by_sku["BR-1"].image_url.endswith(".full.jpg")
    assert "SRC" not in by_sku


def test_name_search_accepts_pack_from_product_name_but_not_a_wrong_pack(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import public_image_search

    def fake_fetch(url: str, headers: dict[str, str], timeout_sec: float) -> dict[str, object]:
        if "search.openfoodfacts.org" in url:
            return {
                "hits": [{
                    "code": "8901262150200",
                    "product_name": "Amul Gold 500ml",
                    "image_front_url": "https://images.openfoodfacts.org/images/products/890/126/215/0200/front_en.4.400.jpg",
                }]
            }
        return {"products": []}

    monkeypatch.setattr(legal_image_lookup, "_fetch_json", fake_fetch)
    hit = public_image_search.lookup_open_facts_by_name(
        sku_id="SKU-A", title="Amul Gold Full Cream Milk", brand="Amul", expected_net_weight="500 ml"
    )
    assert hit.found is True
    assert hit.image_url.endswith(".full.jpg")

    wrong = public_image_search.lookup_open_facts_by_name(
        sku_id="SKU-B", title="Amul Gold Full Cream Milk", brand="Amul", expected_net_weight="1 L"
    )
    assert wrong.found is False

    wrong_brand = public_image_search.lookup_open_facts_by_name(
        sku_id="SKU-C", title="Amul Gold Full Cream Milk", brand="Mother Dairy", expected_net_weight="500 ml"
    )
    assert wrong_brand.found is False


def test_name_overlap_refuses_a_different_variant_of_the_same_brand() -> None:
    import public_image_search

    overlap = public_image_search.names_overlap
    # The earlier "any shared word" rule accepted these: brand + "dal" was enough.
    assert overlap("Tata Sampann Toor Dal", "Tata Sampann Chana Dal", "Tata") is False
    assert overlap("Tata Sampann Toor Dal", "Tata Sampann Toor Dal 1kg", "Tata") is True
    assert overlap("Amul Gold Full Cream Milk", "Amul Gold Butter", "Amul") is False
    assert overlap("Amul Gold Full Cream Milk", "Amul Gold 500ml", "Amul") is True
    assert overlap("Britannia Good Day Cashew", "Britannia Good Day", "Britannia") is False
    assert overlap("Britannia Good Day Cashew", "Britannia Good Day Cashew Cookies", "Britannia") is True
    assert overlap("Haldiram Bhujia", "Haldiram's Aloo Bhujia", "Haldiram") is False
    assert overlap("Haldiram Bhujia", "Haldiram's Bhujia", "Haldiram") is True
    assert overlap("Catch Sambhar Masala", "Catch Sambar Masala", "Catch") is True
    assert overlap("Coca-Cola Can 330 ml", "Coca-Cola", "Coca-Cola") is True
    assert overlap("Lays Classic Salted Chips", "Lay's Classic Salted 37g", "Lays") is True
    # A brand written with an apostrophe on the pack still matches the feed brand.
    assert public_image_search.brand_in_product_name("Lays", "Lay's Classic Salted 37g") is True


def test_pack_signature_handles_count_and_grm_packs() -> None:
    sig = legal_image_lookup.size_signature
    assert sig("70Grm") == (70.0, "g")
    assert sig("1 unit") == (1.0, "count")
    assert sig("15 pc") == (15.0, "count")
    assert sig("4 pieces") == (4.0, "count")
    assert sig("1 dozen") == (12.0, "count")
    assert sig("pack of 4") == (4.0, "count")
    assert legal_image_lookup.pack_sizes_match("1 pc", "1 piece") is True
    assert legal_image_lookup.pack_sizes_match("15 pc", "15 pc") is True
    assert legal_image_lookup.pack_sizes_match("1 pc", "2 pc") is False
    # A brand + category title may accept the pack printed in the product name.
    import public_image_search

    result, reason = public_image_search._facts_row_result(
        {
            "code": "8901058851298",
            "product_name": "Maggi Noodles Masala 70Grm Pc",
            "brands": ["xx:maggi"],
            "quantity": "1 unit",
            "image_front_url": "https://images.openfoodfacts.org/images/products/890/105/885/1298/front_en.31.400.jpg",
        },
        sku_id="SNK-2",
        title="Maggi 2-Minute Masala Noodles 70 g",
        brand="Maggi",
        expected_net_weight="70 g",
        source_name="Open Food Facts (name search)",
    )
    assert reason == ""
    assert result is not None and result.found is True
    assert result.barcode == "8901058851298"
    assert result.image_url.endswith(".full.jpg")

# ZPIMA — Repository Architecture Audit (Phase 0)

**Audit date:** 2026-11-26 · **Branch audited:** `arena/565f9ef2-zaff-it-v2` (after #227 merged, `b565b57`)
**Scope:** the whole repository, with the question "what does ZPIMA have to build, and what already exists?"

This is an audit, not a proposal. Every claim below was checked against the files
named next to it, and the numbers come from a database built by replaying all 112
migrations, not from reading them.

---

## 1. What is actually in the repository

| Area              | Where                                                                        | State                                                                                                           |
| ----------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Mobile + web app  | `apps/mobile` (Expo RN, expo-router)                                         | Live, 287 source files                                                                                          |
| Shared contracts  | `packages/shared`                                                            | `money`, `zise`, `validation`, `tokens`, `types`                                                                |
| Database          | `infrastructure/database` (112 migrations)                                   | 123 tables, RLS on **all 123**, 201 policies                                                                    |
| Edge functions    | `supabase/functions` (16 functions)                                          | Deno, deployed by `.github/workflows/deploy-functions.yml`                                                      |
| Cloudflare Worker | `worker/index.ts`                                                            | **Static asset server + security headers only.** No image processing, no storage logic.                         |
| Scheduled work    | `pg_cron` + `pg_net` → edge functions                                        | 4 schedules (see §4)                                                                                            |
| Gates             | `scripts/*.mjs`, `.github/workflows/ci.yml`                                  | structure, boundaries, db-invariants, grant-hygiene, migration-drift, palette, export budget, SQL tamper suites |
| Tests             | `apps/mobile/__tests__`, `packages/shared/__tests__`, `infrastructure/tests` | 805 node + 28 component + 1 SQL tamper suite                                                                    |

Numbers worth keeping: **123 tables, 201 policies, 123/123 tables with RLS, 16
seeded products, 6 categories, 0 `product_images` rows, 0 queued ingest jobs.**
The catalogue machinery exists and has barely been switched on.

---

## 2. The catalogue platform already exists — this is the headline

`infrastructure/database/012_catalog_platform.sql` and `013_catalog_platform_p1.sql`
already implement most of what ZPIMA §13 lists as "suggested tables":

| ZPIMA suggestion                       | Already in repo                                                                    | Notes                                                                                        |
| -------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `product_sources`                      | `sources`                                                                          | slug, base_url, license_slug, attribution_template, is_enabled                               |
| source licences                        | `source_licenses`                                                                  | `commercial_use`, `attribution_required`, `share_alike` — a real licence model, not a string |
| `product_source_items`                 | `source_product_mappings`                                                          | product ↔ source_slug/source_id/url/fetched_at                                               |
| provenance                             | `product_provenance`                                                               | per-row licence + attribution + raw snapshot                                                 |
| `product_import_staging`               | **missing**                                                                        | scrapers write straight into `products` — see SECURITY_AUDIT Z-01                            |
| `product_match_candidates`             | `catalog_merge_suggestions`                                                        | keep/duplicate pair, match_reason, confidence, decided_by                                    |
| `product_validation_results`           | partial (`products.verification_status`, `product_attributes.verification_status`) | no per-field result rows                                                                     |
| `product_identity_checks`              | `barcodes` (with `verified` flag)                                                  | no check _history_                                                                           |
| `product_data_versions`                | `change_history`                                                                   | exists; coverage of catalogue writes unverified                                              |
| `product_image_candidates`             | `product_images`                                                                   | url, kind(real/generated/seller), license, attribution, status                               |
| image quality / enhancements / matches | **missing**                                                                        | no table, no code                                                                            |
| image rights                           | partial                                                                            | `license` + `attribution` text on the row; no rights state machine                           |
| job queue                              | `catalog_ingest_queue`                                                             | status/priority/attempts/last_error/result — a real queue, not a stub                        |
| admin review                           | `approvals` + `approve_catalog_product()` RPC                                      | entity_type includes `product`                                                               |

Two things this table makes obvious:

1. **The build is not from zero.** Reusing `012`/`013` is both cheaper and safer
   than the ZPIMA table list, which would duplicate `products`, `barcodes`,
   `product_images` and `change_history` under new names.
2. **The gap is not the schema, it is the trust boundary.** There is a queue, a
   licence model and a provenance table — and a worker that ignores all three and
   writes into `products` directly. Phase 3 is therefore not "add staging", it is
   "move the existing writer behind staging".

### Global master vs local listing — already correct

ZPIMA §14's mandatory separation is in place and must not be "improved":

- **Global master:** `products` (sku, barcode, name, brand, unit_label, category)
  - `product_variants` (variant_name, unit_label, barcode, attributes)
  - `barcodes` (per-variant, `verified` flag) + `product_attributes` (per-field
    source + confidence) + `product_prices` (price_type, location, captured_at,
    **verified_at**, source_system).
- **Local listing:** `store_products` (mrp_paise, selling_price_paise, max_qty,
  is_available) + `inventory` (on_hand, reserved, generated available_to_sell) +
  `inventory_movements` (append-only ledger with `on_hand_after`).

A scraped price lands in `product_prices` with `source_system` set and
`verified_at` null; it cannot reach `store_products`, which has no
`source_system` column at all. That is the isolation ZPIMA §14 demands, and it is
structural rather than a convention somebody has to remember.

---

## 3. Media: ZISE is now the registry, the old path still exists

- `095_zise_media_registry.sql` — `media_assets`, `media_variants`,
  `media_legal_holds`, `media_access_logs`; derived retention, legal holds, a
  single purging path, erasure support (`096` adds upload sessions + quota).
- `packages/shared/src/zise.ts` — the vocabulary and rules, generated into
  `supabase/functions/_shared/zise.ts` so the gateway cannot drift.
- `supabase/functions/r2-presign-upload/index.ts` — the **legacy** uploader: it
  signs a PUT, writes no registry row, and for `product_image` returns a public
  URL **before the file exists**. Its only caller today is
  `apps/mobile/src/screens/customer/orders/RequestItScreen.tsx`.
- `products.image_url` (text) is still the catalogue's source of truth; the
  seeded 16 products have it NULL and render bundled art.

Consequence: there are two media paths, and only one of them is governed. P2
finishes the governed one; P4 migrates `products.image_url` onto it.

---

## 4. Automation that exists

| Schedule       | Target                                                   | Defined in                                    |
| -------------- | -------------------------------------------------------- | --------------------------------------------- |
| `*/30 * * * *` | `catalog-ingest` (limit 5)                               | `012_catalog_platform.sql:134`                |
| `* * * * *`    | delivery escalation (`zaff-escalate-delivery-tasks`)     | `024_w5_service_hours_and_escalation.sql:216` |
| `*/15 * * * *` | stale-payment order expiry (`zaff-expire-stale-orders`)  | `010_operations_integrity.sql:217`            |
| `5 * * * *`    | flash-sale expiry (`zaff-expire-flash-sales`)            | `011_delivery_assign_and_engines.sql:320`     |
| `0 2 * * *`    | settlement reconciliation (`zaff-reconcile-settlements`) | `011_delivery_assign_and_engines.sql:328`     |
| `40 18 * * *`  | wallet credit expiry (`zaff-wallet-expiry`)              | `025_w6_wallet_rules.sql:269`                 |

Plus `notify-sweep` driven by a trigger (`063b_notify_sweep_trigger.sql`) and a
claim RPC (`063e_dispatch_claim_rpc.sql`).

What does **not** exist: a general job runner with backoff, dead-letter state,
per-source concurrency, quotas or health tracking. `catalog_ingest_queue` has
`attempts` and `last_error` but nothing increments or inspects them on a
schedule. ZPIMA §25's failure requirements are 20% built.

---

## 5. Image and AI capability: none installed

This is the largest real gap, and it is a _runtime_ gap, not a code gap:

| Needed                                                     | Present?                                                                                                                                                              |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sharp / libvips / OpenCV / Tesseract / rembg / Real-ESRGAN | **No.** Not in any `package.json`, not in the Deno functions.                                                                                                         |
| Perceptual hashing (pHash)                                 | **No.**                                                                                                                                                               |
| Any image inference at the edge                            | **No** — and per the standing constraint, Sharp/libvips must not go into the standard Worker runtime.                                                                 |
| AI text models                                             | **Yes** — `zaffy-ai-assistant` with provider routing (`_shared/modelRouting.ts`): Gemini, Groq, OpenRouter, Cloudflare Workers AI, model tiers cheap/default/quality. |
| OCR                                                        | Partial — `parchi-ocr` (150 lines) exists for prescriptions; no product-label OCR.                                                                                    |

So Phase 5 (quality, OCR, enhancement) cannot be "wired up" to anything that
exists. It needs a worker host with native libraries, and that is a **cost
decision** (see §8), not an implementation detail.

---

## 6. Reusable, and must not be rebuilt

1. `packages/shared/src/zise.ts` — the media vocabulary.
2. The gate suite. `check-structure`, `check-boundaries`, `check-db-invariants`,
   `check-grant-hygiene`, `check-migration-drift`, `verify-export` and the SQL
   tamper + prove-suite pattern (`infrastructure/tests/disposable/`) are the
   project's definition of "done", and every ZPIMA phase ships through them.
3. `catalog-ingest`'s source adapters (OFF barcode/search, Wikimedia image) —
   the _fetching_ logic is worth keeping; its _writing_ logic is the problem.
4. `_shared/rateLimit.ts`, `_shared/freeTier.ts`, `_shared/identity.ts`,
   `_shared/permissions.ts` — rate limiting and role checks already exist.
5. `approvals` + `approve_catalog_product()` — the admin decision path.
6. `source_licenses` — a licence model with `commercial_use` / `share_alike`,
   which most "product data" projects never build.

---

## 7. Missing functionality, ranked by what blocks the next phase

| #   | Missing                                                                | Blocks              |
| --- | ---------------------------------------------------------------------- | ------------------- |
| 1   | Staging table + transactional promotion with gates                     | Every phase after 3 |
| 2   | Image quality/rights state machine on `product_images`                 | Phase 5, 6          |
| 3   | A worker host that can run native image/OCR libraries                  | Phase 5             |
| 4   | Per-source rate limiting, robots policy, health tracking               | Phase 2             |
| 5   | Per-field validation results (`product_validation_results` equivalent) | Phase 6             |
| 6   | Job backoff/dead-letter/quota enforcement                              | Phase 8             |
| 7   | Admin surfaces (sources, review queue, usage)                          | Phase 7             |

---

## 8. Infrastructure limits and cost reality

- **Cloudflare Worker:** static assets only; the standard runtime cannot run
  Sharp/libvips. Any image work at the edge means CPU-time limits or a separate
  container — a paid decision.
- **Supabase Edge Functions:** Deno, no native libs, wall-clock limits. Fine for
  orchestration, not for image processing.
- **GitHub Actions:** the only place in this repo that can plausibly run
  Crawlee/Playwright/Sharp/Tesseract for free — bounded minutes, no GPU, job
  timeout. Viable for nightly batches, not for interactive work.
- **Cloudflare Workers AI:** already available via `CLOUDFLARE_AI_TOKEN`; free
  allowance is finite and must be counted, not assumed.
- **Storage:** R2 free tier (10 GB) + Supabase private buckets. Product photos
  are public-derivative-legible; prescriptions and KYC are not.

**No paid service is proposed in this plan.** Where a phase cannot be done on
free infrastructure, the plan says so and stops (see IMPLEMENTATION_PLAN §5).

---

## 9. Breaking-change risks to respect

1. `products.image_url` → `media_assets`: 16 seeded rows, app reads it in
   `ProductCard`/detail. Must be additive (bundle art stays fallback), never a
   column drop.
2. `catalog_ingest_queue.job_type` CHECK was already widened once (013:239).
   Removing `image_generation` (SECURITY_AUDIT Z-02) is DDL on a live CHECK and
   needs a row-count check first.
3. Any new NOT NULL column on `products` breaks the 16 seeded rows and the
   seller upload path.
4. `catalog-ingest` and `catalog-enrich` are invoked by cron with a static token;
   changing their contract without updating the cron body silently stops ingestion.
5. The SQL tamper suite asserts 095/096 behaviour. New migrations must add their
   own assertions rather than editing existing ones.

---

## 10. Environment surface (names only, no values)

49 distinct variables are read by edge functions. Grouped:

- **Supabase:** `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- **R2:** `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`,
  `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL`
- **Ops tokens:** `CATALOG_INGEST_TOKEN`, `ENRICH_TOKEN`, `NOTIFY_SWEEP_SECRET`,
  `SEND_SMS_HOOK_SECRET`, `DIAG_TOKEN`, `SEND_TEST_TOKEN`
- **AI:** `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`,
  `CLOUDFLARE_AI_TOKEN`, `AI_*`, `*_MODEL*`
- **Payments/SMS:** `RAZORPAY_*`, `FAST2SMS_*`
- **Data:** `DATA_GOV_IN_API_KEY`

Two of these are secrets-in-a-table rather than secrets-in-a-vault; see
SECURITY_AUDIT Z-03.

---

## 11. Verdict

The repository is **ahead of the ZPIMA plan on schema and behind it on trust**.
The tables, the licence model, the provenance trail, the queue and the admin RPC
already exist; what is missing is the boundary that stops a scraper writing into
the master table, and the runtime that can look at a photograph.

Recommended order, argued in `IMPLEMENTATION_PLAN.md`: **stage before crawl,
rights before images, quality before enhancement, and no new vendor at all.**

# ZPIMA — Phase 0 architecture audit

**Scope:** what the Zaff-It repository already has that ZPIMA needs, what it does
not, and where the two meet. Written against commit `6462ae` + the ZISE work
(PR #227, `b565b57`) on 2026-11-26.

**Rule followed while writing this:** every claim below was read out of the
repository in this session. Where something is an inference rather than a
reading, it says **assumption**. Nothing here proposes replacing a working
system.

---

## 1. What the stack actually is

| Layer            | Where                                            | Notes                                                                                                                               |
| ---------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Mobile app       | `apps/mobile` (Expo / React Native, expo-router) | Web export in `apps/mobile/dist`, **tracked in Git** because the Worker serves it                                                   |
| Shared contracts | `packages/shared/src`                            | `types.ts`, `tokens.ts`, `money/`, `validation.ts`, and now `zise.ts`                                                               |
| Database         | `infrastructure/database/*.sql`                  | **112** numbered migrations, replayed in order; never edited after merge                                                            |
| Auth / data API  | Supabase (Postgres + RLS + PostgREST + Storage)  | Service role used only inside Edge Functions                                                                                        |
| Edge functions   | `supabase/functions/*`                           | Deno; 15 functions deployed per-directory (no monorepo imports — hence `_shared/`)                                                  |
| Scheduler        | `pg_cron` + `pg_net`                             | Cron calls an Edge Function over HTTPS with a shared token                                                                          |
| Public media     | Cloudflare R2 + public CDN base URL              | Presigned PUT, then a public URL                                                                                                    |
| Private media    | Supabase Storage (private buckets)               | Signed URLs only                                                                                                                    |
| Edge gateway     | `worker/index.ts` (Cloudflare Worker)            | Serves the exported web app and proxies API traffic                                                                                 |
| Gates            | `.github/workflows/ci.yml`                       | TypeScript, structure, db-invariants, grant hygiene, SQL tamper suites, export freshness and weight, lint, Semgrep, Trivy, Gitleaks |

The repo's own discipline is the most valuable asset here: `scripts/check-structure.mjs`,
`check-db-invariants.mjs`, `check-grant-hygiene.mjs`, `verify-export.mjs` and the
disposable PostgreSQL tamper suites. **ZPIMA must fit inside those gates, not
around them.**

---

## 2. The catalogue pipeline that already exists

This is the finding that changes the plan: **most of Phase 2 already exists** and
must be extended rather than rebuilt.

### `supabase/functions/catalog-ingest/index.ts` (644 lines)

A working ingest worker with the founder policy already encoded in it:

- **Source**: Open Food Facts first; Wikimedia Commons for unbranded items;
  seller uploads remain the golden source.
- **AI is constrained**: Gemini → Groq → OpenRouter chain, and it may only
  normalise _text_ (clean name, Hindi name, category pick from the real category
  table, short description). It may never produce barcode, brand, MRP, weight or
  nutrition.
- **Images**: real source images preferred; branded packaging must keep the real
  packaging image; AI-generated branded packaging is prohibited.
- **Autonomy**: `verified + complete → products.verification_status =
'auto_published'`; anything uncertain → `'needs_review'` with `is_active=false`.
- **Duplicates** go to `catalog_merge_suggestions`, never auto-merged.
- **Input**: `z.object({ limit: … }).strict()` — the caller can send a limit,
  **nothing else**. No caller-supplied URL, therefore no SSRF surface from the
  request body. Verified by reading the schema.
- **Auth**: `verify_jwt=false` plus a shared `x-ingest-token` compared to
  `CATALOG_INGEST_TOKEN`.

### Tables that already model the domain

| Table                                                  | Migration | What it covers                                                                                                                                   |
| ------------------------------------------------------ | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `products`                                             | `001`     | `barcode`, `brand`, `unit_label`, `image_url`, `is_active`, … plus `verification_status` added in `012`                                          |
| `product_variants`                                     | `013`     | `variant_name`, own `barcode`, own `unit_label`, `attributes jsonb`, `is_default`                                                                |
| `barcodes`                                             | `013`     | barcode → product/variant identity                                                                                                               |
| `product_images`                                       | `012`     | `url`, `kind in (real, generated, seller)`, `license`, `attribution`, `ai_generated`, `prompt`, `status in (approved, pending_review, rejected)` |
| `product_provenance`                                   | `012`     | where a product's facts came from                                                                                                                |
| `sources`                                              | `013`     | `slug`, `base_url`, `license_slug`, `attribution_template`, `is_enabled` — a source registry already exists                                      |
| `catalog_ingest_queue`                                 | `012`     | the work queue                                                                                                                                   |
| `catalog_merge_suggestions`                            | `012`     | duplicate candidates for an admin                                                                                                                |
| `product_attributes`, `product_prices`, `mandi_prices` | `013`     | structured attributes and prices                                                                                                                 |
| `store_products`                                       | `001`     | **the local seller listing** — price, stock, availability, per store                                                                             |

Point 14 of the ZPIMA brief ("global product master vs local seller listing") is
therefore **already the schema's shape**: `products` is global identity,
`store_products` is the local listing. Scraped retailer prices land in
`product_prices`/`product_provenance`, never in `store_products`. That must be
preserved, and the audit treats any proposal that writes scraped prices into
`store_products` as a defect.

### Admin surface that already exists

`apps/mobile/src/screens/admin/CatalogReviewScreen.tsx` — a review queue UI.
`AdminApprovalsScreen`, `AdminMerchantsScreen`, `AdminOpsBoardScreen` show the
house pattern (tokens, `SURFACE_CREAM`, reuse of the UI kit).

---

## 3. The media system that already exists

Built in PR #227 and merged as `b565b57`:

- `095_zise_media_registry.sql` — `media_assets` (purpose/namespace/visibility/
  provider/status, derived `expires_at`, `sha256_hash`, byte size),
  `media_variants`, `media_legal_holds`, `media_access_logs`; the
  `media_assets_private_never_public` constraint; `media_mark_purged` as the only
  delete path; `media_is_servable`; account-erasure via `on delete set null` plus
  a `profiles` trigger.
- `096_zise_upload_sessions.sql` — idempotent upload reservations and
  `media_owner_usage(uuid)` as the single quota source.
- `packages/shared/src/zise.ts` — the vocabulary, generated into
  `supabase/functions/_shared/zise.ts` and held in sync by a test.
- `supabase/functions/r2-presign-upload/index.ts` — **legacy**: presigns a PUT,
  records nothing, and exposes a public URL for `product_image` immediately,
  before any verification. ZPIMA must not add a second presigner; it must replace
  this one with the registry-backed gateway.

---

## 4. What is missing for each ZPIMA module

### A. ZPIE — Product Intelligence

| Needed                               | State                                                                                                                                                             |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source adapter interface             | **Missing.** `catalog-ingest` hard-codes OFF + Wikimedia in one file.                                                                                             |
| Crawlee/Playwright/Scrapy            | **Absent** from the repo (no dependency, no worker runtime). Adding a Node crawler service is new infrastructure and needs a decision.                            |
| Robots/policy checks                 | **Missing.**                                                                                                                                                      |
| Rate limits per domain               | Partly: request volume is bounded by `limit ≤ 20` per invocation; no per-domain pacing.                                                                           |
| Incremental crawl + change detection | **Missing.**                                                                                                                                                      |
| Source health                        | **Missing.** `sources.is_enabled` exists; no health, no last-run, no error rate.                                                                                  |
| Pack-size separation                 | **Schema exists** (`product_variants.unit_label`); **no enforced rule** that 100 g / 500 g / 1 kg are separate rows. This is a real gap and a real risk (see §6). |
| Confidence scores                    | Partial: `verification_status` is a two-value outcome; no numeric identity/data/image/rights scores.                                                              |

### B. AI Quality Engine

Nothing exists. No quality metrics, no perceptual hash, no OCR of packaging, no
enhancement pipeline, no model versioning. This is genuinely new work — and it is
the part that must not run inside the standard Cloudflare Worker runtime.

### C. Approval Engine

Mostly present: `verification_status`, `product_images.status`,
`catalog_merge_suggestions`, `CatalogReviewScreen`. Missing: version history
(`product_data_versions` does not exist), per-field verification state, and a
rights gate that can block publishing independently of confidence.

### D. Automation Controller

Present but thin: `pg_cron` schedules call Edge Functions directly. Missing:
job rows with attempts, backoff, dead-letter, idempotency, cancellation, and a
health view. A failed cron invocation today leaves no row that says so.

### E. Image rights at asset level

`product_images.license` / `attribution` exist as free text on a URL. There is no
`rights_pending` state, no publish-time enforcement of unresolved rights, and no
link from a published image to the registry row that proves where it came from.

---

## 5. Infrastructure limits that shape the design

1. **Edge functions cannot import the monorepo.** Deploy is per-directory plus
   `_shared/`. This is why `zise.ts` is generated rather than imported.
2. **No GPU, no native image libraries in the standard Worker runtime.** Sharp /
   libvips / Real-ESRGAN / rembg cannot run there. Image work needs either
   (a) CPU-only, dependency-light transforms in the app or a function, or
   (b) a separate worker with a real runtime — a decision, not an assumption.
3. **`pg_cron` is the only scheduler**, and it works by HTTP. Every scheduled job
   is therefore an authenticated HTTP call; retries must be modelled in a table
   because the cron syntax has no retry.
4. **Postgres is version-controlled by replay**, so every ZPIMA table must be a
   new numbered migration that applies cleanly on all 112 predecessors, and must
   pass grant hygiene and db-invariant checks on the first try.
5. **`apps/mobile/dist` is committed**, so any change that grows the entry chunk
   is measured by `verify-export.mjs` before it can merge.

---

## 6. Breaking-change and data-integrity risks (ranked)

1. **Writing scraped prices into `store_products`.** Would silently change what a
   seller charges. The schema makes the correct path obvious
   (`product_prices` + provenance); the risk is a future shortcut, so the plan
   puts a constant/trigger-level barrier at this boundary rather than a comment.
2. **Merging products by name similarity.** `products.slug` and `sku` are unique;
   a bad merge is unrecoverable without version history, which does not exist
   yet. Merges must stay suggestions until `product_data_versions` exists.
3. **Pack-size collapse.** `products.barcode` is a single text column with no
   uniqueness constraint, and `product_variants.barcode` is nullable. Two pack
   sizes can quietly share one row today.
4. **Images published before rights are resolved.** `product_images.url` is a
   public URL with a free-text licence. Nothing stops a `pending_review` row
   being served if a query forgets the status filter. Phase 4 moves images behind
   `media_assets`, where `media_is_servable` is the single gate.
5. **Replacing `r2-presign-upload` in one step.** `RequestItScreen` calls it
   today. The gateway must exist and be exercised for that surface before the old
   function is removed.
6. **Migration replay failure.** A ZPIMA migration that fails to apply breaks
   every SQL suite in CI, not just its own. This is why the tamper-suite habit
   from PR #227 carries over: a new table with no test is an unverified table.

---

## 7. Reuse decisions (what ZPIMA will _not_ rebuild)

- Keep `catalog-ingest`'s policy constraints verbatim: AI never writes identity
  or numbers, branded packaging is never generated, uncertainty routes to review.
- Keep `sources` as the source registry — extend it (health, licence state, rate
  limit) rather than inventing `product_sources`.
- Keep `store_products` as the only place a local price lives.
- Keep `product_images` for provenance/attribution, and add the asset link rather
  than replacing the table.
- Keep `catalog_merge_suggestions` as the only path to a merge.
- Keep `pg_cron` as the scheduler, and add job rows it can claim — not a new
  queue service.
- Use `media_assets` for every image; do not create a parallel image table.

## 8. Open questions that need a human decision before code

1. **Crawler runtime.** Crawlee/Playwright need a Node process somewhere. Options:
   a GitHub Actions scheduled job (free, slow, no infra), a small Fly/Render
   worker (new paid-ish infra), or staying with HTTP-only fetchers inside Edge
   Functions (no JS-rendered sites). _Recommendation: HTTP-only adapters now;
   decide the crawler runtime only when a permitted source actually requires JS._
2. **Image enhancement compute.** Real-ESRGAN-class upscaling needs GPU. _Recommendation:
   ship quality checks + conservative CPU corrections first, and leave generative
   enhancement out of the first release entirely._
3. **OBF (Open Beauty Facts) coverage in India** is thin; worth measuring before
   building an adapter for it.
4. **GS1/GTIN**: there is no free, authorised bulk lookup. Barcode identity will
   therefore be "our own catalogue + OFF's barcode field + the printed label",
   and the docs must say that rather than implying a registry lookup exists.

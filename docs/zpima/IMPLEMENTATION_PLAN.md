# ZPIMA — Implementation Plan

**Written:** 2026-11-26 · **Baseline:** `main` @ `b565b57` (ZISE P1 merged)
**Rule for every phase:** it ships green or it does not ship. Green means
`npm test`, `typecheck`, `structure`, `db-invariants`, `grant-hygiene`,
`migration-drift`, `verify-export` and the SQL tamper suites all pass — the same
gate the ZISE registry went through.

Next free migration number: **097**.

---

## 0. The three decisions that shape everything else

1. **Reuse `012`/`013`, do not re-create them.** The catalogue platform already
   has sources, licences, provenance, a queue, merge suggestions, variants,
   barcodes and per-field attributes. ZPIMA's own table list would duplicate four
   of those under new names. New tables are added only where the audit found a
   real absence (staging, image quality, rights state, job attempts).
2. **Staging before crawling.** Adding a second crawler before the first one is
   fenced off would double the problem, not the coverage. Phase 3 comes before
   any new source adapter, even though it is the less exciting phase.
3. **No new vendor, no paid service, no GPU.** Where a phase cannot be done on
   existing free infrastructure, the plan says so and stops for approval.

---

## Phase 0 — Audit (this deliverable)

**Status: complete.**

| Document                 | Contents                                                                            |
| ------------------------ | ----------------------------------------------------------------------------------- |
| `ARCHITECTURE_AUDIT.md`  | what exists, what is reusable, what is missing, infra limits, breaking-change risks |
| `SECURITY_AUDIT.md`      | 10 findings with evidence and fix, 4 needing your decision                          |
| `DATA_SOURCE_POLICY.md`  | source classes, per-source rights, attribution, medicine, DPDP                      |
| `IMPLEMENTATION_PLAN.md` | this file                                                                           |

No code changed. Nothing was deleted. No service was added.

---

## Phase 1 — Foundation (next, small)

**Goal:** the pieces every later phase needs, and nothing speculative.

| Item                                                                      | File                                                | Why now                                                          |
| ------------------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------- |
| Source adapter interface (`fetch`, `parse`, `rateKey`, `declaredLicence`) | `supabase/functions/_shared/zpima/sourceAdapter.ts` | Phase 2 must not invent one per source                           |
| Job envelope: `{job_id, attempt, stage, deadline}` + backoff policy       | `_shared/zpima/jobs.ts`                             | Phase 8 is too late to retrofit retry semantics                  |
| Page + size limits, timeouts, User-Agent with contact                     | `_shared/zpima/http.ts`                             | SSRF/rate-limit rules belong in one module (SECURITY_AUDIT Z-08) |
| Service-role caller helper + constant-time token compare                  | `_shared/zpima/auth.ts`                             | Z-05 hardening, one place                                        |
| ZISE P2 finish: `zise-media-gateway` (`init`/`confirm`/`read`)            | `supabase/functions/zise-media-gateway/index.ts`    | The registry exists; the governed writer does not yet            |

**Tests:** adapter contract tests (fixture-driven, no network), job backoff table,
token compare, and the gateway's pure decisions via `packages/shared/src/zise.ts`.
**Migration:** none (or `097` only if the gateway needs one column — it does not:
096 already carries sessions and idempotency).
**Cost:** ₹0. **Risk:** low, all additive.

---

## Phase 2 — Discovery (authorized sources only)

**Goal:** fetch, never write.

| Item               | Detail                                                                                                         |
| ------------------ | -------------------------------------------------------------------------------------------------------------- |
| OFF / OBF adapters | `barcode` and `search` endpoints, 1 req/s, identified UA, stop on 503                                          |
| AGMARKNET adapter  | already wired; move its pacing into the limiter                                                                |
| Source health      | write `sources.last_run_at`, consecutive failures, last error                                                  |
| Raw snapshot       | store the source response in the staging row, not in `products`                                                |
| Crawlee/Playwright | **not yet.** Both need a runner that is not a Worker or an edge function. Deferred to the approval gate in §5. |

**Tests:** fixture replay per adapter, robots-disallow fixture, 503-then-recover,
rate limiter honours per-source concurrency, URL canonicalisation.
**Cost:** ₹0 (OFF/OBF are free; AGMARKNET uses the existing key).

---

## Phase 3 — Staging, matching, promotion (the trust boundary)

**This is the phase that fixes SECURITY_AUDIT Z-01 and Z-03, and it is the one
that matters most.**

**Migration `097_zpima_staging.sql`:**

- `product_import_staging` — `idempotency_key` (unique per source), `source_slug`,
  `raw_snapshot jsonb`, `normalized jsonb`, `state`
  (`received/validated/needs_review/approved/rejected/promoted`), `promoted_product_id`,
  `created_at`, `decided_by`, `decided_at`.
- `product_import_fields` — per-field `field`, `value`, `source_slug`,
  `confidence`, `verification` (`unverified/verified/conflict`). This is the row
  shape that makes "which source said the pack size" answerable, which is the
  whole point given OFF's track record.
- `product_image_rights` — `rights_state` (`cleared/attribution_pending/rights_pending/blocked/seller_owned`),
  `licence_slug`, `attribution`, `commercial_use`, `reviewed_by`.
- CHECK on `products.verification_status` (it has none today).
- `product_images.status` default → `pending_review`; generated rows can never be
  `approved` without `reviewed_by`.
- `promote_import(p_staging uuid)` — the **only** function that may insert or
  update a product from an import, `security definer`, `service_role` only,
  transactional, idempotent, and refusing promotion when: identity unconfirmed,
  rights not `cleared`/`seller_owned`, required fields missing, `unit_label`
  fabricated, duplicate unresolved, or `is_veg` inferred.
- The importer stops writing `products`; `is_active` stays false unless the
  promotion sets it.

**Tests (must include the ZPIMA §22 list):** same product different pack size →
two variants, not one merge; different product with similar name → no merge;
wrong image with correct name → rejected; missing barcode → `needs_review`;
invalid licence → promotion refused; duplicate source records → idempotent;
`'1 pack'` fabrication → refused; regex `is_veg` → refused. Plus a tamper/prove
pair: remove the rights gate and watch a suite go red.

**Approval needed:** the four decisions in `SECURITY_AUDIT.md` §"Findings that
need your decision". All four change visible behaviour; none risks data loss.

---

## Phase 4 — ZISE integration for catalogue images

- `products.image_url` → `media_assets` (P4 of the ZISE plan): additive first,
  bundled art remains the fallback, no column drop.
- Merchant product-photo upload goes through `zise-media-gateway`
  (`product_image` purpose, `catalog` namespace, quarantine → confirm → ready).
- Variants generated only for sizes the app actually renders (160/320 cards, 640
  detail, 1080 on demand), never a fixed ladder.

**Tests:** quarantined asset has no public URL; confirm rejects a size mismatch;
private asset never gets a CDN URL; variant generation is idempotent.
**Cost:** storage only, inside R2's free tier for a long time at 16–200 products.

---

## Phase 5 — Image quality, OCR, safe enhancement

**This phase has an infrastructure blocker and it must be named, not worked
around:** no Sharp, libvips, OpenCV, Tesseract or rembg exists anywhere in this
repo, and none of them can run in the Cloudflare Worker runtime or a Deno edge
function. Options, all requiring a decision:

| Option                                                          | Cost                                  | Verdict                                                                                                  |
| --------------------------------------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| GitHub Actions nightly batch (Sharp + Tesseract in a container) | Free minutes, no GPU, ~6 h/job limit  | **Recommended first step.** Batch quality scoring and OCR; not latency-sensitive.                        |
| A container host (Fly/Render/Cloud Run)                         | Paid, or a card on file               | Needs approval.                                                                                          |
| Workers AI vision models                                        | Existing token, finite free allowance | Good for classification, not for pixel-level quality metrics, and it must never touch packaging content. |
| GPU upscaling (Real-ESRGAN)                                     | Paid GPU                              | Deferred; enhancement is optional, quality _scoring_ is not.                                             |

**Build first:** measurable quality signals only — resolution, blur (variance of
Laplacian), exposure histogram, aspect ratio, duplicate pHash, watermark/overlay
detection. No generative step.
**Never:** generative edits on packaging or medicine; replacing an original;
enhancing without comparing identity before/after.

**Tests:** corrupt image, low-quality image, duplicate via pHash, enhancement
rejected when OCR text changes by more than a threshold, original bytes intact.

---

## Phase 6 — Approval and publishing gates

- Confidence scores kept **separate** (identity, barcode, data, image identity,
  image quality, rights, source reliability) — never collapsed into one number.
- Thresholds start at 95 / 80 / below-80-hold, configurable, and **rights and
  safety gates are absolute**: a 99% record with an unresolved licence does not
  publish.
- Reuse `approvals` + `approve_catalog_product()`, **but it must gain the same
  rights gate as `promote_import`**: today it sets `is_active` with no image
  rights check (`013_catalog_platform_p1.sql:263-267`), so an admin approving an
  existing imported product can activate it while its licence is unresolved.
  Reusing it unchanged would leave the gate bypassable by the button meant to be
  the safe path. Test that case explicitly.
- Version history through the existing `change_history`.
- Admin can approve, reject, correct, merge (via `catalog_merge_suggestions`),
  replace an image, re-categorise and restore a previous version.

**Tests:** every gate refuses independently; promotion is transactional (a
failure mid-way leaves nothing half-published); RLS: a merchant cannot read an
import row.

---

## Phase 7 — Admin surfaces

Sources (health, last crawl, licence state), review queue (original vs enhanced,
extracted fields with per-field source, confidence shown as _components_), usage
(storage, jobs, failures) and alerts at **70/85/95%** of _our_ thresholds — never
labelled as a provider's limit.

`product_provenance` needs an `is_admin()` read policy for this to be possible
(SECURITY_AUDIT Z-09).

**Rule:** no fake metrics. If a number is not measured, the field is absent.

---

## Phase 8 — Automation

Bounded concurrency, per-source limits, idempotent jobs, backoff with a maximum,
dead-letter state, manual retry/cancel, timeouts, and a cost guard: an expensive
stage cannot run continuously. Scheduled via `pg_cron` where the work is SQL, via
a runner where it is not.

**Tests:** duplicate schedule does not double-run; retry respects backoff; a
poison job lands in dead-letter and stops consuming quota; a failed image job
never loses the extracted product data (the two are independently recoverable).

---

## Phase 9 — Hardening

Security re-audit against this plan's own promises, performance on a mid-range
Android over throttled 3G (image work never in the request path), restore of a
provider copy, rollback rehearsal for each migration, and update
`docs/zpima/OPERATIONS.md` + `COST_MODEL.md`.

---

## 5. Decisions that need explicit approval (stopping points)

1. **A runner for native image work.** GitHub Actions is free and recommended; a
   container host costs money and needs a card. Nothing in Phase 5 proceeds
   without this choice.
2. **Turning off importer auto-publish.** Products that appear today stop
   appearing until promotion approves them.
3. **DDL on `product_images` / queue job types.** Changes behaviour for any
   existing consumer; the cron body must be updated in the same change.
4. **Displaying OFF attribution vs withholding OFF images** until attribution is
   rendered. I recommend withholding.
5. **Any paid data source** (GS1 India, distributor feeds with fees, Apify,
   Firecrawl). None is proposed.

---

## 6. Acceptance criteria — current honest status

| ZPIMA §27 criterion                      | Status today                                                                                                                                                                                                           |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authorized source discovery works        | Partial — OFF food and AGMARKNET are wired (`catalog-enrich`, `catalog-ingest`); **Open Beauty Facts is not** (the OBF adapter is Phase 2 work). No rights gate on any of it.                                          |
| Product information extracted correctly  | Partial — extraction exists, invents `unit_label` and `is_veg` (Z-03)                                                                                                                                                  |
| Product identity matching works          | **No** — `catalog-ingest` matches an existing product by barcode only (`:406-410`). There is no name matching, no variant matching, no image matching.                                                                 |
| Duplicate records detected               | **No** — the table `catalog_merge_suggestions` exists and a comment promises "duplicates → merge suggestions only", but **no code inserts into it**. Nothing detects duplicates today.                                 |
| Images undergo quality checks            | **No**                                                                                                                                                                                                                 |
| Safe enhancement works                   | **No** (and blocked on infrastructure)                                                                                                                                                                                 |
| Original images preserved                | Not yet — no original/derivative split until ZISE P4                                                                                                                                                                   |
| Image rights validated                   | **No** — stored, never enforced (Z-06)                                                                                                                                                                                 |
| Staging and review workflows work        | **No** (Z-01)                                                                                                                                                                                                          |
| Approved products publish correctly      | **No** — publishing is automatic today                                                                                                                                                                                 |
| Seller price/inventory isolated          | **Yes**, structurally                                                                                                                                                                                                  |
| Background jobs survive failures         | **No** — `catalog_ingest_queue` has `attempts` and `last_error` columns, but nothing increments `attempts`; a failing job is marked `failed` and stays there. The columns are a place to put the truth, not the truth. |
| Admin can inspect and control processing | Partial — approvals RPC only                                                                                                                                                                                           |
| Security and RLS tests pass              | **Yes** — 123/123 tables RLS, tamper suite green                                                                                                                                                                       |
| Existing functionality intact            | **Yes** — all gates green at `b565b57`                                                                                                                                                                                 |
| Performance and cost monitoring          | **No**                                                                                                                                                                                                                 |
| Documentation updated                    | **Yes** — this document set                                                                                                                                                                                            |

Read that column honestly: the system is **safe but not autonomous**. Phases 3,
4 and 6 are what turn it from "a scraper that publishes" into "an importer that
proposes". Nothing else in the list matters as much.

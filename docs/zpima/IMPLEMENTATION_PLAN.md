# ZPIMA — implementation plan

Derived from `ARCHITECTURE_AUDIT.md`: this is the plan for **this** repository, not
a greenfield one. The governing constraint from the ZISE work still applies —
**app speed first, storage cost second, no new infrastructure that has to be paid
for** — and every phase must end green on the existing gates.

A phase is done when: its tests exist and pass, `npm test`, `check-structure`,
`check-db-invariants`, `check-grant-hygiene`, `verify-export` and the SQL tamper
suites are green, and the change is one reviewable PR.

---

## Phase legend

| Status           | Meaning                                |
| ---------------- | -------------------------------------- |
| ✅ done          | merged with tests                      |
| 🔨 in progress   | code exists on a branch                |
| ⬜ not started   | —                                      |
| ⚠ needs decision | blocked on a human choice (cost/legal) |

---

## Phase 1 — Foundation ✅ (mostly shipped as ZISE)

| Deliverable                                                      | State                                     |
| ---------------------------------------------------------------- | ----------------------------------------- |
| Media registry (`095`) with RLS, retention, legal holds, erasure | ✅ merged `b565b57`                       |
| Upload sessions + quota function (`096`)                         | ✅ merged                                 |
| One vocabulary in SQL + TS, Deno copy generated                  | ✅ merged (`packages/shared/src/zise.ts`) |
| Tamper suite + mutation proof (8 mutations)                      | ✅ merged                                 |
| Staged product imagery in the app (`ProductStage`)               | ✅ merged                                 |

**Remaining foundation work for ZPIMA specifically:**

- ⬜ `zpima_jobs` / `zpima_job_attempts` / `zpima_job_events` — the job spine. A
  cron call today leaves no row when it fails; this is the smallest table set that
  fixes that (attempt count, last error, next attempt at, dead-letter flag).
- ⬜ `zpima_audit_logs` — append-only admin action log.
- ⬜ A `config` surface for thresholds (confidence bands, quotas, source pacing)
  readable by both SQL and TypeScript, so no threshold is duplicated.

---

## Phase 2 — Gateway (in progress, 🔨)

`r2-presign-upload` is the known hole (see `SECURITY_AUDIT.md` S1–S3). The
replacement is a registry-backed function, not a second presigner.

| Step                                                                                       | State                              |
| ------------------------------------------------------------------------------------------ | ---------------------------------- |
| Contract: purposes, namespaces, providers, limits, quotas, state machine                   | ✅ `packages/shared/src/zise.ts`   |
| `media_upload_sessions` + `media_owner_usage`                                              | ✅ `096`                           |
| Storage adapter (`r2` public / `supabase_private`) — presign PUT, HEAD, signed GET, delete | ⬜ next                            |
| `zise-media-gateway` with `init` / `confirm` / `read` / `abort`                            | ⬜ next                            |
| Server-side confirm: HEAD object, compare bytes + content-type + checksum, then `ready`    | ⬜                                 |
| Switch `RequestItScreen` to the gateway; delete the legacy function                        | ⬜ after the new path is exercised |

**Acceptance:** an upload can be initiated, verified, and read back; a quarantined
asset has no public URL; a replayed `init` returns the same asset; a lying
`content_type` is rejected at confirm.

---

## Phase 3 — ZPIE adapters (⬜)

Extend, do not replace, `catalog-ingest`:

1. Extract the OFF fetch + parse into `_shared/sources/openfoodfacts.ts` with the
   licence constants it already carries.
2. Add the `sources` row usage: every ingest writes `sources.slug` and provenance.
3. Add a second adapter (manufacturer harvest by hand-curated URL list, or seller
   barcode scan) to prove the interface is real.
4. Per-domain pacing + backoff in the adapter, not in the caller.
5. Fixture tests: a recorded OFF response parses; a 429/HTML/empty response is
   handled without writing a product.

**Not in this phase:** Crawlee, Playwright, Scrapy, Firecrawl, Apify. They need a
runtime that does not exist here (see `ARCHITECTURE_AUDIT.md` §8.1) and no current
source requires JS rendering.

---

## Phase 4 — Staging, identity and matching (⬜)

Highest data-integrity risk in the whole programme, so it is deliberately narrow:

1. `product_import_staging` — every scrape lands here first, never in `products`.
2. Barcode-first matching: exact `barcodes` hit → same product. Nothing else may
   auto-link.
3. **Pack-size rule as code:** two different `unit_label` quantities are two
   variants. A test asserts 100 g / 500 g / 1 kg never collapse into one row.
4. Name-similarity matching produces `catalog_merge_suggestions` only.
5. Per-field provenance: `product_import_fields` records source + verification for
   each imported field, so "where did this MRP come from" is answerable.
6. `product_data_versions` before any merge is allowed to run — a merge without
   version history is unrecoverable.

**Acceptance tests:** same product different pack size → two variants; different
products with similar names → no merge; missing barcode → review; duplicate source
records → one staging row per source, one suggestion.

---

## Phase 5 — Image quality (⬜, ⚠ compute decision)

1. **Cheap first, no AI:** resolution, blur (variance of Laplacian), exposure,
   aspect ratio, and a perceptual hash (pHash) for duplicates. All are
   deterministic and need no model.
2. `product_image_quality` stores metrics + a score + the algorithm version.
3. OCR of the pack for identity checks (Tesseract-class) runs **outside** the
   standard Worker runtime; where it runs is the compute decision.
4. Enhancement is **conservative and reversible only** at first: crop, white
   balance, contrast, resize, WebP. No generative upscaling, no background
   synthesis, no label reconstruction.
5. Identity guard: enhanced output must keep OCR text and perceptual hash close
   enough to the original, or the original is kept and a review task is created.

**Decision needed:** where the heavy processing runs (CPU-only in a scheduled job
vs. a GPU worker). Recommendation: ship steps 1–2 and 4 with CPU-only transforms,
and treat upscaling as a later, optional phase — the brief's own rule is "never
enhance every image".

---

## Phase 6 — Approval and publishing (⬜)

1. Publish gate as a single SQL function so there is one definition:
   identity verified + provenance present + rights resolved + required fields valid
   - no open duplicate + no unresolved conflict.
2. Confidence bands 95/80 from the brief, but **rights and safety gates are
   absolute** — confidence cannot override them.
3. Admin actions (approve, reject, correct, merge, replace image, change category)
   each write `zpima_audit_logs`.
4. `product_data_versions` powers "restore previous version".

**Acceptance:** the gate is proven able to fail — a mutation test that removes the
rights check must turn the suite red (the pattern already used in PR #227).

---

## Phase 7 — Admin surface (⬜)

Extend `CatalogReviewScreen` rather than adding a parallel screen. Needed views:
source health, image review (original vs enhanced, scores, rights), job board
(retry/cancel), usage (storage, quota bands 70/85/95). **No fabricated metrics** —
every number comes from a query with a `null` state when unknown.

---

## Phase 8 — Automation (⬜)

`pg_cron` stays the scheduler. Jobs claim rows from `zpima_jobs` with
`for update skip locked`, record attempts, back off exponentially, and dead-letter
after N. Duplicate-execution protection is the row claim itself, not the cron
schedule.

Suggested schedule (all configurable): daily discovery, incremental refresh, image
quality sweep, broken-image sweep, stale review, orphan asset sweep, usage sample.

---

## Phase 9 — Hardening (⬜)

Security checklist from `SECURITY_AUDIT.md` §5, performance budget checks
(entry-chunk budget already enforced), rollback documentation for every migration,
and an honest `TEST_REPORT.md`.

---

## Cost model (current, no new services)

| Item            | Today                          | ZPIMA effect                                                    |
| --------------- | ------------------------------ | --------------------------------------------------------------- |
| Supabase        | existing plan                  | DB rows + private storage growth; quota bands alert at 70/85/95 |
| Cloudflare R2   | existing free tier (10 GB)     | public catalogue images                                         |
| Edge Functions  | included invocations           | crawler/report calls; bounded by `limit ≤ 20`                   |
| LLM providers   | free-tier chains already wired | text normalisation only                                         |
| Image compute   | none                           | **the only real new cost** — deferred by design (Phase 5)       |
| Crawler runtime | none                           | **not added**; HTTP-only adapters                               |

No paid service is introduced by this plan. Two phases carry a decision point
(Phase 3 crawler runtime if needed, Phase 5 image compute); both are marked ⚠ and
neither is required for phases 1–4 to deliver value.

---

## What "done" looks like for the first release

A merchant or an operator can add a product from an authorised source; it lands in
staging with provenance; identity is checked by barcode; pack sizes are separate
variants; images pass a deterministic quality check and carry a rights state; the
product publishes only if the gate says so; and every one of those steps leaves a
row that a human can inspect and reverse.

# ZPIMA — Security & Data-Integrity Audit (Phase 0)

**Audit date:** 2026-11-26 · **Branch:** `arena/565f9ef2-zaff-it-v2` @ `b565b57`
**Method:** read the code and the migrations, then build the database from all 112
migrations and query it. Findings are marked **Confirmed** (reproduced or read
directly in code) or **Theoretical** (a design gap with no current exploit path).
This document does not repeat `SECURITY_FINDINGS.md` (2026-12-09) or
`AUDIT_REPORT.md`; where they overlap, the cross-reference is named.

Severity is about _consequence_, not effort: a wrong pack size on a food product
is worse than a missing index, because the first is a customer holding a 500 g
pack they were sold as 1 kg.

---

## Z-01 · CRITICAL · Confirmed · Scraped data publishes straight into the live catalogue

**Evidence.** `supabase/functions/catalog-ingest/index.ts`

- `:406` looks up an existing product by barcode.
- `:430-449` **inserts into `products`** — the global master — with
  `verification_status: needsReview ? 'needs_review' : 'auto_published'` and
  `is_active: !needsReview`.
- `:427` updates an existing product (gap-fill only — see the credit in Z-01b).
- `:483`, `:537` overwrite `products.image_url` with a fetched or hosted image.

**Why it matters.** `is_active: true` is the customer-facing switch. A product
discovered from Open Food Facts is therefore **live in the shop** with no human
decision, no rights check on its photograph, and no per-field validation. ZPIMA
§3 ("never allow scrapers to write directly into production product tables") is
violated in the strongest possible way: not a staging bypass, an auto-publish.

**Aggravating:** `products.verification_status` has **no CHECK constraint**
(`012_catalog_platform.sql:23` — `text not null default 'unverified'`). Any
reader that gates on this column can be defeated by a typo, and nothing stops a
writer inventing a new state.

**Fix (Phase 3).** A staging table plus a promotion RPC that is the only writer
of `products` for imported rows, and `is_active` never set by the importer. Add a
CHECK on `verification_status` as part of the same migration, listing the states
the promotion RPC actually uses.

### Z-01b · Credit where it is due

The **field** update path is not destructive: every text assignment is guarded by
`if (!existing.x)`, so a verified name or description is never overwritten by a
worse one. That is better than most scrapers and the replacement must keep it.

Two paths are not guarded, and the distinction matters for anyone replacing this
code:

- `:471-483` — a successful mirror to R2 overwrites `image_url` unconditionally
  with the hosted copy.
- `:520-537` — the Commons job writes `image_url` unconditionally, replacing
  whatever was there.

So "non-destructive" is true of text fields and false of the image field, which
is the field a rights gate cares about. The staging work must carry the guard
onto `image_url` too.

---

## Z-02 · CRITICAL · Confirmed · The schema still permits fabricated product photographs

**Evidence.** `012_catalog_platform.sql`

- `:73` `kind text not null check (kind in ('real','generated','seller'))`
- `:78` `status text not null default 'approved'`
- `:85-87` `create policy … on public.product_images for select to anon, authenticated using (status = 'approved')`
- `013_catalog_platform_p1.sql:239` keeps `'image_generation'` as a valid
  `catalog_ingest_queue.job_type`.

**Why it matters.** Read those three lines together: a row with
`kind = 'generated'` defaults to `approved`, and `approved` is readable by
`anon`. An AI-generated picture of a product would be **publicly visible the
moment it is inserted**, with no human in the loop. That is precisely the
outcome ZPIMA §10 forbids ("never replace an original photograph with a
hallucinated product render") and the outcome the standing constraints forbid
twice.

No code currently inserts `kind = 'generated'` (verified: zero references outside
the migrations, zero rows in `product_images`), so this is a **loaded gun, not a
fired one** — which is exactly when it is cheapest to make safe.

**Fix (Phase 3, needs your approval — DDL on a live CHECK).**

1. `status` default becomes `pending_review`.
2. A CHECK that a `generated` row can never be `approved` without
   `reviewed_by`/`reviewed_at`.
3. Drop `image_generation` from the queue CHECK — or keep it and have the worker
   refuse it, which is a smaller blast radius but leaves the invitation in place.

My recommendation is 1+2 and to keep the job type with an explicit refusal, so a
stale cron body fails loudly instead of erroring on an invalid enum.

---

## Z-03 · HIGH · Confirmed · Pack size and the veg mark are invented when unknown

**Evidence.** `catalog-ingest/index.ts:434-441`

- `unit_label: ai?.out.unit_label ?? off.quantity ?? '1 pack'` — `unit_label` is
  NOT NULL, so when the source has no quantity the importer writes **`'1 pack'`**.
  That is not a placeholder; it is a fabricated pack size shown to a customer.
- `is_veg: /vegetarian|veg/i.test(off.ingredients_text ?? '')` — a regex over an
  ingredient list decides a green-dot claim. `"vegetable oil"` matches `/veg/`.

**Why it matters.** This is not a style problem, it is the one class of error the
whole project says it will not make. We have already measured that OFF pack sizes
disagree with the physical product (an earlier pass found Parle-G listed as both
75 g and 50 g, and butter listed as "250" with no unit). And `is_veg` in India is
a legal marking with a statutory symbol, not an inference.

**Fix (Phase 3).** `unit_label` becomes nullable for imported rows (or the
importer writes a sentinel that promotion refuses); `is_veg` is never set from a
regex — it becomes `unknown` until a human or an authorized feed says otherwise.
Both are consumer-protection issues, not just data hygiene.

---

## Z-04 · HIGH · Confirmed · Uploads are unverified and public before they exist

**Evidence.** `supabase/functions/r2-presign-upload/index.ts`

- Validates only the _declared_ `content_type` and `file_ext` (`:16-23`) — no
  file signature, no size, no checksum.
- Writes no registry row: after the PUT, nothing records that the object exists.
- `:220-223` returns `public_url` for `product_image` **at presign time**, before
  any byte has been uploaded. A public URL for a file that does not yet exist,
  and will never be checked.

**Why it matters.** Anyone with a merchant role can point a signed PUT at the
public bucket and upload anything with a `.jpg` key — including a page of
different content — and the catalogue will serve it. This is the gap 095/096 and
the P2 gateway exist to close.

**Fix (P2, in progress).** `zise-media-gateway` with `init → confirm → read`:
a quarantined asset has no URL at all (`publicUrlFor` returns null unless
`status = 'ready'`), and `confirm` verifies size and content-type against what was
declared before flipping the status.

---

## Z-05 · HIGH · Confirmed · Ops secrets live in a database table

**Evidence.** `infrastructure/database/020_catalog_ingest_token_ops.sql` —
`ops_catalog_ingest_token(id int primary key, token_text text, rotated_at)`.
The cron body in `012_catalog_platform.sql:134-146` reads the token from that
table and puts it in an `x-ingest-token` header.

**Assessment.** The table is locked down correctly (RLS on, **no policies**, so
`anon`/`authenticated` get zero rows; only `service_role`/`postgres` can read it).
Storing a rotating ops token there instead of in a repo literal is a real
improvement over what it replaced — the file's own header documents that the
literal had been committed and exposed in git history.

The residual risks are: (a) any `service_role` leak leaks every function token at
once, because they are all in one readable place; (b) `CATALOG_INGEST_TOKEN` and
`ENRICH_TOKEN` are long-lived static strings compared with `!==` — no rotation
procedure, no per-caller identity, no rate limit; (c) the token is embedded in
the _cron job definition_, so rotating it requires rescheduling.

**Fix (Phase 1, cheap).** Prefer a Supabase Vault-style secret or the function's
own env var, keep the table only as a rotation _log_. Add constant-time compare
and a documented rotation runbook. Full replacement is not required for ZPIMA to
proceed; it is a hardening item.

---

## Z-06 · MEDIUM · Confirmed · No rights enforcement before an image is served

**Evidence.** `catalog-ingest` stores `product_provenance.license` and
`.attribution` (`:454-462`) — genuinely good, and better than most projects. But:

- Nothing checks the licence **before** an image is used. `source_licenses` has
  `commercial_use` and `share_alike` columns and no code reads them.
- `grep -rn attribution apps/mobile/src` returns **zero** catalogue attributions.
  OFF images are `CC BY-SA 4.0`; displaying them without attribution is a licence
  breach, not a nicety.

**Fix (Phase 3/6).** A rights gate in promotion: `commercial_use = true` and
`attribution_required` implies an attribution string that the UI can render.
Until the UI renders it, OFF images stay out of the customer path — the bundled
art already in the app is the correct fallback.

---

## Z-07 · MEDIUM · Confirmed · No per-source rate limiting, no robots handling

There is `_shared/rateLimit.ts` (used for user-facing endpoints), but the
catalogue path has its own ad-hoc pacing: `catalog-enrich/index.ts` sleeps 1.2 s
between OFF calls after observing 503s. That is a good empirical fix and a bad
architecture: the limit lives in one function instead of being a property of the
source.

**Fix (Phase 2).** Per-source limiter keyed on the `sources` row, with
concurrency 1 per domain to start, and a persisted last-run timestamp so a
restart cannot burst.

---

## Z-08 · MEDIUM · Theoretical · No SSRF guard for future fetchers

No generic URL fetcher exists today, so there is nothing to exploit. The moment
one is added (Phase 2), the following must be true _by construction_, because
retrofitting is what always fails: `https` only, DNS resolved and checked against
private/loopback/link-local ranges, redirects capped and re-checked, response
size capped, timeout enforced, and an allowlist derived from `sources.base_url`
rather than from request input.

---

## Z-09 · LOW · Confirmed · Eleven tables are RLS-on with no policy

`delivery_handover_otps, notify_sweep_state, notification_dispatches,
rate_limit_events, product_provenance, zaffy_answer_cache, sms_hook_attempts,
catalog_ingest_queue, ops_catalog_ingest_token, referral_tier_grants,
delivery_offer_declines`

For most of these this is correct and deliberate (service-role only; the
grant-hygiene gate lists 7 sanctioned exceptions). The one worth a second look is
`product_provenance`: it is the audit trail ZPIMA §6 depends on, and **no admin
can read it through the API** — so "review the source evidence" (ZPIMA §15) is
not currently possible from the admin app.

**Fix (Phase 7).** Add an `is_admin()` read policy. Nothing else changes.

---

## Z-10 · LOW · Confirmed · Housekeeping

- `image-search/` at repo root: 1.4 MB of downloaded product photos, **untracked**
  (0 files in git), referenced by no code. Not a leak; it is leftover scratch that
  should be deleted or moved under an ignored path so nobody mistakes it for
  assets.
- Semgrep is red on `main` and on this branch. Pre-existing and unrelated to
  ZPIMA; recorded here so a future reader does not attribute it to this work.

---

## What is genuinely solid

Recorded because the replacement work must not damage it:

1. **123/123 tables have RLS enabled**, 201 policies. That is unusual and it is
   the reason a bad query fails closed.
2. **The licence model is real**: `source_licenses` carries `commercial_use`,
   `attribution_required`, `share_alike` — the three facts a rights decision
   actually needs.
3. **Queue claiming is a CAS** (`update … eq('status','pending') … select`), so
   two workers cannot process the same job. The retry/health layer is missing,
   not the safety.
4. **The global-master / local-listing split is structural**: `store_products`
   has no `source_system` column, so a scraped price cannot reach a seller's
   price even by accident.
5. **Tokens are compared server-side, never in the client**, and the presign
   function authorizes roles per purpose before signing.

---

## Findings that need your decision before Phase 3

| #   | Decision                                                                           | Why it needs you                                                                 |
| --- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 1   | Turn off auto-publish from the importer (`is_active` never true for imported rows) | It stops products appearing in the shop that appear today. Correct, but visible. |
| 2   | Change `product_images.status` default and add the generated-image guard           | DDL on a live table; a CHECK change needs a row-count check first.               |
| 3   | Drop or refuse `image_generation` in the queue                                     | Removing a job type is a contract change with the cron body.                     |
| 4   | Stop writing `'1 pack'` / regex `is_veg`                                           | Imported rows currently on screen may lose a field they visibly have today.      |

None of these is a paid dependency or a data-loss risk; all four are "the safe
behaviour looks like a regression for an hour".

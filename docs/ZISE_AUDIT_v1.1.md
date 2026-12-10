# ZISE v1.1 — Audit Report (Phase 1, as the spec demands)

**Date:** 2026-12-10
**Audited artefact:** `ZAFF-IT-ZISE-v1.1.zip` (Drive id `1172jIwbDE7g4vULxCc1m6g8lJB8Vre-S`, 36,875 bytes, modified 2026-12-10T11:25Z)
**Audited against:** `main` @ `5256a79`
**Verdict:** the architecture is worth building. **This codez cannot be merged as-is — the two halves do not agree with each other.**

---

## 0. The one-line summary

The zip contains three layers that were each written to a different contract:

| Layer                         | Thinks the registry looks like                                                          | Verdict                                  |
| ----------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------- |
| `005_zise_media_engine.sql`   | `owner_user_id`, `purpose`, `storage_provider`, `bucket_name`, `byte_size`              | self-consistent, correct, RLS is good    |
| `zise-media-gateway/index.ts` | `owner_id`, `provider`, `bucket`, `declared_size_bytes` (no `purpose`, no `visibility`) | **cannot insert a single row** (see B1)  |
| `packages/shared/src/zise.ts` | `purpose`, `storage_provider`, `bucket_name` — matches the SQL                          | correct contract, ignored by the gateway |

The shared TypeScript contract agrees with the migration. The SQL is internally consistent. **The edge function is the odd one out, and it is the layer that talks to both.**

The archived mobile client is a second, independent mismatch: `ziseClient.ts:332-357`
sends `content_type` _inside_ `variants` and omits top-level `mime_type`,
`file_ext` and `size_bytes`. The gateway validates those fields before it ever
reaches the insert (`index.ts:50-59,282-285`), so the archived app's requests are
rejected with **400**, not 500. Two different failures with two different causes —
the 500s only apply to requests that get past validation to the incompatible
insert. Both must be fixed before any of this client code is adopted.

---

## 1. Audit of the _existing_ repo — the zip's Phase 1 claims

The spec's first instruction is "audit what is already there, do not replace what works." Its own audit contains claims about this repo. Checked each:

| Zip's claim                                                          | Reality                                                                                                                                                                                                                                                                                             | Verdict        |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `expo-image` is missing from `apps/mobile/package.json`              | Present since before this task: `"expo-image": "~58.0.19"`, already used by `ProductCard`, `CompactProductCard`, both rails                                                                                                                                                                         | ❌ **wrong**   |
| `expo-image-manipulator` is missing                                  | Correct — not in `package.json`                                                                                                                                                                                                                                                                     | ✅ right       |
| `user_roles.role` lacks `'pharmacist'`                               | Correct — `001:42` constrains to `customer, merchant, rider, admin`                                                                                                                                                                                                                                 | ✅ right       |
| archived `005` replaces the `user_roles` role CHECK wholesale        | **Wrong** — `033_w7_verticals.sql:37-40` added `service_provider` and `044_wave_a_integrity.sql:666-671` grants it during approval; the archive's replacement (`005:15-18`) omits it, so applying it on a live database either rejects existing `service_provider` rows or blocks the next approval | ❌ **blocker** |
| `r2-presign-upload` has no `idempotency_key`                         | Correct — no idempotency in the function                                                                                                                                                                                                                                                            | ✅ right       |
| `r2-presign-upload` has no `media_assets` registry                   | Correct                                                                                                                                                                                                                                                                                             | ✅ right       |
| No `parchi_scan` / `prescription_upload` namespaces                  | Partly wrong — `customer_request_photo` purpose already exists for prescriptions (added in the Request-It work)                                                                                                                                                                                     | ⚠️ stale       |
| `profiles.avatar_url`, `products.image_url` are unverified free-text | Correct, and this is exactly what PR #226 worked around with bundled art                                                                                                                                                                                                                            | ✅ right       |

**Net:** the audit is ~75% accurate. The `expo-image` error matters because it would have driven an unnecessary dependency install; the rest is sound and the direction is right.

### What the repo already has that ZISE must not duplicate

- `scripts/check-structure.mjs`, `check-db-invariants.mjs`, `check-grant-hygiene.mjs` — ZISE tables will be caught by these automatically if written to repo convention.
- SQL tamper suites in CI (`disposable PostgreSQL 16`) — the migration will actually be executed against a real Postgres before merge.

**What this gate does not do**, stated so nobody leans on it wrongly: it replays SQL files and runs SQL suites. It never executes gateway or OCR TypeScript, so it cannot catch the gateway↔schema contract mismatch (B1–B3) on its own. `run.sh` also _counts_ migration failures and continues (`infrastructure/tests/disposable/run.sh:104-118`), and CI asserts the suite count, not that all 111 migrations applied (`ci.yml:184-194`). Catching B1–B3 needs a targeted check that applies the new migration and then exercises the gateway against the resulting schema — that is P2 work, not something the existing gate already gives us.

- `verify-export.mjs` entry budget (currently 6652/6652 KB, zero headroom).
- A working R2 presign function with SigV4, used by Request-It photo upload today.

---

## 2. Blocking defects — the code cannot work

### B1. `media_assets` insert uses eight column names that do not exist

The gateway's insert (`index.ts:385`) against the table created by `005`:

| Gateway writes              | Migration has                   | Result                     |
| --------------------------- | ------------------------------- | -------------------------- |
| `owner_id`                  | `owner_user_id`                 | column does not exist      |
| `provider`                  | `storage_provider`              | column does not exist      |
| `bucket`                    | `bucket_name`                   | column does not exist      |
| `declared_size_bytes`       | `byte_size`                     | column does not exist      |
| `sha256`                    | `sha256_hash`                   | column does not exist      |
| `public_url`                | _(no such column)_              | column does not exist      |
| `quarantine_expires_at`     | `expires_at`                    | column does not exist      |
| `status: 'quarantine'`      | `status` allows `'quarantined'` | check-constraint violation |
| `entity_type`, `entity_id`  | _(no such columns)_             | column does not exist      |
| `purpose` (NOT NULL in SQL) | **never sent by the gateway**   | NOT NULL violation         |

Every `upload-init` call returns a 500. Not a subset — **all of them**. There is no code path in the gateway that produces a valid row.

### B2. `'parchi-scan'` is not a valid namespace in the database

- Gateway: `PRIVATE_NAMESPACES = [..., 'parchi-scan']`
- Migration: `namespace IN (..., 'media-quarantine')` — `'parchi-scan'` is **absent**, hyphens vs underscores aside.

So even after fixing B1, every handwritten-list upload fails on the CHECK constraint. `'parchi_scan'` exists only as a _purpose_, which is a different column. The renames are also inconsistent project-wide: the purpose is `parchi_scan` (underscore), the namespace is `parchi-scan` (hyphen), and the table's own check uses `media-quarantine` (hyphen). Nothing in the repo uses hyphens in identifiers.

### B3. Namespace vocabulary mismatch between the three layers

|            | Zip SQL            | Zip gateway                             | Zip shared contract |
| ---------- | ------------------ | --------------------------------------- | ------------------- |
| quarantine | `media-quarantine` | _(absent — uses per-namespace buckets)_ | ?                   |
| parchi     | _(absent)_         | `parchi-scan`                           | `parchi_scan`?      |

The architecture doc's own namespace matrix (§2) lists `media-quarantine` and **no** parchi namespace — so the doc, the SQL and the gateway are three different opinions.

---

## 3. What is genuinely good and should be kept

This is not a throwaway. These parts are better than what is in the repo today and should survive the rewrite:

1. **`005`'s read-side RLS is correct and tight; its write side is not.**
   13/13 tables have RLS, 25 policies, and the read predicates are the right shape
   (see below). One write path is genuinely wrong: `prescriptions_insert_own`
   checks only `customer_id = auth.uid()` while the `status` CHECK accepts
   `verified`, so a customer can insert their own prescription already marked
   `verified`, with no pharmacist decision recorded. The dosage guard is attached
   to `prescription_ocr_fields`, so it does not cover this path. The fix is one
   predicate — `AND status = 'uploaded'` — and it is a **precondition of
   adopting 005 at all** for P5. The public-read policy is genuinely safe: `visibility = 'public' AND namespace IN (catalog/shop/service) AND status IN ('approved','ready')`. A prescription cannot leak through that read policy even if `visibility` were mis-set, because the namespace predicate is ANDed. Private read is owner ∨ admin ∨ (medical ∧ pharmacist) ∨ (order ∧ customer/merchant/rider-of-that-order). This is the right shape.

2. **All helper functions it depends on already exist** with matching signatures — `has_role(text)`, `is_admin()`, `is_merchant_owner_of_store(uuid)`, `is_rider_for_order(uuid)`. No new security-definer surface needed.

3. **The dosage safety invariant is the most important thing in the whole zip.** `enforce_dosage_ocr_needs_review` — OCR can never auto-confirm a dosage; a human pharmacist must. That is a correct, defensible rule for a medicine feature and it must not be lost in a rewrite.

4. **The `media_retention_rules` / `media_legal_holds` split**, with legal hold blocking prune, is the right way to model "delete after 45 days _unless_ there's a dispute."

5. **The performance rules in §6 of the spec** (visible-only loading, 320px cards, cursor pagination, no blocking transform, placeholder-first) are all things this app already does or should — and they are cheap.

6. **`idempotency_key` + `Content-Length` bounds** on presigned URLs is a real improvement over the current `r2-presign-upload`, which signs only `content-type;host` with `UNSIGNED-PAYLOAD`.

---

## 4. Missing entirely (spec asks for it, zip does not have it)

- **No tests.** Zero. Not a single SQL tamper test, no TS unit test, no fixture. The repo's CI would run them and there are none to run. This migration touches medical data — it cannot go in untested.
- **No `media_storage_locations` / `media_provider_health`** tables that §9 of the spec lists. Not fatal (the provider can be a column on `media_assets`, which it already is), but the spec and the code disagree about their own design.
- **No migration number discipline.** It is called `005_` — the repo is at `094_`. If merged as-is it sorts into the middle of history and any future replay applies it in the wrong order, after tables it re-creates with `IF NOT EXISTS` and constraints it may conflict with.
- **No adapter layer.** §12 demands "centralised adapter for provider switching"; the gateway hard-codes three providers in an `if/else` at line 347. That is the opposite of an adapter.
- **`parchi_scan`'s 7-day TTL is unwired, not unseeded.** The retention-rules seed is not where the gap is; the gap is that no code path derives a 7-day `expires_at` for that purpose. A 095-style trigger (derive `expires_at` from the purpose's rule at insert time) is what closes it — seeding a row alone would not.

---

## 5. The strategic problem, stated plainly

The spec's own §11 says: _"audit first, do not replace what is wrong, release in small verified steps."_ This zip is a 3,581-line single drop-in covering database, gateway, OCR, mobile client, and three new UI surfaces, with **zero tests and layer contracts that do not match**. Merging it would break the app's SQL replay, and it would put untested code next to prescriptions.

The repo's rule, learned the hard way in #225 and #226, is that a green gate is the only proof a change works. This zip has no gates.

**Recommendation: do not merge the zip. Build ZISE phase by phase from it, starting with the layer that is actually correct.**

The archive under `docs/zise-audit/v1.1/` is verbatim third-party source kept as
evidence, not as code we maintain. It should be excluded from ESLint/Prettier so
its style never costs us a lint cycle or tempts anyone to "fix" a file whose only
job is to be what it was.

---

## 6. Proposed phasing (what I would actually ship)

Ordered so that each step is independently green and each step unblocks the next. Nothing here is a rewrite of the app.

| Phase  | Deliverable                                                                                                                                                                                | Why first                                                                             | Risk            |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- | --------------- |
| **P0** | Fix the three-way contract on paper: one namespace enum, one column list, one purpose enum — in `packages/shared/src/zise.ts` **and** the migration, generated from each other if possible | Everything else is blocked on it                                                      | none            |
| **P1** | `095_zise_media_registry.sql` — registry + retention + legal holds **only** (no prescriptions yet), with RLS from `005` corrected to repo conventions, plus SQL tamper tests               | This is the part of the zip that is right. It is also the part everything else needs. | low, reversible |

P1's tests must also cover **account deletion** (`profile` delete → what happens to
that user's `media_assets` and private objects) and the **mobile read endpoints**
(`signed-read` for cards/detail/prescription preview) as part of the gateway
contract — neither is a registry-only concern, but both were missing from the
first test pass and belong to the phase that defines the contract.
| **P2** | Gateway rewrite against the P1 schema: `upload-init` / `upload-confirm` / `signed-read`, with idempotency + length bounds, **no** Tigris yet (R2 + Supabase private only, both already configured) | Proves the registry works end to end without a new vendor | medium |
| **P3** | Add `expo-image-manipulator` + on-device variants; wire one real surface (product_image upload from merchant) behind the gateway | First user-visible win, small blast radius | low |
| **P4** | Migrate `products.image_url` to `media_assets`; bundled pack art in the app becomes the fallback it was always meant to be | Closes the loop with #226 | low |
| **P5** | Prescriptions: tables + dosage trigger + OCR function, **tested against tamper suite before any UI** | Medical. Last. With tests. | high if rushed |

**P5 is not just "port the archived OCR function".** Three things in the archive are
wrong independently of its column mismatches, and fixing the columns would leave
all three intact:

1. **Caller relationship is unchecked before the private download.** The archived
   `zise-prescription-ocr/index.ts:193-233` accepts any active `merchant` for a
   medical asset the caller does not own, without requiring an order or store
   relationship. SQL read policy does not govern that service-client download, so
   the policy cannot save it. P5 must assert the caller's relationship to the
   specific prescription before downloading or OCR-ing it.
2. **OCR persistence does not match the live schema** — a separate blocker from
   the download path; it must be reconciled against `005`'s actual columns, not
   ported as-is.
3. **Customer insert can self-verify** (see §3.1) — the `status = 'uploaded'`
   predicate is a precondition.
   | **P6** | Tigris as an _adapter_, only when R2 limits are actually hit | §12 says do not make R2 compulsory; equally, do not make Tigris compulsory | low |

---

## 7. Decisions I need from you before writing code

These are genuinely blocking — I can guess, but guessing on a medical-adjacent schema is how you get a second audit.

1. **Tigris now, or later?** The spec makes it Phase 3 "Critical"; the repo already has working R2 presign, and R2's free tier (10 GB) is larger than Tigris's (5 GB). My read: **stay on R2 for public media, add Tigris as an adapter later.** Tigris adds a vendor, a region question for Indian data, and env vars that do not exist yet — for zero current benefit at 16 products.
2. **Prescriptions in this pass, or registry first?** My read: **registry first**, prescriptions in a later PR with the tamper suite. Shipping medical tables with no tests is the one thing I will not do.
3. **`pharmacist` as a new role** — adding a role is a security-surface change (`has_role` is used by 25+ policies). Confirm you want a real 5th role rather than an `is_verified_pharmacist` flag on `profiles`.

---

_Audit performed by reading all 9 files in the archive against `main` @ `5256a79`. Every claim above is checkable: column list from the migration's own `CREATE TABLE`, gateway keys from `index.ts:385`, namespaces from `index.ts:15-16`._

---

## 8. What was actually built (Phase 1, shipped)

The three decisions in §7 were taken as follows, and the reasoning is in the
migration header rather than only here:

| Decision        | Choice                                                                   | Why                                                                                                                                                                                                          |
| --------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Public storage  | **R2 now**, Tigris as an adapter later                                   | R2's free tier (10 GB) is double Tigris's, the presigner already works in production, and 16 products do not need a second vendor. Adding a provider is a one-line `CHECK` change — deliberately cheap.      |
| Prescriptions   | **Registry first**, prescriptions in their own file with their own suite | Shipping medical tables with no tamper suite is the one thing the audit refused.                                                                                                                             |
| Pharmacist      | **Deferred** to the prescription phase                                   | `has_role('pharmacist')` against a role that does not exist is dead code; role and policies must land together.                                                                                              |
| Account erasure | **`on delete set null` + a recorded reason**, not `restrict`             | The first draft used `on delete restrict` next to tombstone rows, which made any profile that had ever uploaded anything permanently undeletable — a bug only the first erasure request would have surfaced. |

### `095_zise_media_registry.sql`

Three tables instead of the archive's ten: `media_assets`, `media_variants`,
`media_legal_holds`, plus `media_access_logs`. Every column the archive's
gateway got wrong is named once, correctly, and the decisions that matter are
constraints rather than conventions:

- `media_assets_private_never_public` — a `user`/`order` namespace cannot be
  marked public no matter what `visibility` says. This is the constraint that
  keeps a prescription out of a CDN even if someone edits the wrong field.
- `media_assets_provider_matches_visibility` — a public asset must be in R2.
- `media_assets_entity_complete` — `entity_id` without a type is unqueryable.
- `media_retention_expiry()` + a `BEFORE` trigger — `expires_at` is derived from
  purpose, so a client cannot make a delivery proof immortal.
- `media_mark_purged()` — the only delete path, refuses under an active hold,
  `service_role` only, and marks rather than deletes so the audit trail survives.
- `media_due_for_purge()` — the sweeper's predicate as a function, so the cron
  and the admin screen cannot disagree.
- `media_is_servable()` — lets a read path degrade to bundled art instead of a
  broken image, which is the fallback chain `ProductCard` already has.

**Account erasure is a schema property, not an app afterthought.** The owner link
is `on delete set null`, `owner_erased_at` records that the null was deliberate,
and `media_assets_owner_known_or_erased` refuses to store an ownerless asset with
no erasure record — so "nobody owns this" can only ever mean "we erased them". A
`BEFORE DELETE` trigger on `profiles` stamps `owner_erased_at` and
`purge_requested_at` on that person's assets, which makes their bytes due
immediately instead of at the end of a TTL they never agreed to outlive their
account.

`purge_requested_at` is a separate column because it has to be: the stamp trigger
derives `expires_at` from purpose on every write, so a shortened TTL would be
overwritten on the next touch, and an immortal asset's expiry must stay derived.
A deletion request is not a shorter TTL anyway — it is due _now_. Legal holds
still win, because `media_mark_purged` checks holds, not this column: "delete my
data" and "preserve this in a dispute" can both be true, and the hold is the
specific, audited, time-bounded one.

### `infrastructure/tests/media_registry_rls.sql`

24 assertion groups across privacy, write authority, retention, servability and
account erasure (P16). Run against a real PostgreSQL 16 built from all 111
migrations.

### `infrastructure/tests/disposable/prove-suite.sh`

A tamper suite that cannot fail is decoration. This script breaks the schema on
purpose — seven mutations — and asserts the suite goes red, with an un-mutated
baseline that must stay green. Two of the seven are reverse-mutations of the
erasure design: restoring the `restrict` FK, and dropping the erasure trigger.
Both make P16 fail, which is what proves P16 is testing the schema rather than
the seed.

**It found two false passes in the suite itself**, both of which had reported
success against a correct schema:

1. Re-issuing `SET LOCAL ROLE authenticated` silently drops the LOCAL
   `request.jwt.claims` from the enclosing scope, so `auth.uid()` still pointed
   at the _previous_ identity and P5 "passed" without testing anything.
2. `exception when sqlstate 'P0001' then null` catches `RAISE EXCEPTION` — which
   is how the test reports its own failure. R1 reported a pass while catching
   its own assertion.

Plus four bugs it found on the way:

3. `set_config('role', …)` is not a role switch. It sets a GUC named `role` and
   changes nothing; P10 was running as `service_role`, which bypasses RLS, so
   "an unrelated customer cannot read this" returned 1.
4. `bootstrap.sql` never granted `USAGE ON SCHEMA auth`, so `auth.uid()` failed
   with `permission denied` inside RLS policies — and that error is easy to
   mistake for a policy denial.
5. `grant-hygiene.test.ts` (existing) caught a missing `REVOKE`: Supabase default
   privileges give `anon` ALL on every new table.
6. The architecture boundary check (existing) caught `grant … to anon` without
   `revoke … from public` — Postgres grants `EXECUTE` to `PUBLIC` by default, so
   the anon grant was decorative.

### What is next

`096` uploads the bundled catalogue art to R2 and registers it, then migrates
`products.image_url` to `media_assets` with a dual-read window. Prescriptions get
`097` and their own suite. The gateway rewrite is `098`. Each is a separate PR,
each independently green — which is the standard the archive did not meet.

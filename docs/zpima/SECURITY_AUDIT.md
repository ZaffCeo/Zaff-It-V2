# ZPIMA — security audit of the surface it will touch

Scope: the parts of Zaff-It that ZPIMA adds to or depends on. Every item was
read out of the repository in this session; inferences are marked **assumption**.

---

## 1. Trust boundaries

```
mobile app ──HTTPS──> Worker/Edge Function ──service_role──> Postgres (RLS)
    │                        │
    │                        ├── presigned PUT ──> R2 (public) / Supabase Storage (private)
    │                        └── HTTPS ──> third-party sources (OFF, Wikimedia, …)
    │
pg_cron ──pg_net HTTP+token──> Edge Function ──> same as above
```

Three rules that must survive every ZPIMA change:

1. **The client never holds a service-role key or a storage credential.** It holds
   a short-lived signed URL and nothing else.
2. **Every write is server-authorised.** A client may not insert a row that claims
   a verification status, an owner, or a storage location.
3. **RLS is the floor, not the ceiling.** Functions are `security definer` with
   `set search_path = public`, and grants are revoked then re-issued explicitly
   (the repo's `check-grant-hygiene.mjs` enforces this).

---

## 2. Findings and their state

| #   | Area            | Finding                                                                                                                                                                                                                                           | Severity          | State                                                                                                                                          |
| --- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | Upload          | `r2-presign-upload` records nothing and returns a public URL for `product_image` **before** the bytes are verified. Anyone with a key can therefore publish an arbitrary public object.                                                           | **High**          | Open — fixed by the registry gateway (Phase 4 of the plan). Until then this function is the only public writer.                                |
| S2  | Upload          | No size, MIME, or checksum verification exists today; the function trusts `content_type` and `file_ext` from the body.                                                                                                                            | **High**          | Open — `validateUploadInit` + server-side HEAD verification exist as code (P2) but are not yet deployed.                                       |
| S3  | Upload          | Idempotency absent: a retried request mints a second object.                                                                                                                                                                                      | Medium            | Open — `096` provides the table; gateway not yet switched on.                                                                                  |
| S4  | Review UI       | `CatalogReviewScreen` is a client screen; whether it can write `verification_status` from the client is **unverified**. If it can, a compromised account can self-approve.                                                                        | **High if true**  | **Must be verified before ZPIMA adds fields to that screen.**                                                                                  |
| S5  | Ingest          | `catalog-ingest` is `verify_jwt=false` with a shared token in a header. Token comparison is the only gate; there is no per-caller rate limit or replay window.                                                                                    | Medium            | Accepted for now: it is invoked by cron and by an operator, and the token is not shipped to clients. To be re-checked when a crawler is added. |
| S6  | Ingest          | Body schema is `.strict()` with only `limit (1–20)`. **No caller-supplied URL**, so no SSRF via request body. Outbound hosts are constants (OFF, Wikimedia).                                                                                      | —                 | **Verified good.** Preserve this shape: an adapter must not accept a URL from a request.                                                       |
| S7  | Images          | `product_images.url` is a plain public URL with a free-text licence. Nothing enforces rights at read time; a query that forgets `status` serves pending images.                                                                                   | **High**          | Open — moves behind `media_assets` + `media_is_servable`.                                                                                      |
| S8  | Images          | EXIF/GPS is not stripped anywhere in the current path. A seller's home photo can ship location data to a CDN.                                                                                                                                     | Medium            | Open — must be stripped from every public derivative.                                                                                          |
| S9  | AI              | `catalog-ingest` sends product text to Gemini/Groq/OpenRouter. Today that is public catalogue text only. **If a prescription or KYC document is ever sent to those providers, that is a data-protection decision, not an implementation detail.** | High (if crossed) | Rule: medical content never leaves our infrastructure without an explicit recorded decision.                                                   |
| S10 | AI              | Model output is used for names/categories. A hallucinated brand or pack claim would be published as fact.                                                                                                                                         | Medium            | Partly mitigated: AI is forbidden from identity/numeric fields in `catalog-ingest`. Keep that rule and test it.                                |
| S11 | Job auth        | `pg_cron` → `pg_net` calls carry a shared token; the token lives in a DB setting readable by `service_role` roles.                                                                                                                                | Low               | Accepted; the DB is the trust boundary already.                                                                                                |
| S12 | Admin           | Admin actions are role-gated (`has_role('admin')`) and the repo has audited approval tables. New ZPIMA admin actions must write an audit row — not just check the role.                                                                           | Medium            | To implement.                                                                                                                                  |
| S13 | Storage         | Private medical media is in Supabase private buckets; public catalogue media in R2. There is no cross-provider failover, and there must not be one without a verified copy.                                                                       | —                 | **Correct by design.** Keep.                                                                                                                   |
| S14 | Registry        | `media_assets_private_never_public` + `media_assets_provider_matches_visibility` make "private namespace in a public bucket" unrepresentable.                                                                                                     | —                 | **Verified good** (PR #227, with a tamper suite that proves the constraint can fail).                                                          |
| S15 | Account erasure | A profile delete now records erasure and makes the owner's assets due for purge; legal holds still block the purge.                                                                                                                               | —                 | **Verified good** (P16).                                                                                                                       |

---

## 3. Things ZPIMA must not introduce

1. **A second image pipeline.** One registry, one presigner. S1 is the reason.
2. **Client-side verification of anything that matters.** A client may say "this is
   what I am uploading"; the server decides.
3. **A public URL for a private object**, in any table, ever — including a
   convenience column for a "preview".
4. **Service-role keys in the app bundle.** `verify-export.mjs` scans dist; keep
   that gate honest.
5. **Arbitrary outbound fetches from a request parameter.** If a future adapter
   needs a URL, it comes from `sources`, validated against an allowlist.
6. **Uploaded HTML/SVG served as-is.** No SVG in the accepted MIME list; any future
   SVG must be sanitised before it is ever served.
7. **PII in object keys or file names.** Keys are `prefix/owner-uuid/date/uuid.ext`
   by construction (`objectKeyFor`).

---

## 4. Data protection position (India, DPDP-shaped)

- Prescriptions and medical documents: **private only**, encrypted in transit and at
  rest by the provider, access-logged (`media_access_logs`), never in a public
  bucket, never in a CDN cache.
- Purpose limitation: an upload declares a purpose; the gateway refuses a purpose
  the caller's role cannot have.
- Erasure: a profile delete records `owner_erased_at` and requests purge; legal
  holds override, with a recorded reason.
- Retention: derived from purpose (`media_retention_expiry`), not chosen by the
  client.
- **Region:** the Supabase project's region must be confirmed before medical data
  is relied upon — the user has been asked before and it is still outstanding. This
  audit does not assume a region.

---

## 5. Required before ZPIMA can publish anything automatically

- [ ] S1/S2/S3 closed: registry-backed gateway is the only upload path.
- [ ] S4 verified: no client-writable verification status.
- [ ] S7 closed: every displayed image resolves through `media_is_servable`.
- [ ] Rights gate enforced at publish, with `rights_pending` blocking (see
      `DATA_SOURCE_POLICY.md` §3).
- [ ] Audit row written for every admin approval, rejection, merge and override.
- [ ] A test that a product with an unresolved rights state cannot become
      `is_active = true`, and a tamper mutation proving that test fails when the
      gate is removed.

Until those are true, ZPIMA stays in staging with a human in the loop.

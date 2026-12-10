# ZPIMA — Data Source & Rights Policy

**Status:** binding for every phase. A phase that violates this document is not
"in progress", it is wrong.
**Related:** `docs/CATALOGUE_DATA_SOURCES.md` (the MVP cost survey, Hinglish),
`docs/zpima/SECURITY_AUDIT.md` (Z-02, Z-06), `source_licenses` table.

This document exists because "it was publicly accessible" is not a licence. The
rule is simple and applies to every source below:

> **Publicly readable ≠ reusable. A source may give us facts; it does not
> automatically give us the right to republish its photographs.**

---

## 1. Four source classes

| Class                   | Meaning                                                                                 | May we publish?                                          |
| ----------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| **A — Authorized**      | Written permission, contract, or an explicit open licence that permits commercial reuse | Yes, with attribution as required                        |
| **B — Open data**       | Open licence permitting commercial reuse (ODbL, CC BY, CC BY-SA, CC0)                   | Yes, with the licence's conditions met _per item_        |
| **C — Seller-supplied** | The merchant's own photo and own data                                                   | Yes — the merchant owns it                               |
| **D — Prohibited**      | Rights not established, or the source forbids it                                        | **No.** Facts may be read for verification; images never |

Everything in Class D that we nonetheless read is read **for verification only**:
to confirm a pack size a seller typed, never to copy from.

---

## 2. Per-source rules

### 2.1 Open Food Facts / Open Beauty Facts / Open Products Facts — Class B

| Field       | Rule                                                                                                                                                                                                                                                 |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Data        | ODbL. Commercial use permitted. **Share-alike applies to a derived database**, not to individual facts shown in a UI. Attribution to Open Food Facts contributors is required.                                                                       |
| Images      | **Per image**, not per database. Most are CC BY-SA 4.0; some are CC0; some are "uploaded by a contributor" with unclear rights. Read the per-image licence field; if absent, treat as rights-unresolved.                                             |
| Attribution | Must be **visible to the customer** wherever the image or derived data appears. Today it is stored in `product_provenance` and rendered nowhere — a live gap (SECURITY_AUDIT Z-06).                                                                  |
| Rate        | Community-run infrastructure. 1 request/second per IP, identified User-Agent with contact, stop on 503 rather than retrying hard. The existing `catalog-enrich` 1.2 s sleep is the right pace; it needs to live in the limiter, not in one function. |
| Trust       | **Pack size is unreliable** — measured twice on this repo's own catalogue (Parle-G listed as 75 g and 50 g; butter as "250" with no unit). Pack size must be verified against the seller's physical pack before it can be published.                 |
| Never       | Never use OFF to set a seller's price or stock.                                                                                                                                                                                                      |

### 2.2 Wikimedia Commons — Class B

Per-file licences (CC0 / CC BY / CC BY-SA / public domain). Each file carries its
own licence and author, and **attribution is mandatory for everything except
CC0**. The existing `wikimedia_image` job already stores `license` and
`attribution` per file; what is missing is enforcement (Z-06) and a UI surface.

### 2.3 Manufacturer websites — Class A only with permission, else D

Terms of service usually prohibit automated extraction and always reserve
copyright in packaging photography. Reading a product's specification page for
verification is acceptable where robots.txt and ToS permit it; **copying a hero
pack shot is not**, no matter how easy it is.

Rule: no manufacturer images until there is a written permission or a licensed
feed. Record the permission as a row in `sources` with `license_slug` pointing at
an entry in `source_licenses` that says `commercial_use = true`.

### 2.4 Distributor / wholesaler catalogues — Class A

Contract-governed. The distributor's terms decide: some grant image use to
resellers, some do not, and most restrict it to their own brand's products. The
contract facts go into `source_licenses`; the importer reads them, not the
person who wrote the adapter.

### 2.5 Retailer / marketplace feeds (Amazon, Flipkart, quick-commerce peers) — Class D for images

Their images are licensed to them, not to us; their ToS forbids automated
collection in most cases; their prices are _their_ prices. We may use them to
understand that a product exists and how it is described. We may not copy the
photograph, and we may never mirror their price or availability as ours.

Explicitly forbidden: image scraping from Google Images, Amazon, Flipkart, or any
marketplace thumbnail — including "just to fill a gap".

### 2.6 Seller uploads — Class C

The seller's own photograph, uploaded through ZISE with the seller as owner. The
app must ask, once, for a statement that the photo is theirs to use; the answer
is stored with the asset. This is the only source class that can be published
without a rights audit, and it is therefore the one to grow first.

### 2.7 GS1 / GTIN — Class A (paid) or local validation (free)

- **Free and mandatory regardless:** GTIN check-digit validation, GTIN-13/14
  format, and the prefix-to-country lookup. This is arithmetic, needs no vendor,
  and should gate every barcode write.
- **Paid:** GS1 India "Verified by GS1" / DataKart access. Not to be activated
  without approval — the existing cost survey puts the brand subscription at
  ₹40k+/year and retail access as paid. Until then, barcodes are `verified =
false` unless a human or a licensed feed says otherwise.

### 2.8 AGMARKNET / data.gov.in — Class A (government open data)

Already wired (`agmarknet_price` job, `DATA_GOV_IN_API_KEY`). This is **market
reference price**, i.e. a different table (`product_prices` with
`price_type`/`source_system = 'agmarknet'`), and it can never populate
`store_products.selling_price_paise`. Attribution: "Source: AGMARKNET, Dept. of
Agriculture & Farmers Welfare, Govt of India" (already seeded in `sources`).

### 2.9 UPCitemdb — Class B, tiny quota

Free trial is 100 requests/day per IP with no API key, and attribution is
required. It is a fallback for barcodes missing from OFF, never a bulk source; at
100/day it is a human-paced helper, not a crawler.

---

## 3. Rights state machine for an image

Every image asset carries exactly one state, and only `cleared` may be published:

| State                 | Meaning                                                                            | Publishable |
| --------------------- | ---------------------------------------------------------------------------------- | ----------- |
| `cleared`             | Licence recorded, commercial use permitted, attribution string present if required | ✅          |
| `attribution_pending` | Licence permits use but we cannot yet display the required credit                  | ❌          |
| `rights_pending`      | No licence established; item kept for internal verification only                   | ❌          |
| `blocked`             | Licence forbids reuse, or a takedown was received                                  | ❌          |
| `seller_owned`        | Uploaded by the merchant with a stored ownership statement                         | ✅          |

Today this is a text `license` field on `product_images` and nothing reads it.
Phase 3 turns it into a state with a CHECK, and the promotion gate refuses
anything that is not `cleared` or `seller_owned`.

---

## 4. Enforcement points (where the policy becomes code, not prose)

1. **`source_licenses` → promotion gate.** A product cannot be promoted if any of
   its published images resolves to a source whose licence row has
   `commercial_use = false`.
2. **Attribution presence test.** `attribution_required = true` and an empty
   attribution string is a promotion failure, not a warning.
3. **Per-source limiter** keyed on `sources.id`, persisted `last_run_at`.
4. **Robots + ToS check before a domain is added** — a new source enters
   `sources` with `is_enabled = false` until that review is recorded.
5. **No price/stock copying** — enforced structurally: `store_products` has no
   `source_system` column (verified).
6. **Takedown path** — a rights complaint sets the asset `blocked`, which
   immediately removes it from serving without touching the product row.

---

## 5. Medicine — stricter than everything above

- Identity and clinical facts come from authorized manufacturer/distributor data
  only. No general retail scraping for medicine.
- A pharmacist verifies product details before publication; the flag
  `is_verified_pharmacist` (not a fifth role) gates it. _(Prescription tables and
  this flag land in a later PR — they are not in 095/096.)_
- No AI inference of dosage, no generated or reconstructed packaging, no
  enhancement beyond lossless resize/crop. Original bytes are preserved.
- Prescriptions and personal medical documents are private through ZISE, always,
  and never receive a public URL.
- Retention and legal holds are enforced by `media_legal_holds` (095), which
  blocks automatic purging while a hold is active.

---

## 6. Personal data (DPDP Act, 2023)

- Sources are product databases; we collect **no personal data** from them. If a
  page contains a person's name or photo, it is not copied.
- Seller ownership statements and KYC are personal data and live in private
  buckets with an erasure path (095's `owner_erased_at` / `purge_requested_at`).
- Access logs (`media_access_logs`) record who read a private asset, because
  "who looked at this prescription" is a question that must have an answer.
- Erasure of an account removes their private media (immediately due, legal
  holds permitting) and keeps the audit tombstone without the identity.

---

## 7. What we never do

- Never fabricate a product photograph, label, certification mark or pack size.
- Never publish an image whose rights are unresolved.
- Never treat a retailer's price or stock as ours.
- Never bypass a paywall, a login, an anti-bot measure, or `robots.txt`.
- Never scrape a source whose terms forbid it, "because it is only facts".
- Never infer `is_veg` from an ingredient string (see SECURITY_AUDIT Z-03).
- Never assume "free tier" means unlimited.

---

## 8. Open questions that need a decision

| #   | Question                                                                                                | My recommendation                                                                                               |
| --- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 1   | Do we display OFF attribution in the app now, or keep OFF images out of the customer path until we can? | Keep them out. The bundled art is already a good fallback, and a licence breach is not worth 16 product photos. |
| 2   | Manufacturer images: pursue written permission for the 16 seeded products, or rely on seller uploads?   | Seller uploads first — it is the only class that scales without a lawyer per brand.                             |
| 3   | Is ODbL share-alike acceptable for our derived catalogue?                                               | Yes for facts in a UI with attribution; revisit if we ever redistribute a bulk export.                          |
| 4   | GS1 India access at ₹40k+/year                                                                          | Not now. Local check-digit validation gives 80% of the value for ₹0.                                            |

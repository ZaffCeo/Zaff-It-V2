# Zaff ReUse Certified — design (2026-12-26)

## Names

- **Certificate:** "Zaff ReUse Certified" (badge/seal). Short code: **ZRC**.
- **Agents (Zaff Experts):** "Zaff Experts". They are verified field technicians
  assigned by Zaff-It ops who test the device and write the audit report.

## What it is

A seller (shop or individual) can buy a certificate for an electronics listing.
A Zaff ReUse Inspector visits, tests the device, and issues a certificate that
records the condition and the working status of every part. The certificate is
shown on the listing as a "Zaff ReUse Certified" badge so buyers trust the
device is value for money.

## Pricing

- Devices up to ₹10,000: **₹99**.
- Devices above ₹10,000: **₹199**.

## Flow

1. Seller opens their own electronics listing → taps "Get Zaff ReUse Certified".
2. App calls `reuse_request_certificate(listing_id, value_paise)`:
   - checks signed in, owner, active listing, not already requested;
   - creates a `reuse_certificates` row with status `requested` and the fee;
   - records the fee in `reuse_revenue_ledger` (source `certificate`).
3. Ops assigns a Zaff ReUse Inspector → status `assigned`.
4. Inspector visits, tests, submits condition grade, parts report, verdict →
   `reuse_issue_certificate` → status `issued`, listing marked `certified = true`,
   certificate valid 12 months.
5. Listing shows the "ZRC Tested" badge; buyer taps "View Audit
   Report" to read the full audit: condition grade, every part checked, verdict
   (value for money or not), tested-on and valid-until dates, and the Zaff Expert
   who tested it.

## Extra revenue system

- Certificate fee (₹99 / ₹199) per certified device — recorded in
  `reuse_revenue_ledger`.
- Future: listing boost for certified items, inspector travel fee split, buyer-side
  "certified only" filter as a paid perk. The ledger table is shaped to hold these
  (`source`: certificate / boost / commission).

## Database

Migration `254_reuse_certificate.sql`: tables `reuse_inspectors`,
`reuse_certificates`, `reuse_revenue_ledger`; RPCs `reuse_request_certificate`,
`reuse_issue_certificate`, `reuse_certificate_for_listing`. `reuse_listings` gains
`certified` and `certificate_id`.

## Mobile

- `core/reuse/final/certificate.ts`: pricing tiers, eligibility, status helpers.
- `ReuseItemSheet.tsx`: certified badge in trust row; owner-only "Get Zaff ReUse
  Certified" button that calls the RPC.
- i18n keys `reuseCert*` in all four locales.

# Compliance checklist — India

This is an engineering inventory of what applies to Zaff-It. It is **not legal advice and
not a certification**. Every line marked ⚖️ needs review by a qualified lawyer or CA; the
engineering part is marked ✅ or ❌ only where the code settles the question.

## 1. Consumer Protection (E-Commerce) Rules, 2020

| Requirement                                                                | Status                                                                    |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Seller identity, address and contact displayed                             | ⚖️ needs confirmation of what the app shows on the invoice                |
| Country of origin on product listings                                      | ❌ not captured in the product schema — required for marketplace listings |
| Grievance officer named + response timeline (48h ack / 1 month resolution) | ❌ no in-app grievance officer page                                       |
| Refund / return / exchange policy displayed                                | ⚖️ copy exists in places; a single policy page does not                   |
| No misleading "no refund" clauses on damaged goods                         | ⚖️                                                                        |

## 2. GST / invoicing

| Requirement                                        | Status                                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------------------- |
| GSTIN on invoice                                   | ⚖️ depends on registration; invoice template has fields, values are operational |
| Tax invoice for every supply, sequential numbering | ❌ no verified invoice number sequence                                          |
| HSN codes for goods                                | ❌ not in the product schema                                                    |
| Composition-scheme vs regular invoicing rules      | ⚖️                                                                              |

## 3. DPDP Act, 2023

| Requirement                           | Status                                                                                                |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Notice + purpose limitation           | ❌ no privacy notice screen in app                                                                    |
| Consent record per purpose            | ❌ analytics has an on/off switch, no stored consent                                                  |
| Data access / correction request path | ❌                                                                                                    |
| Erasure on request                    | ⚠️ `auth-delete-account` exists; retention of financial records must survive it (legal obligation) ⚖️ |
| Data minimisation                     | ✅ phone redacted in logs/analytics; no address/name in events                                        |
| Breach notification process           | ❌ written runbook absent                                                                             |

## 4. Legal Metrology (Packaged Commodities) Rules

| Requirement                                                      | Status                                                                               |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Net quantity, MRP, manufacturer/packer, consumer-care on listing | ⚠️ `unit_label` + `mrp_paise` exist; manufacturer and consumer-care are not captured |
| MRP cannot be exceeded                                           | ✅ server-side totals never exceed `mrp_paise`                                       |

## 5. FSSAI

| Requirement                                | Status                         |
| ------------------------------------------ | ------------------------------ |
| FSSAI licence of the seller displayed      | ❌ not captured at onboarding  |
| Food-handling compliance for delivery bags | ⚖️ operational                 |
| Nutrition/veg-nonveg marking               | ⚠️ `is_veg` exists on products |

## 6. Pharmacy (before Zaff Meds launches)

| Requirement                                              | Status |
| -------------------------------------------------------- | ------ |
| Drug licence for each seller                             | ❌     |
| Prescription upload + registered pharmacist verification | ❌     |
| Schedule H / H1 restrictions                             | ❌     |

**Engineering recommendation:** Zaff Meds stays `Coming Soon` (as it is today) until a
licensed pharmacist is on the roster. This is not a feature gap; it is a legal one.

## 7. Payments and refunds (RBI / PCI-DSS surface)

| Requirement                 | Status                                                   |
| --------------------------- | -------------------------------------------------------- |
| No card data on our servers | ✅ Razorpay hosted checkout; nothing sensitive is stored |
| Refund timeline disclosed   | ⚖️ copy dependent                                        |
| COD reconciliation          | ❌ no settlement report                                  |

## 8. Riders / gig workers

| Requirement                               | Status                                           |
| ----------------------------------------- | ------------------------------------------------ |
| Identity and document verification        | ⚠️ KYC screen exists; admin approval path exists |
| Accident/insurance and payout disclosures | ⚖️ needs HR/legal input                          |

## The three things to do first (engineering)

1. **Capture country of origin, HSN and consumer-care** in the product schema — these are
   data fields, cheap now, painful after 10,000 SKUs.
2. **A single policy page** (refunds, grievance officer, privacy notice) linked from Account.
3. **Consent records** for analytics, so DPDP is answerable with a query rather than a claim.

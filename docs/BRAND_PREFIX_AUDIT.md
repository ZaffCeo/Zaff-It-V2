# Brand-prefix audit — "Zaff" on product and category names

Audited 2026-11-26 against `main` @ `25e1d1d`. Scope was the brief's: every
occurrence of a platform prefix in data and in UI, then a decision per row. **Not
every "Zaff" is wrong** — the platform is called Zaff-It, and the shops are
Zaff Fresh.

## 1. Where the prefix actually lives

| Source                                                                    | Occurrences                                                            | Verdict                                                                                        |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `infrastructure/database/018_zaff_fresh_godown.sql`                       | 41 products named `Zaff Fresh <Produce>`                               | **strip** — the produce is not a brand                                                         |
| `infrastructure/database/099_fruits_veg_expansion.sql`                    | 3 products (`Zaff Fresh Kachri`, `… Robusta Banana`, `… Shimla Apple`) | **strip**                                                                                      |
| `products.brand` = `'Zaff Fresh'`                                         | every godown product                                                   | **keep** — provenance is a fact                                                                |
| `stores.name` = `Zaff Fresh — Apna Fruits Godown`                         | 1 shop                                                                 | **keep** — a real Zaff Fresh collection                                                        |
| `products.slug` = `zaff-fresh-shimla-apple-1kg`                           | 41                                                                     | **keep** — URLs are identity                                                                   |
| `apps/mobile/src/features/{fresh,home,catalogue}` comments and rail names | ~20                                                                    | **keep** — "Zaff Fresh rail", "Zaff Fresh artwork" name the _collection_, not a product        |
| `Zaff Kwick` / `Zaff Same Day`                                            | delivery tiers, `categoryMeta.ts`, `AddressBar`                        | **keep** — these are Zaff-It's own service names, and the two tiers must stay visibly distinct |

## 2. What was changed

`infrastructure/database/103_product_name_prefix_cleanup.sql`:

- copies the old name to `products.name_before_prefix_strip` (an audit trail, not
  a feature) before touching anything;
- strips a leading `Zaff Fresh ` / `Zaff Kwick ` / `Zaff Same Day ` from
  `products.name` only, anchored at the start, with a `\S` guard so a name can
  never become empty;
- leaves `brand`, `slug`, `stores`, `categories`, merchant and manufacturer names
  untouched;
- re-adds the old full name as a search alias when a `product_aliases` table
  exists, so "Zaff Fresh Apple" still finds the apple.

Reversible with one statement (see the file's header).

## 3. Counts

| Metric                              | Value                            |
| ----------------------------------- | -------------------------------- |
| Products whose display name changed | **44** (41 godown + 3 expansion) |
| Categories renamed                  | **0** — none carry the prefix    |
| Slugs changed                       | **0**                            |
| Brands changed                      | **0**                            |
| Store names changed                 | **0**                            |

## 4. Decisions this audit did **not** make

- **`Zaff Tech` and `Zaff Getdegt`** appear nowhere in the repository or in the
  seeds — the brief listed them, but there is no row to rename. Nothing was
  invented to satisfy the list.
- **Category renaming** is a data decision, not a string operation. The live
  categories (`Fruits`, `Vegetables`, `Dairy & Breakfast`, …) carry no prefix
  today, so there is nothing to strip; the multilingual side of categories is
  designed in `docs/CATEGORY_LOCALIZATION.md` and not yet populated.
- **Merchant-supplied names** were not scanned: they are not in this repository,
  and a prefix rule must never touch a shop's own brand.

## 5. Verification

The SQL is exercised by the `sql-tamper` CI job, which applies **every** migration
to a disposable PostgreSQL 16 and then runs the suites. Local verification of the
rename's _effect_ is in the PR's CI log, not claimed here.

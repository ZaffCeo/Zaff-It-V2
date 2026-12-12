# Category localization

## What exists

Categories are rows in `public.categories` with a single `name`, seeded in
`infrastructure/database/001_initial_schema.sql` and extended by later migrations.
The home grid, Explore rows and the catalogue filter all print that name. Several
`i18n` dictionary entries already carry Hindi/Hinglish/Marwari for _category
headings the app writes itself_ (e.g. the service cards), but a **category row
from the database is not translated anywhere**.

## Target shape

Same resolver contract as products, keyed by `categories.id`:

| Field                                        | Meaning                                  |
| -------------------------------------------- | ---------------------------------------- |
| `name`                                       | canonical English                        |
| `name_hi` / `name_hinglish` / `name_marwari` | nullable translations                    |
| `parent_id`                                  | unchanged; relationships never use names |

Fallback: selected language → English → the raw row. A category tile never shows
an empty label.

## The rule that matters more than the translations

Merchants may not edit system category translations. A shop can name its own
offerings; it cannot rename the shelf every other shop is on. The admin panel is
the only writer, and a missing translation shows as "translation needed" rather
than silently falling back in the editor (fallback is a _display_ rule, not an
editing rule).

## Status

Not implemented. The brief's example set (Fruits → फल, Vegetables → सब्ज़ियाँ /
Sabziyan / सब्जी, Electronics, Mobile Accessories) is a good first batch: eight
rows, all visible on the home grid, all unambiguous. It is deliberately blocked
behind the same approval step as products — see
`docs/PRODUCT_NAMING_LOCALIZATION.md` §"Why this was not shipped".

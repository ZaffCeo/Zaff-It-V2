# A barcode is a fact, and a fact has a source

The master catalogue answers a scan (`catalogue_lookup_barcode`, 193). Until the
barcodes are _in_ it, a merchant scanning a packet we stock is told it is not in
the catalogue — and adds a second copy of a product we already have.

Coverage is not a code problem, it is a data problem. This file is how the data
gets in, and what is allowed to.

## Two columns, two questions

| column           | question it answers                                      | who cares                                                         |
| ---------------- | -------------------------------------------------------- | ----------------------------------------------------------------- |
| `source_system`  | where did this row's **name, pack and photo** come from? | the licence: an imported name/photo needs a credit line under it  |
| `barcode_source` | where did the **digits** come from?                      | the audit: a number nobody can check is a number nobody can trust |

They are separate on purpose. A barcode printed on a carton is a fact; the digits
cannot be licensed, and Open Food Facts being the first place we _read_ a number
does not make it the source of our name, our pack size or our price. Before 196
one column had to mean both, so attaching a number to a curated row would have
made it claim to be an import — and printed a stranger's credit under our shelf.

`barcode_source` is one of:

- **`packet`** — a person read it off the carton. The normal case, and the only
  one that scales: Open Food Facts' Indian dataset had exactly **one** Thums Up
  record when this was written, and we stock a pack size it does not have.
- **`openfoodfacts`** — looked up; `source_url` is mandatory, because the next
  person has to be able to check it.
- **`import`** — a bulk feed, with whatever URL the feed provides.

The constraint is `(barcode is null) = (barcode_source is null)`: a number with no
source, or a source with no number, cannot be stored.

Two layers keep that true, for two different arrivals:

- a **trigger** fills the source for a row that arrives with a number already — the
  Open Food Facts ingest (`catalogue_record_barcode`, 193) writes barcodes and has
  no opinion about where they came from, so its row's provenance is its barcode's
  provenance;
- the **constraint** refuses a source that is removed from a row that keeps its
  number, which the trigger does not look at.

`attach_master_barcode()` sets the column itself, because `packet` is the one value
nothing can derive: it means a person read the digits off the carton.

## The only writer

```sql
select * from public.attach_master_barcode(
  'BEV-STING-250',            -- the row we already stock
  '8902080000227',            -- the packet
  'openfoodfacts',            -- where the digits came from
  'https://world.openfoodfacts.org/product/8902080000227'
);
```

It takes a **SKU**, not a product name: the catalogue is curated first, and a
lookup must not create a second row beside a row we already priced. It refuses:

| input                                   | errcode | why                                              |
| --------------------------------------- | ------- | ------------------------------------------------ |
| a bad check digit                       | `22023` | a mis-scan with a right shape is a wrong product |
| a packet another row already claims     | `23505` | one packet, one row                              |
| `openfoodfacts` with no URL             | `22023` | a number nobody can check                        |
| re-pointing a row at a different packet | `23505` | that is a correction, not a side effect          |

Re-running it is a no-op (`attached = false`), so an import can be repeated. It is
`service_role` only — a phone that can write the master catalogue can rename a
product for every customer in the zone.

## The sheet

```
sku,barcode,source,source_url
BEV-STING-250,8902080000227,openfoodfacts,https://world.openfoodfacts.org/product/8902080000227
GRO-TEA-002,8901234567890,packet,
```

```bash
node scripts/catalogue/barcode-import.mjs barcodes.csv --check   # validate, write nothing
node scripts/catalogue/barcode-import.mjs barcodes.csv > attach.sql
psql "$DATABASE_URL" -f attach.sql
```

The script validates what the database would reject anyway, so the failure names a
**line in the spreadsheet** instead of a row in a 200-row transaction: check digit,
known source, URL where one is required, no SKU twice, no packet on two SKUs. Every
refused line prints its number and its reason; nothing is written when anything is
refused.

## What grows the catalogue

1. A person with the shelf and a phone reads the numbers that are missing.
2. `barcode-import.mjs --check` catches the typos before they reach a database.
3. The attach SQL lands them through the four refusals, in one transaction.
4. The scan screen stops answering "not in the catalogue" for products we stock.

Step 1 is the one that costs time, which is why the next slice is the merchant's
own confirmed scan: the person holding the packet is the cheapest verifier we have.

## The merchant's confirmed scan (197)

The person holding the packet is the cheapest verifier we have, so the phone can now
say what it saw — and nothing more than that. `197_catalogue_barcode_proposals.sql`
adds a queue, and the queue is deliberately the _only_ door for a scan:

```
merchant scans → catalogue_lookup_barcode (master, any GTIN form)
                  ↓ miss
                  productLookup (OFF → Open Products Facts → UPCitemdb)
                  ↓ hit
                  propose_catalogue_barcode(...)        -- authenticated
                  ↓
                  catalogue_barcode_proposals (state 'proposed')
                  ↓  ops reads it
                  apply_catalogue_barcode_proposal(id)  -- service_role only
                  ↓
                  attach_master_barcode(sku, barcode, 'packet', null)
```

Four things are true by construction, and the suite (`catalogue_barcode_proposals.sql`,
Q1–Q10) is what keeps them true:

- **The phone cannot write the catalogue.** `authenticated` has `insert/update/delete`
  revoked on the queue and no grant at all on `catalogue_master`; proposing is a
  `security definer` RPC. A merchant who is not the owner of the shop they name gets
  `42501`.
- **The packet is canonical before it is stored.** `propose_*` runs the barcode through
  `gtin14()` and refuses a bad check digit (`22023`), so the queue's column is always
  fourteen digits and a later attach cannot fail on shape.
- **One packet, one live question.** A unique index allows one `proposed` row per
  barcode; a second shop scanning the same packet joins the existing row
  (`already_proposed`) instead of duplicating the review.
- **Acceptance is not a second writer.** `apply_*` calls `attach_master_barcode()`, so
  the provenance, the check digit and "this packet is already on another SKU" refusals
  all still apply. Applying twice is `22023`, and rejecting without a reason is
  `22023` — a closed question always says why it was closed.

What the phone sends is in `catalogueProposals.ts` (pure, tested without a client):
the canonical GTIN, the name/brand/quantity it saw, and **where they came from**. A
proposal read off Open Food Facts and one typed by the merchant are different claims,
and the reviewer has to be able to tell them apart.

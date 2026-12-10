# ZPIMA — data source policy

**Status:** policy, not code. Every adapter must be able to point at the clause it
implements. If an adapter cannot, the adapter is wrong.

This is written for an Indian grocery/quick-commerce catalogue, which decides most
of the answers below: the useful free data is Open Food Facts, the useful
authoritative data is the manufacturer's own packaging, and the useful _legal_
position is narrower than "it is on the internet".

---

## 1. The four questions every candidate source must answer

Before an adapter is written, these must be answerable in writing:

1. **May we fetch it?** Is the page permitted to automated clients — robots, terms,
   an API, a bulk dump? If the only answer is "it loads in a browser", that is a no.
2. **May we store the facts?** Names, brands, ingredients and nutrition are
   database rights in some jurisdictions and contract terms in others.
3. **May we store and re-serve the image?** This is a _separate_ right from the
   facts and is the one that gets missed. An image being publicly readable is not
   a licence to redisplay it commercially.
4. **Whose price is it?** A retailer's price tells us that retailer's price. It is
   never a Zaff-It seller's price.

A source that passes 1–3 becomes an **enabled** source (`sources.is_enabled`).
A source that passes 1–2 but not 3 may still supply **facts**, with images
`rights_pending` — never published.

---

## 2. Source-by-source position

### 2.1 Open Food Facts — enabled, facts + images

- Data: **ODbL 1.0**. Images: **CC BY-SA 4.0** (as declared by OFF; each product
  page carries its own attribution string).
- We may store and re-serve with attribution. We must keep the attribution with
  the image, and a derivative (resize, WebP) must not strip it.
- We must not present OFF data as our own, and a modified database we distribute
  would inherit ODbL — we do not distribute our database.
- `catalog-ingest` already carries `OFF_LICENSE` and `OFF_ATTRIBUTION` constants
  and writes them to `product_images.license` / `.attribution`. That is the
  correct pattern and it must be preserved when images move to `media_assets`.
- **Already known defect in the data:** pack sizes disagree with our stores (Amul
  taaza 1 L agrees; butter reports "250"; atta "5 kg"; Parle-G is internally
  inconsistent at 75 g vs 50 g). Consequence in §4.

### 2.2 Open Beauty Facts — not enabled yet

Same licence family as OFF, but Indian coverage is thin. **Measure before
building**: if fewer than a few hundred relevant Indian SKUs exist, the adapter is
cost without benefit. No code until that number exists.

### 2.3 Manufacturer websites — manual/authorised only

Official pack shots are the best images we can get and the ones with the clearest
right to use for the product they depict — but "official site" is not a licence.
Position: fetch only where the site permits automated access, store the source URL
and the date, and use the image **for that product only**. No cross-brand reuse, no
scraping of marketing imagery as decoration.

### 2.4 Authorised distributor / retailer feeds — by contract only

A feed we are given is the only retailer data we may treat as authoritative for
pack size and identity. Absent a contract, a retailer page is discovery only: it
may tell us a product exists and what it is called; it may not give us the price
we charge, and its image may not be reused.

### 2.5 Seller uploads — the golden source

A seller's own photograph of their own shelf is the highest-trust image we can
have for a local listing. It outranks OFF, manufacturer and everything else for
that seller's listing (`product_images.kind = 'seller'`). It does not outrank the
manufacturer for _global product identity_ — a blurry seller photo does not change
what the product is.

### 2.6 GS1 / GTIN — no free bulk lookup

There is no free, authorised way to resolve arbitrary barcodes. Barcode identity
is therefore built from: our own `barcodes` table, the barcode printed on the pack
(as read from the label or supplied by the seller), and OFF's barcode field. Any
document that implies a GTIN registry lookup exists is wrong.

### 2.7 Explicitly prohibited

- **Google Images, Amazon, Flipkart, Blinkit, Zepto, BigBasket image scraping.**
  Not because crawling is hard, but because re-serving those images has no rights
  basis whatsoever. This is a hard no in code review, not a preference.
- **Bypassing anti-bot protection, paywalls, logins or rate limits.**
- **AI-generated branded packaging.** Already prohibited in `catalog-ingest`; it is
  a fraud risk, not a style choice.

---

## 3. Rights states, and what each one permits

| State            | May display in app          | May publish product | Notes                                                |
| ---------------- | --------------------------- | ------------------- | ---------------------------------------------------- |
| `licensed`       | yes                         | yes                 | licence + attribution recorded, attribution rendered |
| `seller_owned`   | yes                         | yes                 | the seller uploaded it for their own listing         |
| `rights_pending` | **no** (admin preview only) | **no**              | we have an image we may not serve                    |
| `rejected`       | no                          | no                  | investigated and refused                             |

Two rules that make the table real rather than decorative:

- **Publishing is gated on rights, not on confidence.** A 99 % identity match with
  `rights_pending` images publishes with no image — or does not publish. It never
  publishes the image.
- **`rights_pending` is a state an admin can clear with a recorded reason**
  (`media_legal_holds`-style audit), not a silent boolean.

---

## 4. Facts we refuse to take from a third party

| Fact                                | Why                                                                                   | Where it comes from instead                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Pack size                           | OFF is self-inconsistent (Parle-G 75 g vs 50 g); a wrong pack size is a wrong product | the pack itself, seller confirmation, or an authorised feed        |
| Price / MRP                         | retailer price ≠ our price; MRP is printed on the pack                                | the pack, or the seller's listing                                  |
| Stock / availability                | impossible to know from outside                                                       | `store_products` only                                              |
| Nutrition / ingredients             | must be the printed label                                                             | the pack (OCR), or OFF _with its licence shown_                    |
| Category                            | our category tree is ours                                                             | mapping table + admin review                                       |
| Medicine identity, dosage, schedule | regulated                                                                             | authorised manufacturer/distributor data + pharmacist verification |
| Ratings / "quality assured" badges  | we have no basis                                                                      | nothing. Not invented, ever                                        |

The rule in one line: **a number that a customer will rely on must be traceable to
a pack, a seller, or an authority — never to a scraper's guess.**

---

## 5. Crawl etiquette, encoded as defaults

1. **One request at a time per domain**, with a delay a human would notice
   (≥ 1 s), and an honest `User-Agent` with a contact address
   (`ZAFF-IT-CatalogBot/1.0 (zaff.founder@gmail.com)` already used by
   `catalog-ingest`).
2. **robots.txt is fetched and obeyed**, including `Crawl-delay`. A disallowed path
   is not retried with a different casing.
3. **No crawling of pages behind a login**, ever.
4. **Back off on 429/5xx with exponential delay and a cap**, and record the source
   as degraded rather than hammering it.
5. **Cache what we fetched** so a re-run costs the source nothing.
6. **Bulk over scraped where an API or dump exists.** OFF has dumps; a crawler is
   the fallback, not the first move.
7. **Respect `noarchive`/`noindex`-style signals** as a reason to keep only facts,
   not content.

---

## 6. Medicine: a separate lane

- Identity, composition and dosage come from authorised manufacturer/distributor
  data or the pack itself, never from general retail scraping.
- A pharmacist verifies before a listing is publishable; OCR is a helper that can
  raise "needs review", never a decision.
- Prescriptions and any personal medical document live only in private storage
  (Supabase private bucket) via ZISE, with retention and legal holds. They are
  never public, never CDN-cached, and never sent to a third-party AI service
  without an explicit decision recorded in `SECURITY.md`.
- No generative edits to medicine packaging, at all.

---

## 7. Attribution we owe and where it renders

| Source                  | Attribution text                                     | Where it must appear             |
| ----------------------- | ---------------------------------------------------- | -------------------------------- |
| Open Food Facts (data)  | "Data © Open Food Facts contributors, ODbL 1.0"      | product detail, data-source line |
| Open Food Facts (image) | "Image © Open Food Facts contributors, CC BY-SA 4.0" | product detail under the image   |
| Manufacturer            | "Image: <brand> official"                            | product detail                   |
| Seller                  | "Photo: <store name>"                                | product detail                   |

Attribution is stored per image (`product_images.attribution` today,
`media_assets` metadata after Phase 4) and rendered by the surface that shows the
image. An image whose attribution cannot be resolved is `rights_pending`.

---

## 8. Review checklist for a new adapter PR

- [ ] Names the licence and links it.
- [ ] States robots/terms position and shows the header/UA used.
- [ ] Encodes per-domain rate limit and backoff.
- [ ] Records `sources.slug` on every row it writes, and provenance.
- [ ] Writes `rights_pending` unless the licence is unambiguous.
- [ ] Never writes price/stock into `store_products`.
- [ ] Has a fixture-based test that parsing works without the network.
- [ ] Has a "source gone bad" test: 404, 429, HTML instead of JSON, empty result.
